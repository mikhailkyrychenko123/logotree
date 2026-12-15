"""Build independent production copies of Workbook v6 and its office maps."""
import argparse
import json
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
        source = source.replace("return[...e,...t]}var Fe=", """
const all=[...e,...t],active=window.logoTreeBoot?.demoFeeds;
const visible=Array.isArray(active)?all.filter(item=>active.includes(item.id)):all;
await Promise.all(visible.map(async item=>{
  const replacement=window.logoTreeBoot?.feedMosaics?.[item.id];
  if(!replacement)return;
  const image=new Image();image.src=replacement.original;
  try {
    await waitForLogoStartup(image.decode(),9000,'Published logo timed out');
    item.canvas.width=360;item.canvas.height=240;
    const scale=Math.min(360/image.width,240/image.height);
    item.canvas.getContext('2d').drawImage(image,(360-image.width*scale)/2,(240-image.height*scale)/2,
      image.width*scale,image.height*scale);
  } catch(error) { console.warn(error); }
}));
return visible}var Fe=""", 1)
        # Scene geometry uses permanent plots. Only visible logos enter the catalog
        # and fill those plots, in their existing feed order.
        source = source.replace("usesFixedStressTreeSvg(){", """permanentPlotCount(){
  return Array.isArray(window.logoTreeBoot?.demoFeeds)?Math.max(ae,this.logos.length):this.logos.length;
}
usesFixedStressTreeSvg(){""", 1)
        source = source.replace("this.logos.length===ae&&this.logos.every(e=>e.stress===!0)",
                                "(this.logos.length===ae||Array.isArray(window.logoTreeBoot?.demoFeeds))&&this.logos.every(e=>e.stress===!0)", 1)
        source = source.replace("let c=Math.max(1,Math.ceil(this.logos.length/ie)),l=1180", """
const plotCount=this.permanentPlotCount();
const plotLogos=Array.from({length:plotCount},(_,index)=>this.logos[index]??{
  id:'empty-plot-'+(index+1),width:120,height:72,stress:true,emptyPlot:true,shapeCells:new Uint8Array(120*72)
});
let c=Math.max(1,Math.ceil(plotCount/ie)),l=1180""", 1)
        source = source.replace("Math.max(0,this.logos.length-1),n=b.y", "Math.max(0,plotCount-1),n=b.y", 1)
        source = source.replace("let oe=this.logos.map", "let oe=plotLogos.map", 1)
        source = source.replace("number:this.flightBranchAnchors.length+1}",
                                "number:t+1,plotId:'plot-'+(t+1)}", 1)
        source = source.replace("let g=Math.abs(m-d.x)+250+190",
                                "if(e.emptyPlot)return {logo:e,index:t,side:a,attach:d,width:250,height:f,x:m,y:h};let g=Math.abs(m-d.x)+250+190", 1)
        source = source.replace("updateTreeLabelSvg(oe,this.worldWidth", "updateTreeLabelSvg(oe.filter(({logo})=>!logo.emptyPlot),this.worldWidth", 1)
        source = source.replace("let c=se.has(e.id),u=(r.x+o)/2", "if(e.emptyPlot)return;let c=se.has(e.id),u=(r.x+o)/2", 1)
        source = source.replace("new Map((t.items||[]).map(e=>[e.id,e]))",
                                "new Map([...(t.items||[]).map(e=>[e.id,e]),...Object.entries(window.logoTreeBoot?.feedMosaics||{})])", 1)
        source = source.replace('$e(`candidateLimit`,100,1e3,50)', '$e(`candidateLimit`,10,500,10)')
        source = source.replace('"./workbook-modes-v13.js"', '"./workbook-modes-v13.js?v=3"')
        source = source.replace('./balloon-flight-workbook-v6-edge-menu.js', './balloon-flight-workbook-v6-edge-menu.js?v=5')
        original = 'n.replaceChildren();for(let e of t.slice(0,80)){'
        replacement = '''n.replaceChildren();const pageSize=24, more=document.createElement("button");
more.type="button";more.className="search-more";let shown=0;
const appendPage=()=>{more.remove();for(let e of t.slice(shown,shown+pageSize)){'''
        if original not in source:
            raise ValueError("Workbook product gallery changed; update the pagination patch.")
        source = source.replace(original, replacement, 1)
        source = source.replace('<img decoding="async" src="${Or(e.imageUrl)}"', '<img loading="lazy" decoding="async" src="${Or(e.imageUrl)}"', 1)
        source = source.replace('Mr(e),n.append(t)}Yn(`brandModal`)',
            '''Mr(e),n.append(t)}
shown=Math.min(shown+pageSize,t.length);
if(shown<t.length){more.textContent="Load more · "+shown+" of "+t.length;n.append(more);}
};more.onclick=appendPage;appendPage();Yn(`brandModal`)''', 1)
    if relative.name == "balloon-flight-workbook-v6-edge-menu.js":
        source = source.replace(
            "JSON.parse(localStorage.getItem('logotree.treehouseBuilt.v1')||'null')?.number",
            "homePlotId(JSON.parse(localStorage.getItem('logotree.treehouseBuilt.v1')||'null'))")
        source = source.replace("own!==anchor.number", "own!==anchor.plotId")
        source = source.replace("anchor.number===own", "anchor.plotId===own")
        source = """function homePlotId(home) {
  return home?.plotId ?? (Number.isInteger(home?.number) ? 'plot-'+home.number : null);
}
""" + source
        source = source.replace("    fallback.append(close,direct);",
            """    const status=document.createElement('span');
    status.setAttribute('role','status');
    status.textContent='Loading your profile…';
    fallback.append(status);
    const slowLoad=setTimeout(()=>{
      status.textContent='The profile is taking longer than expected.';
      fallback.append(close,direct);
    },5000);""")
        source = source.replace("if(event.data?.type==='traveler-overlay-ready')fallback.hidden=true;",
                                "if(event.data?.type==='traveler-overlay-ready'){clearTimeout(slowLoad);fallback.hidden=true;}")
        source = source.replace("      window.removeEventListener('message',listener);\n      overlay.remove();",
                                "      clearTimeout(slowLoad);\n      window.removeEventListener('message',listener);\n      overlay.remove();")
    if relative.name == "workbook-shell-v3.js":
        source = source.replace("    help: ['Help'", "    account: ['Account settings', 'info', () => location.assign('/account/')],\n    help: ['Help'")
        source = source.replace("Settings: [['Workspace'", "Settings: [['Account', 'account'], ['Workspace'")
    if relative.name == "branch-estates-workbook-v6-profile2.js":
        source = source.replace("if (home?.number === branch) {",
                                "if ((home?.plotId ?? (home ? 'plot-'+home.number : null)) === 'plot-'+branch) {")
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
                                'src="/release-assets/assets/index-workbook-v6-modes-v13.js?v=8"')
        source = source.replace('src="./assets/workbook-shell-v3.js"', 'src="./assets/workbook-shell-v3.js?v=2"')
        source = source.replace('href="./assets/workbook-modes-v15.css"', 'href="./assets/workbook-modes-v15.css?v=2"')
        source = source.replace('id="candidateLimit" type="range" min="100" max="1000" step="50"',
                                'id="candidateLimit" type="range" min="10" max="500" step="10"')
    if relative.as_posix() == OFFICE + "/index.html":
        source = source.replace('<form id="identityNameForm">', '''<p><a class="identity-small-button" style="display:inline-flex;align-items:center;text-decoration:none" href="/account/" target="_top">ACCOUNT SETTINGS</a>
        <button class="identity-small-button primary" id="identityLogout" type="button" hidden>LOG OUT</button></p>
        <form id="identityNameForm">''')
        source = source.replace("      async function loadRegistrationEmail(){", """      const logoutButton=document.getElementById("identityLogout");
      logoutButton.onclick=async ()=>{
        logoutButton.disabled=true;
        try {
          const response=await fetch("/auth/logout",{method:"POST"});
          if(!response.ok)throw new Error();
          window.top.location.href="/account/";
        } catch {
          logoutButton.disabled=false;
          showToast("Could not log out. Please try again.");
        }
      };
      async function loadRegistrationEmail(){""")
        source = source.replace("if(account.signedIn&&typeof account.email", "logoutButton.hidden=!account.signedIn;\n          if(account.signedIn&&typeof account.email")
        source = source.replace("      loadRegistrationEmail();\n", "")
        source = source.replace("function openIdentity(panelId){",
                                "function openIdentity(panelId){\n        void loadRegistrationEmail();")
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
        elif relative.as_posix() == "assets/workbook-modes-v15.css":
            css = item.read_text(encoding="utf-8")
            target.write_text(css + """
.wb-mini-league li { grid-template-columns:25px 32px minmax(0,1fr) auto; }
.wb-mini-avatar { position:relative; width:32px; background-image:none; background-color:#f4ebd6; }
.wb-mini-avatar:not(:has(img))::before {
  content:"";
  position:absolute;
  inset:0;
  background-image:url('../flight-league-preview-20261213-homes/office-map-test/units/storyboards/traveler-office-avatars-30.png');
  background-size:600% 500%;
  background-position:inherit;
  background-repeat:no-repeat;
  transform:translateY(11%) scale(1.55);
  transform-origin:45% 33%;
}
""", encoding="utf-8")
        else:
            shutil.copyfile(item, target)
    shutil.copyfile(Path(__file__).with_name("release_progress.js"), output / "progress.js")
    bundle = (SOURCE / "assets/index-workbook-v6-modes-v13.js").read_text(encoding="utf-8")
    start = bundle.index(",Te=`IBM.") + 1
    end = bundle.index("var Fe=", start)
    original = bundle[start:end].split("async function Pe()", 1)[0]
    names = re.search(r"Te=`([^`]+)`.split\(`\.`\),Ee=`([^`]+)`.split\(`,`\)", original)
    if not names:
        raise ValueError("Workbook demo logo inventory changed.")
    demos = [
        {"id": f"demo-stress-{kind}-{index}", "name": name,
         "enabled": True}
        for kind, labels in (("sheet", names[1].split(".")), ("generated", names[2].split(",")))
        for index, name in enumerate(labels)
    ]
    (output / "demo-feeds.json").write_text(json.dumps(demos), encoding="utf-8")
    (output / "demo-art.js").write_text(
        "const " + original + """
export async function originalDemoLogo(id) {
  const match=/^demo-stress-(sheet|generated)-(\\d+)$/.exec(id);
  if(!match)return null;
  const index=Number(match[2]);
  if(match[1]==='generated' && Ee[index])return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(je(Ee[index],index));
  const images=await (originalDemoLogo.sheet ??= Ne());
  return images[index]?.canvas.toDataURL('image/png') ?? null;
}
""", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    build(parser.parse_args().output)
