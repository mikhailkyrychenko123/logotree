"""Logo Tree feed registry. The upstream product database is read only."""
import base64
import csv
import io
import json
import os
import re
import sqlite3
import uuid
from contextlib import closing
from pathlib import Path
from urllib.parse import urlsplit
from PIL import Image, ImageOps, UnidentifiedImageError

MAX_CANDIDATES = 500
MAX_FEED_BYTES = 8 * 1024 * 1024
PAGE_SIZE = 24
MAX_LOGO_BYTES = 4 * 1024 * 1024
CATALOG_DB = Path(os.getenv("LOGOTREE_CATALOG_DB", "/opt/logotree/data/logotree.sqlite3"))
MOSAIC_ROOT = Path(os.getenv("LOGOTREE_DEMO_MOSAICS", "/var/www/logotree/phaser2/test-mosaics"))
THUMB_ROOT = Path(os.getenv("LOGOTREE_THUMBS", "/var/www/logotree/product-thumbs"))
DEMO_ID = re.compile(r"demo-stress-(?:sheet|generated)-[0-9]{1,3}")


def rakuten_feeds(db):
    with closing(sqlite3.connect(CATALOG_DB.as_uri() + "?mode=ro", uri=True)) as catalog:
        rows = catalog.execute("""
            SELECT merchant_id, source, count(*) FROM products
            WHERE network='rakuten' AND active=1
            GROUP BY merchant_id, source ORDER BY merchant_id, source
        """).fetchall()
    overrides = {feed["id"]: feed for feed in list_feeds(db) if feed["source"] == "rakuten"}
    return [
        {**overrides.get(feed_id, {"id": feed_id, "source": "rakuten",
                                  "name": merchant, "description": source, "logoUrl": "", "enabled": False}),
         "products": count, "candidates": min(MAX_CANDIDATES, count)}
        for merchant, source, count in rows
        for feed_id in ["rakuten:" + merchant + ":" + source]
    ]


def rakuten_products(feed_id, after, limit=PAGE_SIZE):
    _, merchant, source = feed_id.split(":", 2)
    with closing(sqlite3.connect(CATALOG_DB.as_uri() + "?mode=ro", uri=True)) as db:
        rows = db.execute("""
            SELECT p.id,p.title,p.affiliate_url,
                (SELECT pi.image_url FROM product_images pi WHERE pi.product_id=p.id AND pi.active=1
                 ORDER BY pi.image_key LIMIT 1)
            FROM products p
            WHERE p.network='rakuten' AND p.merchant_id=? AND p.source=? AND p.active=1 AND p.id>?
            AND EXISTS (SELECT 1 FROM product_images pi WHERE pi.product_id=p.id AND pi.active=1)
            ORDER BY p.id LIMIT ?
        """, (merchant, source, after, limit + 1)).fetchall()
    return {"items": [{"id": row[0], "title": row[1], "imageUrl": row[3], "url": row[2]}
                      for row in rows[:limit]],
            "next": rows[limit - 1][0] if len(rows) > limit else None}


