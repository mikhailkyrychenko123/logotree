"""Logo Tree feed registry. The upstream product database is read only."""
import base64
import hashlib
import http.client
import ipaddress
import socket
import csv
import io
import json
import os
import re
import sqlite3
import uuid
from contextlib import closing
from functools import lru_cache
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from PIL import Image, ImageChops, ImageOps, UnidentifiedImageError

MAX_CANDIDATES = 500
OVERVIEW_TILE_SIZE = 7
MAX_FEED_BYTES = 8 * 1024 * 1024
PAGE_SIZE = 24
MAX_LOGO_BYTES = 4 * 1024 * 1024
CATALOG_DB = Path(os.getenv("LOGOTREE_CATALOG_DB", "/opt/logotree/data/logotree.sqlite3"))
PARTNER_DB = Path(os.getenv("LOGOTREE_PARTNER_DB", "/opt/buyget-intelligence/data/catalog.sqlite3"))
PARTNER_METADATA = Path(os.getenv("LOGOTREE_PARTNER_METADATA", str(Path(__file__).with_name("partner-catalog.json"))))
MOSAIC_ROOT = Path(os.getenv("LOGOTREE_DEMO_MOSAICS", "/var/www/logotree/phaser2/test-mosaics"))
THUMB_ROOT = Path(os.getenv("LOGOTREE_THUMBS", "/var/www/logotree/product-thumbs"))
DEMO_ID = re.compile(r"demo-stress-(?:sheet|generated)-[0-9]{1,3}")
COARSE_DETAIL_FEEDS = frozenset({"rakuten:44432:product-catalog","rakuten:54021:product-catalog"})
PARTNER_NAMES = {
    "44432": ("Giftcards.com", "Digital and physical gift cards for shopping, dining and entertainment."),
    "54013": ("SENTIA Spirits", "Alcohol-free botanical spirits and blends."),
    "54021": ("GiftCards.ca", "Canadian gift cards for retailers, restaurants and entertainment."),
    "54182": ("Skirting World", "MDF skirting boards, architraves and related finishing products."),
    "54276": ("Wall Panels World", "Decorative wall panels and accessories for home interiors."),
    "54389": ("C W Sellors", "Watches, fine jewellery and gemstone collections."),
    "54390": ("Whamond", "Watches, jewellery and accessories from specialist brands."),
}


def export_partner_metadata():
    with closing(sqlite3.connect(PARTNER_DB.as_uri() + "?mode=ro", uri=True)) as catalog:
        return {row[0]: row[1:] for row in catalog.execute("""
            SELECT p.merchant_id,COALESCE(NULLIF(a.name,''),p.name),p.advertiser_status,
                   p.url,p.logo_url,p.description
            FROM active_partners p LEFT JOIN advertiser_profiles a
              ON a.merchant_id=p.merchant_id AND a.network=p.network
            WHERE p.network='rakuten'
        """)}


def rakuten_feeds(db):
    with closing(sqlite3.connect(CATALOG_DB.as_uri() + "?mode=ro", uri=True)) as catalog:
        rows = catalog.execute("""
            SELECT merchant_id, source, count(*) FROM products
            WHERE network='rakuten' AND active=1
            GROUP BY merchant_id, source ORDER BY merchant_id, source
        """).fetchall()
    overrides = {feed["id"]: feed for feed in list_feeds(db) if feed["source"] == "rakuten"}
    deleted = {row[0] for row in db.execute("SELECT feed_id FROM logo_feed_deleted")}
    partners = (json.loads(PARTNER_METADATA.read_text(encoding="utf-8")) if PARTNER_METADATA.is_file()
                else export_partner_metadata())
    result = []
    for merchant, source, count in rows:
        feed_id = f"rakuten:{merchant}:{source}"
        if feed_id in deleted:
            continue
        name, status, site, logo, description = partners.get(merchant, (merchant, "", "", "", ""))
        if not name or name.isdigit():
            name = PARTNER_NAMES.get(merchant, (merchant, ""))[0]
        description = PARTNER_NAMES.get(merchant, ("", description))[1]
        result.append({"id": feed_id, "source": "rakuten", "name": name, "description": description or "",
                       "logoUrl": logo or "", "enabled": False, **overrides.get(feed_id, {}),
                       "site": site or "", "partnerActive": status == "active", "products": count,
                       "candidates": min(MAX_CANDIDATES, count)})
    return result


