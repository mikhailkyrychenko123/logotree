"""Photo and product metadata for the public website widget builder."""
import json
import re
import sqlite3
from contextlib import closing
from functools import lru_cache

import feed_admin

FIELDS = ("id", "title", "imageUrl", "url", "price", "currency", "sku")


@lru_cache(maxsize=2)
def shared_catalog(cache_period):
    with closing(sqlite3.connect(feed_admin.CATALOG_DB.as_uri() + "?mode=ro", uri=True)) as db:
        rows = db.execute("""
            WITH variety AS (
              SELECT p.id,p.title,pi.image_url,p.affiliate_url,p.price,p.currency,p.sku,
                     p.category,pi.image_key,c.palette_json,
                     ROW_NUMBER() OVER (PARTITION BY p.merchant_id,p.category ORDER BY pi.image_key) AS rank
              FROM image_palettes c JOIN product_images pi ON pi.image_key=c.image_key
              JOIN products p ON p.id=pi.product_id
              WHERE p.active=1 AND pi.active=1 AND p.network='rakuten'
            )
            SELECT * FROM variety WHERE rank<=36 ORDER BY rank,image_key LIMIT 2400
        """).fetchall()
    items = []
    seen = set()
    for row in rows:
        key = row[8]
        if key in seen or not re.fullmatch("[a-f0-9]{64}", key or "") or not feed_admin.cached_thumb(key).is_file():
            continue
        colors = json.loads(row[9])
        if not colors:
            continue
        item = dict(zip(FIELDS, row))
        item.update(imageUrl=f"/product-thumbs/{key[:2]}/{key}.webp", category=row[7], color=colors[0][:3])
        items.append(item)
        seen.add(key)
        if len(items) == 300:
            break
    return items


def own_csv(content):
    rows, skipped = feed_admin.parse_product_csv(content)
    return {"items": [dict(zip(FIELDS, row)) for row in rows[:feed_admin.MAX_CANDIDATES]],
            "total": len(rows), "skipped": skipped}
