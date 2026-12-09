#!/usr/bin/env python3
import base64
import json
import sqlite3
import time
import io
import ipaddress
import os
import re
import socket
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from PIL import Image, ImageOps

DB = '/opt/logotree/data/logotree.sqlite3'
HOST = '127.0.0.1'
PORT = 8872
THUMB_ROOT = Path('/var/www/logotree/product-thumbs')
THUMB_PUBLIC = '/product-thumbs'
TEST_MOSAIC_ROOT = Path('/var/www/logotree/phaser2/test-mosaics')
TEST_MOSAIC_PUBLIC = '/phaser2/test-mosaics'
MAX_TEST_MOSAIC_FILE_BYTES = 2 * 1024 * 1024
MAX_TEST_MOSAIC_TOTAL_BYTES = 512 * 1024 * 1024
MAX_TEST_MOSAIC_LOGOS = 300
MAX_IMAGE_BYTES = 8 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 12_000_000
_public_hosts = set()
_public_hosts_lock = threading.Lock()


def connect():
    return sqlite3.connect('file:' + DB + '?mode=ro&immutable=1', uri=True, timeout=10)


def write_json(handler, payload, status=200):
    body = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    handler.send_response(status)
    handler.send_header('Content-Type', 'application/json; charset=utf-8')
    handler.send_header('Content-Length', str(len(body)))
    handler.send_header('Cache-Control', 'no-store' if status != 200 else 'public, max-age=300')
    handler.end_headers()
    handler.wfile.write(body)


def _is_public_image_url(url):
    parsed = urlparse(url or '')
    if parsed.scheme not in ('https', 'http') or not parsed.hostname or parsed.username or parsed.password:
        return False
    host = parsed.hostname.lower().rstrip('.')
    if host in ('localhost',) or host.endswith(('.localhost', '.local', '.internal', '.test')):
        return False
    with _public_hosts_lock:
        if host in _public_hosts:
            return True
    try:
        addresses = {entry[4][0] for entry in socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == 'https' else 80), type=socket.SOCK_STREAM)}
        if not addresses or any(not ipaddress.ip_address(address).is_global for address in addresses):
            return False
    except (OSError, ValueError):
        return False
    with _public_hosts_lock:
        _public_hosts.add(host)
    return True


