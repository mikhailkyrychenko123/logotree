"""Run the existing raid over the tree or office that launched it."""
from pathlib import Path
import sys

path = Path(sys.argv[1])
original = path.read_bytes()
source = original.decode("utf-8").replace("\r\n", "\n")
if "const embeddedRaid=" in source:
    raise SystemExit(0)


def change(before, after):
    global source
    assert source.count(before) == 1, before
    source = source.replace(before, after)


change("</head>", """<style>
  body:has(#battleDialog[open]) :is(.world,.estate-patrol-layer,#estateFeatures) * { animation-play-state:paused!important }
  html.embedded-raid,html.embedded-raid body { margin:0; padding:0; min-width:0; overflow:hidden; background:transparent }
  .embedded-raid .page { display:none!important }
  .embedded-raid #battleDialog { inset:0; width:100%;height:100dvh;max-width:none;max-height:none;margin:0;border:0;border-radius:0;padding:0 }
  .embedded-raid #battleDialog::backdrop { background:transparent;backdrop-filter:none }
</style>
<script>
  if(window.parent!==window&&new URLSearchParams(location.search).has("overlayRaid")){
    document.documentElement.classList.add("embedded-raid");
  }
</script>
</head>""")
change("        if (!estateDialog.open) renderActors(delta);",
       "        if (!estateDialog.open && !battleDialog.open) renderActors(delta);")
change('      const battleDialog = document.getElementById("battleDialog");',
       '''      const battleDialog = document.getElementById("battleDialog");
      const embeddedRaid=document.documentElement.classList.contains("embedded-raid");''')
change('      battleDialog.addEventListener("close", () => { battleFrame.src = "about:blank"; });',
       '''      battleDialog.addEventListener("close", () => {
        battleFrame.src = "about:blank";
        if(embeddedRaid)window.parent.postMessage({type:"estate-raid-close"},location.origin);
      });
      if(embeddedRaid)battleFrame.addEventListener("load",()=>{
        battleFrame.contentDocument?.querySelector(".tree-flight-link")?.addEventListener("click",event=>{
          event.preventDefault();
          battleDialog.close();
        });
      });''')
change('          updateIdentityCard();\n          updateHud();\n          return;',
       '''          updateIdentityCard();
          updateHud();
          if(embeddedRaid){
            window.clearTimeout(gameStateSaveTimer);
            void saveGameState();
          }
          return;''')
change('      enterOwnedEstate();',
       '''      enterOwnedEstate();
      if(embeddedRaid){
        const target=new URLSearchParams(location.search).get("overlayRaid");
        const army=getRaidArmyCounts();
        if(army.advocates+army.analysts){
          for(const owner of LEAGUE_DATA.agents){
            const home=owner.homes.find(item=>getEstatePublicId(owner,item)===target);
            if(!home)continue;
            openBattleModule(home,owner);
            window.parent.postMessage({type:"estate-raid-ready"},location.origin);
            return;
          }
        }
        window.parent.postMessage({type:"estate-raid-unavailable"},location.origin);
        return;
      }''')

tmp = path.with_name(path.name + ".raid-next")
tmp.write_bytes((source.replace("\n", "\r\n") if b"\r\n" in original else source).encode("utf-8"))
tmp.replace(path)
