"""Build independent production copies of Workbook v6 and its office maps."""
import argparse
import re
import shutil
from pathlib import Path

SOURCE = Path(__file__).resolve().parents[1] / "previews" / "workbook-v6"
OFFICE = "flight-league-preview-20261213-homes/office-map-test"
ROUTES = {"game": "/game/", "tree": "/logotree.html", "make": "/free-for-your-site/"}


def rewrite(source, relative):
    source = re.sub(r"(?<![\w.])(?:window\.)?localStorage(?=\.(?:getItem|setItem|removeItem)\b)",
                    "window.logoTreeStorage", source)
    if relative.name in {"index-workbook-v6-modes-v13.js", "workbook-modes-v13.js",
                         "balloon-flight-workbook-v6-edge-menu.js"}:
        source = source.replace("new URLSearchParams(location.search)", "new URLSearchParams(window.logoTreeOptions)")
    if relative.name == "index-workbook-v6-modes-v13.js":
        source = source.replace('"./workbook-modes-v13.js"', '"./workbook-modes-v13.js?v=3"')
    old_office = "/phaser2/" + OFFICE
    source = source.replace(old_office + "/battle/index.html", "/game/raid/")
    source = source.replace(old_office + "/index.html", "/game/office/")
    source = source.replace(old_office + "/'", "/game/office/'")
    source = source.replace(old_office + "/estate-styles.js", "/release-assets/" + OFFICE + "/estate-styles.js")
    source = source.replace(old_office + "/tree-crown.js", "/release-assets/" + OFFICE + "/tree-crown.js")
    source = source.replace("office + 'house-map-review/assets/'", repr("/release-assets/" + OFFICE + "/house-map-review/assets/"))
    source = source.replace("office + 'units/storyboards/'", repr("/release-assets/" + OFFICE + "/units/storyboards/"))
    source = source.replace("mountOfficePatrol(mapFrame, new URL(office, location.origin)",
                            f"mountOfficePatrol(mapFrame, new URL('/release-assets/{OFFICE}/', location.origin)")
    source = source.replace("/phaser2/tree-flight-workbook-v6.html", "/game/")
    source = source.replace('new URL("battle/index.html", document.baseURI)', 'new URL("/game/raid/", location.origin)')
    source = source.replace("new URL('./" + OFFICE + "/index.html', location.href)",
                            "new URL('/game/office/', location.origin)")
    if relative.name == "workbook-modes-v13.js":
        source = source.replace("url.searchParams.set('mode',next);\n    if(next!=='game')url.searchParams.set('flight','0');\n    else if(clicked)url.searchParams.set('flight','1');",
                                f"url.pathname=({ROUTES!r})[next];\n    window.logoTreeOptions.mode=next;\n    window.logoTreeOptions.flight=next==='game'?'1':'0';")
        source = source.replace("url.searchParams.get('flight')==='1'", "window.logoTreeOptions.flight==='1'")
        source = source.replace("...(window.LOGOTREE_LEAGUE_DATA?.agents||[])",
                                "...(window.LOGOTREE_LEAGUE_DATA?.agents||[]),...window.logoTreeBoot.league")
    if relative.suffix == ".html":
        base = "/release-assets/" + (relative.parent.as_posix().strip(".") + "/" if relative.parent != Path(".") else "")
        source = re.sub(r"<head\b[^>]*>", lambda match: match[0] + f'\n<base href="{base}">\n<!-- RELEASE_BOOT -->', source, count=1)
        source = source.replace('src="/phaser2/assets/index-workbook-v6-modes-v13.js"',
                                'src="/release-assets/assets/index-workbook-v6-modes-v13.js?v=3"')
    if relative.as_posix() == OFFICE + "/index.html":
        source = source.replace("const gameSessionId=getGameSessionId();", 'const gameSessionId="";')
        source = source.replace("...LEAGUE_DATA.agents.map(agent=>({...agent,isPlayer:false})),player",
                                "...LEAGUE_DATA.agents.map(agent=>({...agent,isPlayer:false})),...window.logoTreeBoot.league,player")
    return source


def build(output):
    for item in SOURCE.rglob("*"):
        if not item.is_file() or item.name in {"SHA256SUMS", "README.md", ".gitattributes"}:
            continue
        relative = item.relative_to(SOURCE)
        target = output / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        if item.suffix in {".html", ".js"}:
            target.write_text(rewrite(item.read_text(encoding="utf-8"), relative), encoding="utf-8")
        else:
            shutil.copyfile(item, target)
    shutil.copyfile(Path(__file__).with_name("release_progress.js"), output / "progress.js")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    build(parser.parse_args().output)