def rakuten_products(feed_id, after, limit=PAGE_SIZE):
    _, merchant, source = feed_id.split(":", 2)
    with closing(sqlite3.connect(CATALOG_DB.as_uri() + "?mode=ro", uri=True)) as db:
        rows = db.execute("""
            SELECT p.id,p.title,p.affiliate_url,
                (SELECT pi.image_url FROM product_images pi WHERE pi.product_id=p.id AND pi.active=1
                 ORDER BY pi.image_key LIMIT 1),
                p.price,p.currency,p.sku,p.merchant_id,p.category,
                (SELECT pi.image_key FROM product_images pi WHERE pi.product_id=p.id AND pi.active=1
                 ORDER BY pi.image_key LIMIT 1)
            FROM products p
            WHERE p.network='rakuten' AND p.merchant_id=? AND p.source=? AND p.active=1 AND p.id>?
            ORDER BY p.id LIMIT ?
        """, (merchant, source, after, limit + 1)).fetchall()
    fields = ("id","title","url","imageUrl","price","currency","sku","merchantId","category")
    items = []
    for row in rows[:limit]:
        item = dict(zip(fields,row))
        key = row[-1]
        if key and re.fullmatch(r"[a-f0-9]{64}",key) and cached_thumb(key).is_file():
            item["sourceImageUrl"] = item["imageUrl"]
            item["imageUrl"] = f"/product-thumbs/{key[:2]}/{key}.webp"
        items.append(item)
    return {"items": items,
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
        CREATE TABLE IF NOT EXISTS logo_feed_placement (
            feed_id TEXT PRIMARY KEY, placement TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS logo_feed_deleted (feed_id TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS profile_logo_promotions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            feed_id TEXT NOT NULL UNIQUE
        );
        CREATE TABLE IF NOT EXISTS logo_plot_capacity (id INTEGER PRIMARY KEY, count INTEGER NOT NULL);
        INSERT OR IGNORE INTO logo_plot_capacity VALUES (1,130);
    """)
    db.execute("INSERT OR IGNORE INTO logo_feed(id,source,name,enabled) VALUES ('legacy','custom','Existing Logo Tree catalog',1)")
    product_columns = {column[1] for column in db.execute("PRAGMA table_info(logo_feed_product)")}
    for field in ("price", "currency", "sku"):
        if field not in product_columns:
            db.execute(f"ALTER TABLE logo_feed_product ADD COLUMN {field} TEXT NOT NULL DEFAULT ''")


def seed_demos(db, path):
    if not path.is_file():
        return
    for index, item in enumerate(json.loads(path.read_text(encoding="utf-8"))):
        if db.execute("SELECT 1 FROM logo_feed_deleted WHERE feed_id=?", (item["id"],)).fetchone():
            continue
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
        feed.update(demo=feed_id in demo_ids, draft=feed_id in drafts, published=feed_id in published,
                    mosaic=feed_id in demo_ids and (MOSAIC_ROOT / feed_id / "overview.webp").is_file())
        row = db.execute("SELECT placement FROM logo_feed_placement WHERE feed_id=?", (feed_id,)).fetchone()
        feed["placement"] = row[0] if row else "active"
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
            **({"detailMappingUrl": f"/feed-mosaic/{feed_id}/{revision}/detail-v2.json"}
               if feed_id in COARSE_DETAIL_FEEDS else {}),
            "aspect": aspect,
            "layers": {
                layer: {"url": f"/feed-mosaic/{feed_id}/{revision}/{file}.webp", "bytes": size}
                for layer, file, size in (("overview", "overview", low), ("intermediate", "intermediate", high),
                                           ("detail", "intermediate", high))
            },
            "original": f"/feed-mosaic/{feed_id}/{revision}/original",
        }
        for feed_id, revision, low, high, aspect in db.execute("""
            SELECT r.feed_id,r.revision,length(r.overview),length(r.intermediate),
                CAST(json_extract(CAST(r.mapping AS TEXT),'$.height') AS REAL) /
                NULLIF(json_extract(CAST(r.mapping AS TEXT),'$.width'),0)
            FROM logo_demo_render r JOIN logo_feed f ON f.id=r.feed_id
            WHERE r.state='published' AND f.enabled=1
        """)
    }


def generate_demo_render(feed_id, encoded):
    mime, content = decode_logo(encoded)
    return render_mosaic(mime, content, demo_mapping(feed_id))


@lru_cache(maxsize=8)
def coarse_detail_mapping(raw):
    source = json.loads(raw)
    width, height = source["width"], source["height"]
    scale = min(1, (2700/max(1,len(source["cells"])))**.5)
    cols, rows = max(1,round(width*scale)), max(1,round(height*scale))
    groups = {}
    for offset, product in source["cells"]:
        x, y = offset%width, offset//width
        key = (y*rows//height)*cols + x*cols//width
        groups.setdefault(key,[]).append((x,y,offset,product))
    palette = base64.b64decode(source.get("tileTintColors") or "")
    colors, alpha = bytearray(cols*rows*3), bytearray(cols*rows)
    cells, products, indices = [], [], {}
    for key, group in sorted(groups.items()):
        col, row = key%cols, key//cols
        x0, x1 = (col*width+cols-1)//cols, ((col+1)*width+cols-1)//cols
        y0, y1 = (row*height+rows-1)//rows, ((row+1)*height+rows-1)//rows
        if len(group) < .5*(x1-x0)*(y1-y0):
            continue
        cx, cy = (x0+x1-1)/2, (y0+y1-1)/2
        _,_,original,product = min(group,key=lambda point:(point[0]-cx)**2+(point[1]-cy)**2)
        if product not in indices:
            indices[product] = len(products)
            products.append(source["products"][product])
        cells.append([key,indices[product]])
        if len(palette)>=original*3+3:
            colors[key*3:key*3+3] = palette[original*3:original*3+3]
            alpha[key] = 90
    source.update(width=cols,height=rows,cells=cells,products=products,tileGapRatio=.045,
                  tileTintColors=base64.b64encode(colors).decode(),
                  tileTintAlpha=base64.b64encode(alpha).decode())
    return json.dumps(source,separators=(",",":")).encode()


def render_mosaic(mime, content, candidates, fetch=False):
    tiles = []
    used_keys = set()
    if fetch:
        cached = [product for product in candidates if cached_thumb(product["key"]).is_file()]
        candidates = cached or candidates[:8]
    for product in candidates:
        key = product.get("key", "")
        if key in used_keys or not re.fullmatch(r"[a-f0-9]{64}", key):
            continue
        used_keys.add(key)
        path = cached_thumb(key)
        try:
            resource = path if path.is_file() else io.BytesIO(download_image(product["imageUrl"])) if fetch else path
            with Image.open(resource) as photo:
                if photo.width * photo.height > 12_000_000:
                    continue
                tile = ImageOps.contain(photo.convert("RGBA"), (18, 18))
            sample = Image.new("RGBA", (18, 18), "white")
            sample.alpha_composite(tile, ((18 - tile.width) // 2, (18 - tile.height) // 2))
            color = sample.convert("RGB").resize((1, 1), Image.Resampling.BOX).getpixel((0, 0))
            tile_product = {**product, "imageUrl": f"/product-thumbs/{key[:2]}/{key}.webp"} if path.is_file() else product
            tiles.append((tile_product, sample, color))
        except (OSError, ValueError, http.client.HTTPException, Image.DecompressionBombError):
            continue
        if len(tiles) >= MAX_CANDIDATES:
            break
    if not tiles:
        raise ValueError("No usable photos were found in the feed.")
    with Image.open(io.BytesIO(content)) as original:
        source = ImageOps.exif_transpose(original).convert("RGBA")
    background = Image.new("RGBA", source.size, "white")
    background.alpha_composite(source)
    rgb = background.convert("RGB")
    difference = ImageChops.difference(rgb, Image.new("RGB", rgb.size, "white"))
    bounds = difference.convert("L").point(lambda value: 255 if value > 13 else 0).getbbox()
    if not bounds:
        raise ValueError("The image has no visible logo pixels.")
    source = rgb.crop(bounds)
    scale = min(144/source.width,108/source.height)
    source = source.resize((max(1,round(source.width*scale)),max(1,round(source.height*scale))),
                           Image.Resampling.LANCZOS)
    width, height = source.size
    preview_tile = OVERVIEW_TILE_SIZE
    overview = Image.new("RGBA", (width*preview_tile,height*preview_tile))
    canvas = Image.new("RGBA", (width * 18, height * 18))
    cells, products, product_indices = [], [], {}
    tint_colors, tint_alpha = bytearray(width*height*3), bytearray(width*height)

    @lru_cache(maxsize=4096)
    def matches(r, g, b):
        return sorted(tiles,key=lambda entry: (entry[2][0]-r)**2+(entry[2][1]-g)**2+(entry[2][2]-b)**2)[:5]

    for y in range(height):
        for x in range(width):
            r, g, b = source.getpixel((x, y))
            if min(r, g, b) > 246:
                continue
            nearest = matches(r//16*16+8,g//16*16+8,b//16*16+8)
            product, tile, _ = nearest[(x*17+y*31)%len(nearest)]
            index = product_indices.get(product["key"])
            if index is None:
                index = product_indices[product["key"]] = len(products)
                products.append(product)
            offset = y*width+x
            cells.append([offset,index])
            tint_colors[offset*3:offset*3+3] = bytes((r,g,b))
            tint_alpha[offset] = 90
            color = Image.new("RGBA", tile.size, (r,g,b,255))
            canvas.paste(Image.blend(tile,color,.55),(x*18,y*18))
            preview = Image.blend(tile,color,.87).resize((preview_tile,preview_tile),Image.Resampling.LANCZOS)
            overview.paste(preview,(x*preview_tile,y*preview_tile))
    if not cells:
        raise ValueError("The image has no visible logo pixels.")
    def webp(image, quality):
        output = io.BytesIO()
        image.save(output, "WEBP", quality=quality)
        return output.getvalue()
    mapping = {"version":1, "width":width, "height":height, "cellSize":18, "tileGapRatio":0,
               "tileRotationSeed":0, "randomTileRotation":False,
               "tileTintColors":base64.b64encode(tint_colors).decode(),
               "tileTintAlpha":base64.b64encode(tint_alpha).decode(),
               "products":products, "cells":cells,
               "stats":{"candidate":len(tiles),"tiles":len(cells),"delta":0,
                        "repeat":100*(1-len(products)/len(cells)),"ms":0}}
    return uuid.uuid4().hex, content, mime, webp(overview, 86), webp(canvas, 86), json.dumps(mapping).encode()


def cached_thumb(key):
    return THUMB_ROOT / key[:2] / (key + ".webp")


def valid_url(value):
    try:
        url = urlsplit(value)
        return url.scheme == "https" and bool(url.hostname) and not url.username and not url.password
    except ValueError:
        return False


def download_image(url):
    """Only fetch public HTTPS images, pinning the validated DNS response."""
    for _ in range(4):
        parsed = urlsplit(url)
        if not valid_url(url) or parsed.port not in (None, 443):
            raise ValueError("Image URL must use public HTTPS.")
        addresses = socket.getaddrinfo(parsed.hostname, 443, type=socket.SOCK_STREAM)
        if not addresses or any(not ipaddress.ip_address(item[4][0]).is_global for item in addresses):
            raise ValueError("Image URL must use a public host.")
        connection = http.client.HTTPSConnection(parsed.hostname, timeout=4)
        # HTTPSConnection still verifies TLS against the original hostname.
        connection._create_connection = lambda _, timeout, source: socket.create_connection(
            addresses[0][4][:2], timeout, source)
        target = parsed.path or "/"
        if parsed.query:
            target += "?" + parsed.query
        try:
            connection.request("GET", target, headers={"User-Agent": "LogoTree/1.0"})
            response = connection.getresponse()
            if response.status in (301, 302, 303, 307, 308):
                url = urljoin(url, response.headers.get("Location", ""))
                continue
            if response.status != 200:
                raise ValueError(f"Image server returned {response.status}.")
            data = response.read(MAX_LOGO_BYTES + 1)
            if len(data) > MAX_LOGO_BYTES:
                raise ValueError("Remote image is too large.")
            return data
        finally:
            connection.close()
    raise ValueError("Image redirected too many times.")


def publish_feed(db, feed):
    feed_id = feed["id"]
    image = db.execute("SELECT content_type,content FROM logo_feed_image WHERE feed_id=?", (feed_id,)).fetchone()
    if not image:
        if not feed["logoUrl"]:
            raise ValueError("Upload a logo before publishing.")
        raw = download_image(feed["logoUrl"])
        with Image.open(io.BytesIO(raw)) as original:
            if original.width * original.height > 12_000_000:
                raise ValueError("Logo is too large.")
            rgba = original.convert("RGBA")
            output = io.BytesIO()
            rgba.save(output, "PNG")
        image = ("image/png", output.getvalue())
    render = render_feed_mosaic(db, feed_id, *image)
    db.execute("BEGIN IMMEDIATE")
    if db.execute("SELECT 1 FROM logo_feed_deleted WHERE feed_id=?", (feed_id,)).fetchone():
        raise ValueError("The feed was deleted during processing.")
    db.execute("""INSERT INTO logo_feed VALUES (?,?,?,?,?,1)
                  ON CONFLICT(id) DO UPDATE SET enabled=1""",
               (feed_id, feed["source"], feed["name"], feed["description"], feed["logoUrl"]))
    db.execute("INSERT OR REPLACE INTO logo_demo_render VALUES (?,'published',?,?,?,?,?,?)", (feed_id,*render))
    db.execute("INSERT OR IGNORE INTO logo_feed_placement VALUES (?,'top')", (feed_id,))
    refresh_capacity(db)


def render_feed_mosaic(db, feed_id, mime, content):
    if DEMO_ID.fullmatch(feed_id):
        return render_mosaic(mime, content, demo_mapping(feed_id))
    product_list = []
    seen = set()
    for item in candidates(db, feed_id):
        url = item.get("sourceImageUrl") or item.get("imageUrl")
        if not url or url in seen:
            continue
        seen.add(url)
        product_list.append({**item, "imageUrl": url, "key": hashlib.sha256(url.encode()).hexdigest()})
    return render_mosaic(mime, content, product_list, fetch=True)


def tree_feeds(db):
    manifests = published_mosaics(db)
    rows = db.execute("""
        SELECT f.id,f.name,COALESCE(p.placement,'active'),d.position
        FROM logo_feed f LEFT JOIN logo_feed_placement p ON p.feed_id=f.id
        LEFT JOIN logo_demo_order d ON d.feed_id=f.id
        LEFT JOIN profile_logo_promotions b ON b.feed_id=f.id WHERE f.enabled=1
        ORDER BY CASE WHEN b.id IS NOT NULL THEN 3 WHEN p.placement='bottom' THEN 0
                      WHEN p.placement='top' THEN 2 ELSE 1 END, b.id,
                 COALESCE(d.position,999999),f.rowid
    """)
    return [{"id": key, "name": name, "demo": position is not None}
            for key,name,_,position in rows if position is not None or key in manifests]


def refresh_capacity(db):
    db.execute("UPDATE logo_plot_capacity SET count=max(count,?) WHERE id=1", (len(tree_feeds(db)),))


def delete_feed(db, feed_id):
    if feed_id == "legacy":
        raise ValueError("The legacy catalog cannot be removed.")
    db.execute("INSERT OR IGNORE INTO logo_feed_deleted VALUES (?)", (feed_id,))
    db.execute("DELETE FROM profile_logo_promotions WHERE feed_id=?", (feed_id,))
    for table in ("logo_feed_product", "logo_feed_image", "logo_demo_render", "logo_demo_order", "logo_feed_placement"):
        db.execute(f"DELETE FROM {table} WHERE feed_id=?", (feed_id,))
    db.execute("DELETE FROM logo_feed WHERE id=?", (feed_id,))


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
    logo = decode_logo(logo_data) if logo_data else None
    if not name or (not logo and logo_url and not valid_url(logo_url)):
        raise ValueError("Enter a feed name and a valid HTTPS logo URL.")
    products, skipped = parse_product_csv(content)
    feed_id = uuid.uuid4().hex
    db.execute("INSERT INTO logo_feed(id,source,name,description,logo_url) VALUES (?,?,?,?,?)",
               (feed_id, "custom", name[:150], description[:4000], "" if logo else logo_url[:2048]))
    if logo:
        db.execute("INSERT INTO logo_feed_image VALUES (?,?,?)", (feed_id, *logo))
    db.executemany("""INSERT INTO logo_feed_product
                   (feed_id,position,product_id,title,image_url,product_url,price,currency,sku)
                   VALUES (?,?,?,?,?,?,?,?,?)""",
                   ((feed_id, offset, *product) for offset, product in enumerate(products)))
    return {"id": feed_id, "products": len(products), "skipped": skipped,
            "candidates": min(MAX_CANDIDATES, len(products))}


def parse_product_csv(content):
    if not 0 < len(content) <= MAX_FEED_BYTES:
        raise ValueError("CSV must be at most 8 MiB.")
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
            price, currency, sku = ((row.get(field) or "").strip() for field in ("price","currency","sku"))
            price = price if re.fullmatch(r"[0-9]{1,12}(?:[.,][0-9]{1,4})?",price) else ""
            currency = currency.upper()
            products.append((key,title,image,link,price.replace(",","."),currency if re.fullmatch("[A-Z]{3}",currency) else "",sku[:160]))
    except (UnicodeError, csv.Error) as exc:
        raise ValueError("Upload a valid UTF-8 CSV.") from exc
    if not products:
        raise ValueError("No usable products found.")
    return products, skipped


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
        SELECT product_id,title,image_url,product_url,price,currency,sku FROM logo_feed_product
        WHERE feed_id=? AND position>=? ORDER BY position LIMIT ?
    """, (feed_id, offset, limit + 1)).fetchall()
    fields = ("id","title","imageUrl","url","price","currency","sku")
    return {"items": [dict(zip(fields,row))
                      for row in rows[:limit]],
            "next": offset + limit if len(rows) > limit else None}


def candidates(db, feed_id):
    if feed_id.startswith("rakuten:"):
        return rakuten_products(feed_id, 0, MAX_CANDIDATES)["items"]
    return products(db, feed_id, 0, MAX_CANDIDATES)["items"]
