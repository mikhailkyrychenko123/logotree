from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p.read_text(encoding='utf-8')
def swap(a,b):
    global s
    assert s.count(a)==1,a
    s=s.replace(a,b)
start=s.index('        if (activeEstate !== "player-office") {\n          mapFrame.setAttribute')
end=s.index('      let isPortrait',start)
s=s[:start]+'''        mapFrame.setAttribute("aria-label","Office estate #"+getEstatePublicId({isPlayer:true},home));
        refreshOfficeSwitcher();
      }
      function refreshOfficeSwitcher(){
        const select=document.getElementById("officeSwitcher");
        const homes=getPlayerHomes();
        select.hidden=homes.length<2;
        select.replaceChildren(...homes.map(home=>{
          const id=getEstatePublicId({isPlayer:true},home);
          const option=new Option(`Estate #${id} · ${estateStyle(home.style).name}`,home.id);
          return option;
        }));
        select.value=activeEstate;
      }
'''+s[end:]
swap('      <button id="openLeaderboard" class="leaderboard-open" type="button">BALLOON LEAGUE · OPEN TABLE</button>','''      <button id="openLeaderboard" class="leaderboard-open" type="button">BALLOON LEAGUE · OPEN TABLE</button>
      <select id="officeSwitcher" class="office-switcher" aria-label="Switch office" hidden></select>''')
swap('      document.getElementById("openLeaderboard").addEventListener("click",openLeaderboard);','''      document.getElementById("openLeaderboard").addEventListener("click",openLeaderboard);
      document.getElementById("officeSwitcher").addEventListener("change",event=>{
        const id=event.target.value;
        if(!getPlayerHomes().some(home=>home.id===id)||id===activeEstate)return;
        const url=new URL(location.href);
        if(id==="player-office")url.searchParams.delete("estate");
        else url.searchParams.set("estate",id.slice("conquered-".length));
        for(const key of ["training","profile","raid","attackEstate","newHome"])url.searchParams.delete(key);
        void saveGameState();
        location.assign(url);
      });''')
swap('            securedOffices.add(capturedId);','            securedOffices.add(capturedId);\n            refreshOfficeSwitcher();')
p.write_text(s,encoding="utf-8")
