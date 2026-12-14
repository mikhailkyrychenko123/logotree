from pathlib import Path
import sys
mode,path=sys.argv[1:3]
p=Path(path)
source=p.read_text(encoding="utf-8")
def swap(old,new):
    global source
    assert source.count(old)==1,old
    source=source.replace(old,new)
if mode=="flight":
    source='import { chooseFirstEstate } from "/phaser2/flight-league-preview-20261213-homes/office-map-test/estate-styles.js";\n'+source
    swap("""    if(!this.house&&!this.hasSavedBranch())this.buildHouse();
    try{if(this.anchor&&!this.hasSavedBranch())localStorage.setItem('logotree.treehouseBuilt.v1',JSON.stringify(this.anchor))}catch{}
    location.assign(url);""","""    if(this.hasSavedBranch()){location.assign(url);return;}
    if(!this.anchor)return;
    this.closeBranchFan?.();
    chooseFirstEstate().then(style=>{
      if(style===null||this.destroyed||!this.anchor||this.hasSavedBranch())return;
      try{
        localStorage.setItem('logotree.treehouseBuilt.v1',JSON.stringify({...this.anchor,style}));
        localStorage.setItem('logotree.playerEstateStyle.v1',String(style));
      }catch(error){
        console.warn('Could not save the first office',error);
        return;
      }
      this.buildHouse();
      location.assign(url+'?newHome=1');
    });""")
    swap('addEventListener(`click`,()=>this.buildHouse())}handleKey', 'addEventListener(`click`,()=>this.branchActions.office.click())}handleKey')
elif mode=="office":
    swap('    import { portrait, showEstateDetails } from "./branch-estates-office.js";','    import { portrait, showEstateDetails } from "./branch-estates-office.js";\n    import { estateStyle, treehouseStyle } from "./estate-styles.js";')
    source="\n".join(line for line in source.split("\n") if "const ESTATE_MAP_FILES =" not in line)
    swap('return ESTATE_MAP_FILES[((Number(style)||0)%ESTATE_MAP_FILES.length+ESTATE_MAP_FILES.length)%ESTATE_MAP_FILES.length];','return estateStyle(style).officeMap;')
    swap('''        const themedHome=getPlayerHomes().find(item=>item.id===activeEstate);
        mapFrame.dataset.estateTheme=String(themedHome?.style??playerEstateStyle);
        if (activeEstate !== "player-office") {
          const home = getPlayerHomes().find(item=>item.id===activeEstate);
          const terrain = document.querySelector(".terrain-landscape");
          if (home && terrain) terrain.src=ESTATE_MAP_ASSET_ROOT+estateMapFile(home.style);''','''        const home=getPlayerHomes().find(item=>item.id===activeEstate);
        const style=home?.style??playerEstateStyle;
        mapFrame.dataset.estateTheme=String(style);
        if (activeEstate !== "player-office" || treehouseStyle(localStorage.getItem(TREEHOUSE_KEY)) !== undefined) {
          document.querySelector(".terrain-landscape").src=ESTATE_MAP_ASSET_ROOT+estateMapFile(style);
        }
        if (activeEstate !== "player-office") {''')
    swap('      await restoreGameState();','''      const localHome=localStorage.getItem(TREEHOUSE_KEY);
      await restoreGameState();
      const selectedStyle=treehouseStyle(localHome)??treehouseStyle(localStorage.getItem(TREEHOUSE_KEY));
      if(selectedStyle!==undefined){
        playerEstateStyle=selectedStyle;
        localStorage.setItem(PLAYER_ESTATE_STYLE_KEY,String(selectedStyle));
        if(treehouseStyle(localHome)!==undefined)localStorage.setItem(TREEHOUSE_KEY,localHome);
      }''')
    swap('      enterOwnedEstate();','''      enterOwnedEstate();
      if(selectedStyle!==undefined&&new URLSearchParams(location.search).get("newHome")==="1"){
        void saveGameState();
        const url=new URL(location.href);
        url.searchParams.delete("newHome");
        history.replaceState(history.state,"",url);
      }''')
    swap('moduleUrl.searchParams.set("map", "river-approach-a");','moduleUrl.searchParams.set("map", estateStyle(targetHome?.style).battleMap);')
    source=source.replace("office-layout.css?v=8","office-layout.css?v=9")
elif mode=="battle":
    swap('href="./portrait-battle.css"', 'href="./portrait-battle.css?v=2"')
p.write_text(source,encoding="utf-8")
