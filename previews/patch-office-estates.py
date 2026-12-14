"""Use the Office Map patrol inside estate details in an office preview."""
from pathlib import Path
import re
import sys

path = Path(sys.argv[1])
source = path.read_bytes().decode("utf-8")
if 'import("./office-patrol.js")' in source:
    raise SystemExit(0)
source, removed = re.subn(r'<i class="estate-map-unit [^"]+"[^>]*></i>', "", source)
assert removed == 3, removed


def replace(old, new):
    global source
    assert source.count(old) == 1, old
    source = source.replace(old, new)


replace("</head>", '<link rel="stylesheet" href="./office-patrol.css">\n</head>')
replace("      function openEstateDetail(owner,selectedHome){", """      let estatePatrol;
      let estatePatrolRequest = 0;
      document.getElementById("estateOfficeMap").closest("dialog").addEventListener("close", () => {
        estatePatrolRequest++;
        estatePatrol?.();
        estatePatrol = undefined;
      });
      function openEstateDetail(owner,selectedHome){""")
replace("        if(!estateDialog.open)estateDialog.showModal();", """        if(!estateDialog.open)estateDialog.showModal();
        estatePatrol?.();
        const request = ++estatePatrolRequest;
        import("./office-patrol.js").then(({ mountOfficePatrol }) => {
          if (request === estatePatrolRequest && estateDialog.open) {
            estatePatrol = mountOfficePatrol(officeMap, new URL(".", document.baseURI), owner.isPlayer ? unitSpecs : undefined);
          }
        }).catch(error => console.warn("Estate patrol unavailable", error));""")
replace("        renderActors(delta);", "        if (!estateDialog.open) renderActors(delta);")
replace("        focusCameraOn(newActor);", """        storeEstatePatrolRoster();
        focusCameraOn(newActor);""")
replace("      function renderScene() {", """      function storeEstatePatrolRoster() {
        try {
          localStorage.setItem("logotree.estatePatrolRoster.v1", JSON.stringify(unitSpecs.map(spec => ({
            personName: spec.person.name, role: spec.role, recruitedName: spec.recruitedName
          }))));
        } catch { /* The office remains usable with storage disabled. */ }
      }
      function renderScene() {
        storeEstatePatrolRoster();""")
source = source.replace("The owner's traveler and a sample patrol appear on clear paths.", "")
tmp = path.with_name(path.name + ".patrol-next")
tmp.write_bytes(source.encode("utf-8"))
tmp.replace(path)
