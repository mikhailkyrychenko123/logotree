"""Enable shared attackers and estate-specific defenses in the office preview."""
from pathlib import Path
import sys

path = Path(sys.argv[1])
original = path.read_bytes()
source = original.decode("utf-8").replace("\r\n", "\n")
if "function storeActiveEstateDefense()" in source:
    raise SystemExit(0)


def change(before, after):
    global source
    assert source.count(before) == 1, before
    source = source.replace(before, after)


change('      const securedOffices = new Set();', '''      const securedOffices = new Set();
      const requestedEstate = new URLSearchParams(location.search).get("estate");
      let activeEstate = "player-office";
      let estateDefenses = Object.create(null);
      let estateCaptures = Object.create(null);
      let pendingRaidHome = null;
      const specRole = spec => spec.role || spec.person.role || "support";
      const serializeSpec = spec => ({personName:spec.person.name,role:specRole(spec),recruitedName:spec.recruitedName||""});
      function decodeDefenders(items) {
        if (!Array.isArray(items)) return [];
        return items.slice(0, MAX_ARMY_SIZE).flatMap(item => {
          const person = crewCatalog.find(candidate => candidate.name===item?.personName);
          return person ? [{person,role:"defense",recruitedName:item.recruitedName||""}] : [];
        });
      }
      function storeActiveEstateDefense() {
        estateDefenses[activeEstate] = {
          crew:unitSpecs.filter(spec=>specRole(spec)==="defense").map(serializeSpec),
          mine:trapStock.mine?1:0,net:trapStock.net?1:0
        };
      }
      function enterOwnedEstate() {
        if (!estateDefenses["player-office"]) storeActiveEstateDefense();
        if (requestedEstate && securedOffices.has(requestedEstate)) activeEstate = "conquered-" + requestedEstate;
        const defense = estateDefenses[activeEstate] || {crew:[],mine:0,net:0};
        unitSpecs = [...unitSpecs.filter(spec=>specRole(spec)!=="defense"), ...decodeDefenders(defense.crew)];
        trapStock.mine=Number(defense.mine)?1:0;
        trapStock.net=Number(defense.net)?1:0;
        if (activeEstate !== "player-office") {
          const home = getPlayerHomes().find(item=>item.id===activeEstate);
          const terrain = document.querySelector(".terrain-landscape");
          if (home && terrain) terrain.src=ESTATE_MAP_ASSET_ROOT+estateMapFile(home.style);
          mapFrame.setAttribute("aria-label","Office estate #"+(home?getEstatePublicId({},home):requestedEstate));
          const mark=document.createElement("span");
          mark.textContent="Estate #"+(home?getEstatePublicId({},home):requestedEstate);
          mark.style.cssText="position:absolute;z-index:90;top:82px;left:12px;padding:5px 9px;border-radius:20px;background:#fff9dd;color:#30573f;font:700 11px system-ui";
          mapFrame.append(mark);
        }
      }''')
change('return {version:1,resources:{...resources},unitSpecs:unitSpecs.map(spec=>({personName:spec.person.name,role:spec.role||spec.person.role||"support",recruitedName:spec.recruitedName||""})),traps:{...trapStock},', '''storeActiveEstateDefense();
        const primary = estateDefenses["player-office"] || {crew:[],mine:0,net:0};
        const shared = unitSpecs.filter(spec=>specRole(spec)!=="defense").map(serializeSpec);
        return {version:1,resources:{...resources},unitSpecs:[...shared,...primary.crew],traps:{mine:primary.mine,net:primary.net},''')
change('estate:{id:playerEstatePublicId,style:playerEstateStyle},flightResources',
       'estate:{id:playerEstatePublicId,style:playerEstateStyle,defenses:estateDefenses,captures:estateCaptures},flightResources')
change('state.unitSpecs.slice(0,MAX_ARMY_SIZE).map', 'state.unitSpecs.slice(0,MAX_ARMY_SIZE*2).map')
change('        if(state.flightResources&&', '''        estateDefenses=Object.assign(Object.create(null),state.estate?.defenses||{});
        estateCaptures=Object.assign(Object.create(null),state.estate?.captures||{});
        if(state.flightResources&&''')
change('        const army=getRaidArmyCounts();\n        try{localStorage.setItem(RAID_STATE_KEY,JSON.stringify({hasOffice:true,advocates:army.advocates,analysts:army.analysts,homeGuards:army.guards,mine:trapStock.mine?1:0,net:trapStock.net?1:0,avatar:assignedTravelerAvatar,updatedAt:Date.now()}));}catch{}', '''        const army=getRaidArmyCounts();
        storeActiveEstateDefense();
        const homes=getPlayerHomes().map(home=>{
          const defense=estateDefenses[home.id];
          return {id:home.id,publicId:getEstatePublicId({isPlayer:true,id:"player"},home),style:home.style,
            guards:defense?.crew?.length||0,mine:defense?.mine||0,net:defense?.net||0};
        });
        try{localStorage.setItem(RAID_STATE_KEY,JSON.stringify({hasOffice:true,advocates:army.advocates,analysts:army.analysts,homeGuards:army.guards,mine:trapStock.mine?1:0,net:trapStock.net?1:0,homes,avatar:assignedTravelerAvatar,updatedAt:Date.now()}));}catch{}''')
change('        const mine=trapStock.mine?1:0,net=trapStock.net?1:0;',
       '        const primaryDefense=estateDefenses["player-office"];\n        const mine=primaryDefense?.mine||0,net=primaryDefense?.net||0;')
change('          const office=conquered[id]||', '          const office=estateCaptures[id]||conquered[id]||')
change('          homes.push({id:`conquered-${id}`, ...office});', '''          const defense=estateDefenses["conquered-"+id];
          homes.push({id:`conquered-${id}`,...office,mines:defense?.mine||0,nets:defense?.net||0,raiders:attackers});''')
change('        const targetPublicId=targetHome?getEstatePublicId(targetOwner||{},targetHome):"";',
       '        const targetPublicId=targetHome?getEstatePublicId(targetOwner||{},targetHome):"";\n        pendingRaidHome=targetHome?{publicId:targetPublicId,name:targetHome.name,style:targetHome.style,strength:targetHome.strength}:null;')
change('          if(message.result==="victory"&&!securedOffices.has(message.office)){\n            securedOffices.add(message.office);',
       '''          const capturedId=pendingRaidHome?.publicId||message.office;
          if(message.result==="victory"&&!securedOffices.has(capturedId)){
            securedOffices.add(capturedId);
            if(pendingRaidHome)estateCaptures[capturedId]=pendingRaidHome;''')
change('      await restoreGameState();\n      updateIdentityCard();',
       '''      await restoreGameState();
      enterOwnedEstate();
      updateIdentityCard();
      const attackEstate=new URLSearchParams(location.search).get("attackEstate");
      if(attackEstate){
        for(const owner of LEAGUE_DATA.agents){
          const home=owner.homes.find(item=>getEstatePublicId(owner,item)===attackEstate);
          if(!home)continue;
          window.setTimeout(()=>openBattleModule(home,owner),80);
          break;
        }
        const clean=new URL(location.href);
        clean.searchParams.delete("attackEstate");
        history.replaceState(history.state,"",clean);
      }''')

tmp = path.with_name(path.name + ".defenses-next")
tmp.write_bytes((source.replace("\n", "\r\n") if b"\r\n" in original else source).encode("utf-8"))
tmp.replace(path)