def cache_product_thumbnail(key, image_url):
    if not re.fullmatch(r'[a-f0-9]{64}', key or ''):
        return {'key': key, 'status': 'invalid'}
    destination = THUMB_ROOT / key[:2] / (key + '.webp')
    public_url = f'{THUMB_PUBLIC}/{key[:2]}/{key}.webp'
    if destination.is_file() and destination.stat().st_size > 0:
        return {'key': key, 'status': 'cached', 'url': public_url, 'bytes': destination.stat().st_size}
    if not _is_public_image_url(image_url):
        return {'key': key, 'status': 'blocked'}
    try:
        request = Request(image_url, headers={
            'User-Agent': 'Mozilla/5.0 (compatible; LogotreeImageCache/1.0)',
            'Accept': 'image/webp,image/png,image/jpeg,image/*;q=0.8'
        })
        with urlopen(request, timeout=18) as response:
            content_type = (response.headers.get('Content-Type') or '').lower()
            if response.status != 200 or not content_type.startswith('image/'):
                return {'key': key, 'status': 'not-image'}
            if int(response.headers.get('Content-Length') or 0) > MAX_IMAGE_BYTES:
                return {'key': key, 'status': 'too-large'}
            raw = response.read(MAX_IMAGE_BYTES + 1)
        if not raw or len(raw) > MAX_IMAGE_BYTES:
            return {'key': key, 'status': 'too-large'}
        with Image.open(io.BytesIO(raw)) as source:
            source.load()
            source = ImageOps.exif_transpose(source).convert('RGB')
            source = ImageOps.contain(source, (200, 200), method=Image.Resampling.LANCZOS)
            canvas = Image.new('RGB', (200, 200), (255, 255, 255))
            canvas.paste(source, ((200-source.width)//2, (200-source.height)//2))
            output = io.BytesIO()
            canvas.save(output, format='WEBP', quality=82, method=4)
        data = output.getvalue()
        destination.parent.mkdir(parents=True, exist_ok=True)
        temporary = destination.with_name(destination.name + f'.{os.getpid()}.{threading.get_ident()}.tmp')
        temporary.write_bytes(data)
        os.replace(temporary, destination)
        return {'key': key, 'status': 'created', 'url': public_url, 'bytes': len(data), 'sourceBytes': len(raw)}
    except Exception as error:
        return {'key': key, 'status': 'error', 'detail': type(error).__name__}


class Handler(BaseHTTPRequestHandler):
    server_version = 'LogotreeAPI/0.1'

    def do_GET(self):
        route = urlparse(self.path).path
        if route == '/api/test-mosaics/manifest':
            items = []
            total_bytes = 0
            if TEST_MOSAIC_ROOT.is_dir():
                for logo_dir in sorted(TEST_MOSAIC_ROOT.iterdir()):
                    if not logo_dir.is_dir() or not re.fullmatch(r'[A-Za-z0-9_-]{1,100}', logo_dir.name):
                        continue
                    layers = {}
                    for layer in ('overview', 'intermediate', 'detail'):
                        file = logo_dir / (layer + '.webp')
                        if file.is_file():
                            size = file.stat().st_size
                            total_bytes += size
                            layers[layer] = {'url':f'{TEST_MOSAIC_PUBLIC}/{logo_dir.name}/{layer}.webp','bytes':size}
                    if layers:
                        mapping = logo_dir / 'mapping.json'
                        mapping_url = f'{TEST_MOSAIC_PUBLIC}/{logo_dir.name}/mapping.json' if mapping.is_file() else None
                        items.append({'id':logo_dir.name,'layers':layers,'mappingUrl':mapping_url,
                                      'mappingBytes':mapping.stat().st_size if mapping.is_file() else 0})
            return write_json(self, {'logos':len(items),'files':sum(len(item['layers']) for item in items),
                                     'bytes':total_bytes,'items':items})
        if route == '/api/health':
            started = time.perf_counter()
            with connect() as db:
                products = db.execute('SELECT count(*) FROM products WHERE active=1').fetchone()[0]
                images = db.execute('SELECT count(*) FROM product_images WHERE active=1').fetchone()[0]
                palettes = db.execute('SELECT count(*) FROM image_palettes').fetchone()[0]
                last_sync = db.execute("SELECT value FROM metadata WHERE key='last_sync_at'").fetchone()
            return write_json(self, {'ok': True, 'products': products, 'images': images,
                                     'palettes': palettes, 'lastSync': last_sync[0] if last_sync else None,
                                     'queryMs': round((time.perf_counter()-started)*1000, 2)})
        if route == '/api/palettes':
            started = time.perf_counter()
            with connect() as db:
                rows = db.execute(
                    'SELECT ip.image_key,ip.palette_json FROM image_palettes ip '
                    'WHERE EXISTS (SELECT 1 FROM product_images pi JOIN products p ON p.id=pi.product_id '
                    'WHERE pi.image_key=ip.image_key AND pi.active=1 AND p.active=1)'
                ).fetchall()
            payload = [{'key': key, 'colors': json.loads(colors)} for key, colors in rows]
            return write_json(self, {'count': len(payload), 'queryMs': round((time.perf_counter()-started)*1000,2),
                                     'items': payload})
        if route.startswith('/api/products/') and route.rsplit('/',1)[-1].isdigit():
            product_id = int(route.rsplit('/',1)[-1])
            with connect() as db:
                row = db.execute(
                    'SELECT p.id,p.title,p.merchant_id,p.category,p.affiliate_url,p.price,p.currency,p.sku,'
                    'p.availability,pi.image_url FROM products p JOIN product_images pi ON pi.product_id=p.id '
                    'WHERE p.id=? AND p.active=1 AND pi.active=1 ORDER BY pi.image_key LIMIT 1',
                    (product_id,)
                ).fetchone()
            if not row:
                return write_json(self, {'error':'Product not found'}, 404)
            return write_json(self, {'id':row[0],'title':row[1],'merchantId':row[2],'category':row[3],
                                     'url':row[4],'price':row[5],'currency':row[6],'sku':row[7],
                                     'availability':row[8],'imageUrl':row[9]})
        return write_json(self, {'error':'Not found'}, 404)

    def do_POST(self):
        route = urlparse(self.path).path
        mosaic_match = re.fullmatch(r'/api/test-mosaics/([A-Za-z0-9_-]{1,100})/(overview|intermediate|detail)\.webp', route)
        mapping_match = re.fullmatch(r'/api/test-mosaics/([A-Za-z0-9_-]{1,100})/mapping\.json', route)
        if mapping_match:
            logo_id = mapping_match.group(1)
            allowed_id = re.fullmatch(
                r'(?:demo-[0-5]|demo-stress-sheet-(?:[0-9]|[12][0-9])|'
                r'demo-stress-generated-(?:[0-9]|[1-9][0-9])|'
                r'logo-[0-9a-f-]{36}|debug-samsung-[0-9a-f-]{36})', logo_id)
            if not allowed_id:
                return write_json(self, {'error':'Unsupported test logo ID'}, 400)
            origin = self.headers.get('Origin')
            if origin:
                parsed_origin = urlparse(origin)
                if parsed_origin.scheme != 'https' or parsed_origin.hostname != 'logotree.basturma.kiev.ua':
                    return write_json(self, {'error':'Cross-origin save is not allowed'}, 403)
            if self.headers.get('Content-Type', '').split(';', 1)[0].strip().lower() != 'application/json':
                return write_json(self, {'error':'Expected application/json'}, 415)
            try:
                length = int(self.headers.get('Content-Length', '0'))
            except ValueError:
                return write_json(self, {'error':'Invalid content length'}, 400)
            if length < 32 or length > MAX_TEST_MOSAIC_FILE_BYTES:
                return write_json(self, {'error':'Invalid mapping size'}, 413)
            try:
                mapping = json.loads(self.rfile.read(length))
                width, height = mapping['width'], mapping['height']
                products, cells = mapping['products'], mapping['cells']
                if (mapping.get('version') != 1 or not isinstance(width, int) or not isinstance(height, int)
                        or width < 1 or height < 1 or width * height > 100_000
                        or not isinstance(products, list) or len(products) > 1000
                        or not isinstance(cells, list) or len(cells) > width * height):
                    return write_json(self, {'error':'Invalid mapping dimensions'}, 400)
                if any(not isinstance(pair, list) or len(pair) != 2 or not all(isinstance(v, int) for v in pair)
                       or pair[0] < 0 or pair[0] >= width * height or pair[1] < 0 or pair[1] >= len(products)
                       for pair in cells):
                    return write_json(self, {'error':'Invalid cell mapping'}, 400)
                if any(not isinstance(product, dict) or not re.fullmatch(r'[a-f0-9]{64}', product.get('key', ''))
                       or not isinstance(product.get('id'), int)
                       or not isinstance(product.get('title'), str) or len(product['title']) > 1000
                       or not isinstance(product.get('imageUrl'), str) or len(product['imageUrl']) > 4096
                       for product in products):
                    return write_json(self, {'error':'Invalid mapped product'}, 400)
                if not isinstance(mapping.get('tileTintColors'), str) or not isinstance(mapping.get('tileTintAlpha'), str):
                    return write_json(self, {'error':'Invalid tile tint map'}, 400)
                tint_colors = base64.b64decode(mapping['tileTintColors'], validate=True)
                tint_alpha = base64.b64decode(mapping['tileTintAlpha'], validate=True)
                if len(tint_colors) != width * height * 3 or len(tint_alpha) != width * height:
                    return write_json(self, {'error':'Invalid tile tint dimensions'}, 400)
                if not isinstance(mapping.get('tileGapRatio'), (int, float)) or not 0 <= mapping['tileGapRatio'] <= .45:
                    return write_json(self, {'error':'Invalid tile gap'}, 400)
                if not isinstance(mapping.get('tileRotationSeed'), int) or not isinstance(mapping.get('randomTileRotation'), bool):
                    return write_json(self, {'error':'Invalid tile rotation'}, 400)
                if not isinstance(mapping.get('stats'), dict):
                    return write_json(self, {'error':'Invalid mosaic stats'}, 400)
                data = json.dumps(mapping, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
                if len(data) > MAX_TEST_MOSAIC_FILE_BYTES:
                    return write_json(self, {'error':'Mapping too large'}, 413)
            except (KeyError, TypeError, ValueError, json.JSONDecodeError):
                return write_json(self, {'error':'Mapping validation failed'}, 400)
            try:
                TEST_MOSAIC_ROOT.mkdir(parents=True, exist_ok=True)
                existing_dirs = [item for item in TEST_MOSAIC_ROOT.iterdir() if item.is_dir()]
                destination_dir = TEST_MOSAIC_ROOT / logo_id
                if not destination_dir.exists() and len(existing_dirs) >= MAX_TEST_MOSAIC_LOGOS:
                    return write_json(self, {'error':'Test mosaic logo limit reached'}, 507)
                existing_bytes = sum(file.stat().st_size for folder in existing_dirs for file in folder.glob('*') if file.is_file())
                destination = destination_dir / 'mapping.json'
                previous = destination.stat().st_size if destination.is_file() else 0
                if existing_bytes - previous + len(data) > MAX_TEST_MOSAIC_TOTAL_BYTES:
                    return write_json(self, {'error':'Test mosaic storage limit reached'}, 507)
                destination_dir.mkdir(exist_ok=True)
                temporary = destination.with_name(destination.name + f'.{os.getpid()}.{threading.get_ident()}.tmp')
                temporary.write_bytes(data)
                os.chmod(temporary, 0o644)
                os.replace(temporary, destination)
                return write_json(self, {'id':logo_id,'mapping':'mapping.json','bytes':len(data)}, 201)
            except OSError as error:
                return write_json(self, {'error':'Could not store WebP mapping','detail':type(error).__name__}, 500)
        if mosaic_match:
            logo_id, layer = mosaic_match.groups()
            allowed_id = re.fullmatch(
                r'(?:demo-[0-5]|demo-stress-sheet-(?:[0-9]|[12][0-9])|'
                r'demo-stress-generated-(?:[0-9]|[1-9][0-9])|'
                r'logo-[0-9a-f-]{36}|debug-samsung-[0-9a-f-]{36})', logo_id)
            if not allowed_id:
                return write_json(self, {'error':'Unsupported test logo ID'}, 400)
            origin = self.headers.get('Origin')
            if origin:
                parsed_origin = urlparse(origin)
                if parsed_origin.scheme != 'https' or parsed_origin.hostname != 'logotree.basturma.kiev.ua':
                    return write_json(self, {'error':'Cross-origin save is not allowed'}, 403)
            if self.headers.get('Content-Type', '').split(';', 1)[0].strip().lower() != 'image/webp':
                return write_json(self, {'error':'Expected image/webp'}, 415)
            try:
                length = int(self.headers.get('Content-Length', '0'))
            except ValueError:
                return write_json(self, {'error':'Invalid content length'}, 400)
            if length < 16 or length > MAX_TEST_MOSAIC_FILE_BYTES:
                return write_json(self, {'error':'Invalid WebP size'}, 413)
            data = self.rfile.read(length)
            if len(data) != length or data[:4] != b'RIFF' or data[8:12] != b'WEBP':
                return write_json(self, {'error':'Invalid WebP data'}, 400)
            try:
                with Image.open(io.BytesIO(data)) as image:
                    if image.format != 'WEBP' or image.width > 4096 or image.height > 4096:
                        return write_json(self, {'error':'Unsupported WebP dimensions'}, 400)
                    image.verify()
            except Exception:
                return write_json(self, {'error':'WebP validation failed'}, 400)
            try:
                TEST_MOSAIC_ROOT.mkdir(parents=True, exist_ok=True)
                existing_dirs = [item for item in TEST_MOSAIC_ROOT.iterdir() if item.is_dir()]
                destination_dir = TEST_MOSAIC_ROOT / logo_id
                if not destination_dir.exists() and len(existing_dirs) >= MAX_TEST_MOSAIC_LOGOS:
                    return write_json(self, {'error':'Test mosaic logo limit reached'}, 507)
                existing_bytes = sum(file.stat().st_size for folder in existing_dirs for file in folder.glob('*.webp') if file.is_file())
                destination = destination_dir / (layer + '.webp')
                previous = destination.stat().st_size if destination.is_file() else 0
                if existing_bytes - previous + len(data) > MAX_TEST_MOSAIC_TOTAL_BYTES:
                    return write_json(self, {'error':'Test mosaic storage limit reached'}, 507)
                destination_dir.mkdir(exist_ok=True)
                temporary = destination.with_name(destination.name + f'.{os.getpid()}.{threading.get_ident()}.tmp')
                temporary.write_bytes(data)
                os.chmod(temporary, 0o644)
                os.replace(temporary, destination)
                return write_json(self, {'id':logo_id,'layer':layer,'bytes':len(data),
                                         'url':f'{TEST_MOSAIC_PUBLIC}/{logo_id}/{layer}.webp'}, 201)
            except OSError as error:
                return write_json(self, {'error':'Could not store WebP','detail':type(error).__name__}, 500)
        if route == '/api/products/thumbnails':
            try:
                length = int(self.headers.get('Content-Length','0'))
                if length < 2 or length > 256_000:
                    return write_json(self, {'error':'Invalid request size'}, 413)
                payload = json.loads(self.rfile.read(length))
                keys = payload.get('keys') if isinstance(payload, dict) else None
                if not isinstance(keys, list) or len(keys) > 1000 or not all(isinstance(k,str) and re.fullmatch(r'[a-f0-9]{64}',k) for k in keys):
                    return write_json(self, {'error':'Expected up to 1000 image keys'}, 400)
                keys = list(dict.fromkeys(keys))
                if not keys:
                    return write_json(self, {'count':0,'items':[]})
                with connect() as db:
                    urls = {}
                    for key in keys:
                        row = db.execute('SELECT image_url FROM product_images WHERE image_key=? AND active=1 LIMIT 1',(key,)).fetchone()
                        if row and row[0]:
                            urls[key] = row[0]
                jobs = [(key,urls.get(key)) for key in keys]
                with ThreadPoolExecutor(max_workers=4) as pool:
                    items = list(pool.map(lambda pair: cache_product_thumbnail(pair[0],pair[1]), jobs))
                return write_json(self, {'count':len(items),'ready':sum(bool(x.get('url')) for x in items),'items':items})
            except (ValueError, TypeError, json.JSONDecodeError):
                return write_json(self, {'error':'Invalid JSON'}, 400)
        if route != '/api/products/by-image-keys':
            return write_json(self, {'error':'Not found'}, 404)
        try:
            length = int(self.headers.get('Content-Length','0'))
            if length < 2 or length > 256_000:
                return write_json(self, {'error':'Invalid request size'}, 413)
            payload = json.loads(self.rfile.read(length))
            keys = payload.get('keys') if isinstance(payload, dict) else None
            if not isinstance(keys, list) or len(keys) > 1200 or not all(isinstance(k,str) and len(k)==64 for k in keys):
                return write_json(self, {'error':'Expected up to 1200 image keys'}, 400)
            keys = list(dict.fromkeys(keys))
            if not keys:
                return write_json(self, {'items':[]})
            marks = ','.join('?' for _ in keys)
            query = (
                'WITH ranked AS (SELECT pi.image_key,p.id,p.title,p.merchant_id,p.category,p.affiliate_url,'
                'p.price,p.currency,p.sku,p.availability,pi.image_url,'
                'ROW_NUMBER() OVER(PARTITION BY pi.image_key ORDER BY p.id) AS rn '
                'FROM product_images pi JOIN products p ON p.id=pi.product_id '
                'WHERE pi.active=1 AND p.active=1 AND pi.image_key IN (' + marks + ')) '
                'SELECT image_key,id,title,merchant_id,category,affiliate_url,price,currency,sku,availability,image_url '
                'FROM ranked WHERE rn=1'
            )
            with connect() as db:
                rows = db.execute(query, keys).fetchall()
            items = [{'key':r[0],'id':r[1],'title':r[2],'merchantId':r[3],'category':r[4],
                      'url':r[5],'price':r[6],'currency':r[7],'sku':r[8],
                      'availability':r[9],'imageUrl':r[10]} for r in rows]
            return write_json(self, {'count':len(items),'items':items})
        except (ValueError, TypeError, json.JSONDecodeError):
            return write_json(self, {'error':'Invalid JSON'}, 400)

    def log_message(self, fmt, *args):
        print('%s - %s' % (self.log_date_time_string(), fmt % args), flush=True)


if __name__ == '__main__':
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
