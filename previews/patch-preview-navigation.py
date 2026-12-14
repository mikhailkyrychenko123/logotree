from pathlib import Path
import re
import sys

tree = "/phaser2/tree-flight-workbook-v6.html?stress=1&diag=full&tree=svg&labels=1&layer3=products&hover=default&productsFromZoom=1.7&mosaics=server&candidateLimit=250&tileSize=18&l=demo-stress-sheet-0&flight=1&crows=1"
office = "/phaser2/flight-league-preview-20261213-homes/office-map-test/index.html"
kind = sys.argv[1]
for name in sys.argv[2:]:
    path = Path(name)
    source = path.read_bytes()
    original = source.decode("utf-8")
    newline = "\r\n" if "\r\n" in original else "\n"
    html = original.replace("\r\n", "\n")
    html, links = re.subn(r'href="(?:\.\./)+tree-renderer-options-test\.html\?flight=1"', f'href="{tree.replace("&", "&amp;")}" target="_top"', html)
    if kind == "office":
        assert links == 2, (name, links)
        # Retire the old returnTo override. The workbook route is shared by every entry point.
        html, _ = re.subn(r'        const returnTo=url.searchParams.get\("returnTo"\);\n        if\(returnTo\)\{.*?\n        \}\n(?=        url.searchParams.delete\("returnTo"\);)', "", html, flags=re.S)
    else:
        assert links in (0, 1), (name, links)
        old = 'else window.location.assign("../index.html");'
        assert html.count(old) == 1
        html = html.replace(old, f'else window.location.assign("{office}");')
    path.write_bytes(html.replace("\n", newline).encode("utf-8"))