def init(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS logo_feed (
            id TEXT PRIMARY KEY, source TEXT NOT NULL, name TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '', logo_url TEXT NOT NULL DEFAULT '',
            enabled INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS logo_feed_product (
            feed_id TEXT NOT NULL, position INTEGER NOT NULL, product_id TEXT NOT NULL,
            title TEXT NOT NULL, image_url TEXT NOT NULL, product_url TEXT NOT NULL,
            PRIMARY KEY(feed_id, position), UNIQUE(feed_id, product_id)
        );
        CREATE TABLE IF NOT EXISTS logo_feed_image (
            feed_id TEXT PRIMARY KEY, content_type TEXT NOT NULL, content BLOB NOT NULL
        );
        CREATE TABLE IF NOT EXISTS logo_demo_order (
            feed_id TEXT PRIMARY KEY, position INTEGER NOT NULL UNIQUE
        );
        CREATE TABLE IF NOT EXISTS logo_demo_render (
            feed_id TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('draft','published')),
            revision TEXT NOT NULL, original BLOB NOT NULL, content_type TEXT NOT NULL,
            overview BLOB NOT NULL, intermediate BLOB NOT NULL, mapping BLOB NOT NULL,
            PRIMARY KEY(feed_id,state)
        );
    """)
    db.execute("INSERT OR IGNORE INTO logo_feed(id,source,name,enabled) VALUES ('legacy','custom','Existing Logo Tree catalog',1)")


def seed_demos(db, path):
    if not path.is_file():
        return
    for index, item in enumerate(json.loads(path.read_text(encoding="utf-8"))):
        db.execute("INSERT OR IGNORE INTO logo_feed(id,source,name,description,enabled) VALUES (?,?,?,?,?)",
                   (item["id"], "custom", item["name"], "Demo logo from the original Logo Tree catalog.",
                    int(item["enabled"])))
        db.execute("INSERT OR IGNORE INTO logo_demo_order VALUES (?,?)", (item["id"], index))


def demo_mapping(feed_id):
    if not DEMO_ID.fullmatch(feed_id):
        return []
    path = MOSAIC_ROOT / feed_id / "mapping.json"
    if not path.is_file():
        return []
    mapping = json.loads(path.read_text(encoding="utf-8"))
    indices = dict.fromkeys(index for _, index in mapping["cells"])
    return [mapping["products"][index] for index in indices if 0 <= index < len(mapping["products"])]


def decorate_demos(db, feeds):
    demo_ids = {row[0] for row in db.execute("SELECT feed_id FROM logo_demo_order")}
    drafts = {row[0] for row in db.execute("SELECT feed_id FROM logo_demo_render WHERE state='draft'")}
    published = {row[0] for row in db.execute("SELECT feed_id FROM logo_demo_render WHERE state='published'")}
    for feed in feeds:
        feed_id = feed["id"]
        if feed_id in demo_ids:
            feed.update(demo=True, draft=feed_id in drafts, published=feed_id in published,
                        mosaic=(MOSAIC_ROOT / feed_id / "overview.webp").is_file())
    return feeds


def active_demos(db):
    return [row[0] for row in db.execute("""
        SELECT f.id FROM logo_demo_order o JOIN logo_feed f ON f.id=o.feed_id
        WHERE f.enabled=1 ORDER BY o.position
    """)]


def published_mosaics(db):
    return {
        feed_id: {
            "id": feed_id, "mappingUrl": f"/feed-mosaic/{feed_id}/{revision}/mapping.json",
            "layers": {
                layer: {"url": f"/feed-mosaic/{feed_id}/{revision}/{file}.webp", "bytes": size}
                for layer, file, size in (("overview", "overview", low), ("intermediate", "intermediate", high),
                                           ("detail", "intermediate", high))
            },
            "original": f"/feed-mosaic/{feed_id}/{revision}/original",
        }
        for feed_id, revision, low, high in db.execute("""
            SELECT r.feed_id,r.revision,length(r.overview),length(r.intermediate)
            FROM logo_demo_render r JOIN logo_feed f ON f.id=r.feed_id
            WHERE r.state='published' AND f.enabled=1
        """)
    }


def generate_demo_render(feed_id, encoded):
    mime, content = decode_logo(encoded)
    tiles = []
    used_keys = set()
    for product in demo_mapping(feed_id):
        key = product.get("key", "")
        if key in used_keys or not re.fullmatch(r"[a-f0-9]{64}", key):
            continue
        used_keys.add(key)
        path = THUMB_ROOT / key[:2] / (key + ".webp")
        try:
            with Image.open(path) as photo:
                tile = ImageOps.contain(photo.convert("RGBA"), (18, 18))
            sample = Image.new("RGBA", (18, 18), "white")
            sample.alpha_composite(tile, ((18 - tile.width) // 2, (18 - tile.height) // 2))
            color = sample.convert("RGB").resize((1, 1), Image.Resampling.BOX).getpixel((0, 0))
            tiles.append((product, sample, color))
        except (OSError, Image.DecompressionBombError):
            continue
        if len(tiles) >= MAX_CANDIDATES:
            break
    if not tiles:
        raise ValueError("No cached product photos available for this demo feed.")
    with Image.open(io.BytesIO(content)) as source:
        source = source.convert("RGBA")
        source.thumbnail((64, 42))
    width, height = source.size
    canvas = Image.new("RGBA", (width * 18, height * 18))
    cells, products, product_indices = [], [], {}
    for y in range(height):
        for x in range(width):
            r, g, b, alpha = source.getpixel((x, y))
            if alpha < 96 or min(r, g, b) > 246:
                continue
            product, tile, _ = min(tiles, key=lambda entry: sum((a - b) ** 2 for a, b in zip(entry[2], (r,g,b))))
            index = product_indices.get(product["key"])
            if index is None:
                index = product_indices[product["key"]] = len(products)
                products.append(product)
            cells.append([y * width + x, index])
            canvas.paste(Image.blend(tile, Image.new("RGBA", tile.size, (r,g,b,255)), 0.27), (x*18,y*18))
    if not cells:
        raise ValueError("The image has no visible logo pixels.")
    def webp(image, quality):
        output = io.BytesIO()
        image.save(output, "WEBP", quality=quality)
        return output.getvalue()
    preview = canvas.copy()
    preview.thumbnail((520, 340))
    mapping = {"version":1, "width":width, "height":height, "cellSize":18, "tileGapRatio":0,
               "tileRotationSeed":0, "randomTileRotation":False,
               "tileTintColors":base64.b64encode(bytes(width*height*3)).decode(),
               "tileTintAlpha":base64.b64encode(bytes(width*height)).decode(),
               "products":products, "cells":cells,
               "stats":{"candidate":len(tiles),"tiles":len(cells),"delta":0,
                        "repeat":100*(1-len(products)/len(cells)),"ms":0}}
    return uuid.uuid4().hex, content, mime, webp(preview, 78), webp(canvas, 84), json.dumps(mapping).encode()


def valid_url(value):
    try:
        url = urlsplit(value)
        return url.scheme == "https" and bool(url.hostname) and not url.username and not url.password
    except ValueError:
        return False


def decode_logo(encoded):
    formats = {"PNG": "image/png", "JPEG": "image/jpeg", "WEBP": "image/webp"}
    if not isinstance(encoded, str) or len(encoded) > 4 * ((MAX_LOGO_BYTES + 2) // 3):
        raise ValueError("Logo file must be at most 4 MiB.")
    try:
        content = base64.b64decode(encoded, validate=True)
        if not 0 < len(content) <= MAX_LOGO_BYTES:
            raise ValueError("Logo file must be at most 4 MiB.")
        with Image.open(io.BytesIO(content), formats=list(formats)) as image:
            if image.width * image.height > 12_000_000 or getattr(image, "n_frames", 1) != 1:
                raise ValueError("Choose a static logo with no more than 12 megapixels.")
            content_type = formats[image.format]
            image.load()
        return content_type, content
    except (OSError, UnidentifiedImageError, Image.DecompressionBombError) as exc:
        raise ValueError("Choose a valid PNG, JPEG or WebP logo.") from exc


def import_csv(db, name, description, logo_url, content, logo_data=""):
    if not 0 < len(content) <= MAX_FEED_BYTES:
        raise ValueError("CSV must be at most 8 MiB.")
    logo = decode_logo(logo_data) if logo_data else None
    if not name or (not logo and logo_url and not valid_url(logo_url)):
        raise ValueError("Enter a feed name and a valid HTTPS logo URL.")
    try:
        reader = csv.DictReader(io.StringIO(content.decode("utf-8-sig"), newline=""))
        if not {"product_id", "title", "image_url"} <= set(reader.fieldnames or []):
            raise ValueError("CSV needs product_id, title and image_url columns.")
        products = []
        seen = set()
        skipped = 0
        for row in reader:
            key, title, image, link = ((row.get(k) or "").strip() for k in
                                       ("product_id", "title", "image_url", "product_url"))
            if not key or not title or key in seen or not valid_url(image) or (link and not valid_url(link)):
                skipped += 1
                continue
            seen.add(key)
            products.append((key, title, image, link))
    except (UnicodeError, csv.Error) as exc:
        raise ValueError("Upload a valid UTF-8 CSV.") from exc
    if not products:
        raise ValueError("No usable products found.")
    feed_id = uuid.uuid4().hex
    db.execute("INSERT INTO logo_feed(id,source,name,description,logo_url) VALUES (?,?,?,?,?)",
               (feed_id, "custom", name[:150], description[:4000], "" if logo else logo_url[:2048]))
    if logo:
        db.execute("INSERT INTO logo_feed_image VALUES (?,?,?)", (feed_id, *logo))
    db.executemany("INSERT INTO logo_feed_product VALUES (?,?,?,?,?,?)",
                   ((feed_id, offset, *product) for offset, product in enumerate(products)))
    return {"id": feed_id, "products": len(products), "skipped": skipped,
            "candidates": min(MAX_CANDIDATES, len(products))}


def list_feeds(db):
    return [{"id": row[0], "source": row[1], "name": row[2], "description": row[3],
             "logoUrl": row[4], "enabled": bool(row[5]), "products": row[6],
             "candidates": min(MAX_CANDIDATES, row[6]), "hasLogoFile": bool(row[7])}
            for row in db.execute("""
                SELECT f.*, (SELECT count(*) FROM logo_feed_product p WHERE p.feed_id=f.id),
                    EXISTS (SELECT 1 FROM logo_feed_image i WHERE i.feed_id=f.id)
                FROM logo_feed f ORDER BY f.source, f.name, f.id
            """)]


def products(db, feed_id, offset, limit=PAGE_SIZE):
    rows = db.execute("""
        SELECT product_id,title,image_url,product_url FROM logo_feed_product
        WHERE feed_id=? AND position>=? ORDER BY position LIMIT ?
    """, (feed_id, offset, limit + 1)).fetchall()
    return {"items": [{"id": row[0], "title": row[1], "imageUrl": row[2], "url": row[3]}
                      for row in rows[:limit]],
            "next": offset + limit if len(rows) > limit else None}


def candidates(db, feed_id):
    if feed_id.startswith("rakuten:"):
        return rakuten_products(feed_id, 0, MAX_CANDIDATES)["items"]
    return products(db, feed_id, 0, MAX_CANDIDATES)["items"]
