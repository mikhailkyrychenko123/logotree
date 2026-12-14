"""Expose the existing Traveler dialog in a frame without the office scene."""
from pathlib import Path
import sys

path = Path(sys.argv[1])
original = path.read_bytes()
text = original.decode("utf-8").replace("\r\n", "\n")
if "const embeddedProfile=" in text:
    raise SystemExit(0)


def change(before, after):
    global text
    assert text.count(before) == 1, before
    text = text.replace(before, after)


change("</head>", """<script>
  if(window.parent!==window&&new URLSearchParams(location.search).get("profile")==="overlay"){
    document.documentElement.classList.add("embedded-traveler");
  }
</script>
<style>
  html.embedded-traveler,html.embedded-traveler body{background:transparent!important;min-width:0!important;margin:0;overflow:hidden}
  .embedded-traveler .page{display:none!important}
  .embedded-traveler #identityDialog{width:100%;max-width:none;max-height:100dvh;margin:auto}
  .embedded-traveler #identityDialog::backdrop{background:transparent;backdrop-filter:none}
  .embedded-traveler #identityDialog .identity-body{max-height:calc(100dvh - 72px)}
</style>
</head>""")
change("      await restoreGameState();", """      const embeddedProfile=document.documentElement.classList.contains("embedded-traveler");
      if(embeddedProfile){
        document.querySelector("#identityDialog .tree-flight-link")?.addEventListener("click",event=>{
          event.preventDefault();
          window.parent.postMessage({type:"traveler-overlay-close"},location.origin);
        });
        identityDialog.addEventListener("close",()=>{
          if(!leaderboardDialog.open)window.parent.postMessage({type:"traveler-overlay-close"},location.origin);
        });
        leaderboardDialog.addEventListener("close",()=>{if(!identityDialog.open)openIdentity()});
      }
      await restoreGameState();
      if(embeddedProfile){
        openIdentity();
        window.parent.postMessage({type:"traveler-overlay-ready"},location.origin);
        return;
      }""")
tmp = path.with_name(path.name + ".overlay-next")
tmp.write_bytes((text.replace("\n", "\r\n") if b"\r\n" in original else text).encode("utf-8"))
tmp.replace(path)
