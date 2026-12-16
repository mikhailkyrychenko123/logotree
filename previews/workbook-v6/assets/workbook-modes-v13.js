import { createBuilder } from './workbook-image-maker-v2.js';
const officePath = '/phaser2/flight-league-preview-20261213-homes/office-map-test/';
const site = 'https://logotree.basturma.kiev.ua/';
const storage = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; }
  catch { return fallback; }
};
const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};

export function mountWorkbookModes(api) {
  const host = document.getElementById('gameHost');
  const install = () => {
    const ruler = document.querySelector('.wb-sheet-ruler');
    const sidebar = document.querySelector('.sidebar');
    if (!ruler || !sidebar) return false;
    setup({ ...api, host, ruler, sidebar });
    return true;
  };
  if (install()) return;
  const observer = new MutationObserver(() => { if (install()) observer.disconnect(); });
  observer.observe(document.body, { childList: true, subtree: true });
}

function setup(api) {
  const { host, ruler, sidebar, scene, game } = api;
  const original = [...sidebar.querySelectorAll(':scope > .wb-fold')];
  original.find(block => block.querySelector('summary')?.textContent === 'Your tree')?.remove();
  const folds = new Map(original.filter(b => b.isConnected).map(b => [b.querySelector('summary').textContent, b]));
  const panelPaths = {
    league: '<path d="M12 2v11m0-7c-5-6-10-1-8 4 1 3 5 4 8 3m0-7c5-6 10-1 8 4-1 3-5 4-8 3m-3 8h6m-4-3h2"/>',
    fleet: '<path d="m3 13 18-8-8 18-2-8-8-2Zm8 2 5-5"/>',
    activity: '<path d="M3 20h18M6 16v-5m6 5V4m6 12V8"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4Zm4 9v5m-4 2h8m-8-14H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4"/>',
    upload: '<path d="M7 17H5a4 4 0 0 1-1-8 6 6 0 0 1 11-2 5 5 0 0 1 2 10h-1m-4 3V10m-4 4 4-4 4 4"/>'
  };
  const sideIcon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + panelPaths[name] + '</svg>';
  const makeFold = (title, className, open = false) => {
    const block = element('details', 'wb-fold '+className);
    const symbol = className.includes('wb-league') ? 'league' : className.includes('wb-fleet') ? 'fleet' : className.includes('wb-activity') ? 'activity' : className.includes('wb-ranked') ? 'trophy' : className.includes('wb-maker') ? 'upload' : 'activity';
    const summary = element('summary');
    summary.innerHTML = '<span class="wb-fold-icon">' + sideIcon(symbol) + '</span><span class="wb-fold-title"></span>';
    summary.querySelector('.wb-fold-title').textContent = title;
    block.append(summary, element('div', 'wb-fold-body'));
    block.open = open;
    return block;
  };
  const league = makeFold('Balloon League', 'wb-mode-game wb-league', true);
  const fleet = makeFold('Your fleet', 'wb-mode-game wb-fleet');
  const mapStats = makeFold('Branch activity', 'wb-mode-game wb-activity');
  sidebar.prepend(league, fleet, mapStats);
  const ranked = makeFold('Top 20 logos on the tree', 'wb-mode-game wb-ranked');
  (folds.get('Logos on the tree') || sidebar.lastElementChild).before(ranked);
  const upload = makeFold('Add Your Free Image', 'wb-mode-maker wb-maker', true);
  sidebar.prepend(upload);
  const builder = createBuilder(upload.querySelector('.wb-fold-body'));
  builder.panel.hidden=true;
  host.after(builder.panel);
  const tour = createTour(host, scene, game);

  ruler.removeAttribute('aria-hidden');
  ruler.replaceChildren();
  ruler.setAttribute('role', 'tablist');
  ruler.setAttribute('aria-label', 'Workbook modes');
  const modes = [['game','Logo Game'],['tree','Logo Tree'],['make','Free for Your Site']];
  const tabIcons = {
    game: '<path d="M7 8h10a4 4 0 0 1 3.8 5l-.9 3a2 2 0 0 1-3.2 1l-2.2-1.7h-5L7.3 17a2 2 0 0 1-3.2-1l-.9-3A4 4 0 0 1 7 8Zm1 3v4m-2-2h4m6-1h.01M18 14h.01"/>',
    tree: '<path d="M12 21V9m0 7C5 16 3 13 3 8c5 0 9 3 9 8Zm0 0c7 0 9-3 9-8-5 0-9 3-9 8Zm0-8c-3-2-3-5 0-7 3 2 3 5 0 7ZM8 22h8"/>',
    make: '<path d="m8 8-5 4 5 4m8-8 5 4-5 4m-3-7-2 6"/>'
  };
  const tabs = modes.map(([id,label]) => {
    const tab = element('button', 'wb-mode-tab');
    tab.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + tabIcons[id] + '</svg><span></span>';
    tab.querySelector('span').textContent = label;
    tab.type = 'button';
    tab.dataset.mode = id;
    tab.setAttribute('role','tab');
    tab.onclick = () => setMode(id, true);
    ruler.append(tab);
    return tab;
  });
  for (const letter of 'DEFGHI') {
    const cell=element('span', '', letter);
    cell.setAttribute('aria-hidden','true');
    ruler.append(cell);
  }
  let mode;
  let shown = 5;
  let crown;
  let signature;
  const rankingList = ranked.querySelector('.wb-fold-body');
  function refreshRanked() {
    const entries = api.getLogos().slice(0, crown ? 19 : 20);
    const stamp = [shown, crown?.logo, crown?.label, ...entries.map(logo => logo.id+logo.name)].join('|');
    if (stamp === signature) return;
    signature = stamp;
    const rows = crown ? [{ name:crown.label, thumb:crown.logo, crown:true }, ...entries] : entries;
    rankingList.replaceChildren();
    rows.slice(0,shown).forEach((logo,index)=>{
      const button = element('button', 'wb-ranked-logo');
      button.type = 'button';
      const thumb=element('img');
      thumb.alt='';
      thumb.src=logo.thumb;
      button.append(element('small','',String(index+1)),thumb,element('span','',logo.name));
      button.onclick=logo.crown?()=>api.focusCrown():()=>api.focusLogo(logo.id);
      rankingList.append(button);
    });
    if (!rows.length) rankingList.append(element('p','','Logos will appear as the tree loads.'));
    if (rows.length > shown) {
      const more=element('button','wb-inline-action','Show More');
      more.type='button';
      more.onclick=()=>{shown=Math.min(20,shown+5);refreshRanked();};
      rankingList.append(more);
    }
  }
  async function refreshCrown() {
    try {
      const response=await fetch('/phaser2/flight-league-preview-20261213-homes/api/state/tree-top');
      if(response.ok)crown=(await response.json()).placement;
      refreshRanked();
    } catch { /* Tree logos remain visible while the league preview is unavailable. */ }
  }
  function updateGame() {
    if (mode !== 'game') return;
    const identity=storage('logotree.identitySettings.homesPreview.v1',{});
    const points=Number(storage('logotree.leaguePoints.v1',0))||0;
    const state=storage('logotree.officeRaidState.v1',{});
    const entries=[...(window.LOGOTREE_LEAGUE_DATA?.agents||[]),{nickname:identity.nickname||'Your Traveler',points,avatar:Number(storage('logotree.travelerOfficeAvatar.v1',0)),avatarData:identity.avatarData,player:true}]
      .sort((a,b)=>b.points-a.points);
    const list=element('ol','wb-mini-league');
    const leaders=entries.slice(0,5);
    const place=entries.findIndex(entry=>entry.player);
    if(place>=5)leaders.push(entries[place]);
    leaders.forEach(entry=>{
      const row=element('li','');
      const avatar=element('span','wb-mini-avatar');
      if(/^data:image\/(png|jpeg|webp);base64,/.test(entry.avatarData||'')){
        const img=element('img');img.alt='';img.src=entry.avatarData;avatar.append(img);
      }else{
        const index=(Number(entry.avatar)||0)%30;
        avatar.style.backgroundPosition=`${(index%6)*20}% ${Math.floor(index/6)*25}%`;
      }
      row.append(element('small','','#'+(entries.indexOf(entry)+1)),avatar,element('span','',entry.nickname),element('strong','',Number(entry.points).toLocaleString('en-US')+' LP'));
      list.append(row);
    });
    league.querySelector('.wb-fold-body').replaceChildren(list);
    const stats=(container, rows)=>{
      const dl=element('dl','wb-game-stats');
      rows.forEach(([label,value])=>dl.append(element('dt','',label),element('dd','',String(value))));
      container.querySelector('.wb-fold-body').replaceChildren(dl);
    };
    stats(fleet,[['Offices',state.homes?.length||0],['Advocates',state.advocates||0],['Analysts',state.analysts||0]]);
    const flight=api.getFlight();
    stats(mapStats,[['Branches',scene.flightBranchAnchors?.length||0],['Logos in this view',api.logoCount()],['Flight progress',flight?Math.floor(flight.progress*100)+'%':'—']]);
    refreshRanked();
  }
  function setMode(next, clicked) {
    if(mode===next) return;
    mode=next;
    document.body.dataset.workbookMode=next;
    tabs.forEach(tab=>{
      tab.setAttribute('aria-selected',String(tab.dataset.mode===next));
      tab.tabIndex=tab.dataset.mode===next?0:-1;
    });
    const url=new URL(location.href);
    url.searchParams.set('mode',next);
    if(next!=='game')url.searchParams.set('flight','0');
    else if(clicked)url.searchParams.set('flight','1');
    history.replaceState(history.state,'',url);
    api.setGame(next==='game'&&(clicked||url.searchParams.get('flight')==='1'));
    tour.panel.hidden=next!=='tree';
    if(next!=='tree')tour.stop();
    builder.panel.hidden=next!=='make';
    host.hidden=next==='make';
    if(next==='game'&&clicked){
      host.tabIndex=-1;
      host.focus({preventScroll:true});
    }
    const visibleMaker=new Set(['Tree economics','Logos on the tree']);
    for(const [title,block] of folds){
      block.hidden=next==='game'?title==='Add a logo'||title==='Logos on the tree':next==='make'?!visibleMaker.has(title):false;
    }
    [league,fleet,mapStats,ranked].forEach(block=>{block.hidden=next!=='game';});
    upload.hidden=next!=='make';
    if(next==='make')document.getElementById('productLoadStatus')?.setAttribute('hidden','');
    updateGame();
  }
  ruler.addEventListener('keydown',event=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)||!tabs.includes(event.target))return;
    if(mode==='game'&&['ArrowLeft','ArrowRight'].includes(event.key)
      &&new URLSearchParams(location.search).get('flight')==='1')return;
    event.preventDefault();
    const current=tabs.indexOf(event.target);
    const i=event.key==='Home'?0:event.key==='End'?2:(current+(event.key==='ArrowRight'?1:2))%3;
    tabs[i].click();
    if(tabs[i].dataset.mode!=='game')tabs[i].focus();
  });
  const initial=new URLSearchParams(location.search).get('mode');
  setMode(initial==='tree'||initial==='make'?initial:'game',false);
  game.events.on('postrender',()=>{ if(mode==='game'&&!signature)refreshRanked(); });
  window.addEventListener('storage',updateGame);
  window.setInterval(updateGame,2400);
  window.setInterval(refreshCrown,12000);
  void refreshCrown();
}

function createTour(host,scene,game) {
  const panel=element('div','wb-tour');
  const switcher=element('button','wb-inline-action','Balloon tour');
  const controls=element('div','wb-tour-controls');
  const auto=element('button','wb-inline-action','Auto');
  const meter=element('progress');meter.max=100;meter.value=0;meter.setAttribute('aria-label','Progress to the top');
  controls.append(auto,meter);panel.append(switcher,controls);host.before(panel);
  const balloon=element('img','wb-tour-balloon');
  balloon.src=new URL('./workbook-tour-balloon.svg',import.meta.url);
  balloon.alt='';
  host.append(balloon);
  let enabled=false, automatic=false, progress=0, then=0, cursor;
  let lateralOffset=0;
  const directions=new Set(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
  const heldDirections=new Set();
  const pointerDirections=new Map();
  const pad=element('div','wb-tour-pad');
  pad.setAttribute('role','group');
  pad.setAttribute('aria-label','Balloon steering');
  for(const [direction,label,symbol] of [
    ['ArrowUp','Up','↑'],['ArrowLeft','Left','←'],
    ['ArrowDown','Down','↓'],['ArrowRight','Right','→'],
  ]){
    const button=element('button','wb-tour-direction',symbol);
    button.type='button';
    button.dataset.direction=label.toLowerCase();
    button.setAttribute('aria-label',label);
    button.addEventListener('pointerdown',event=>{
      if(event.button!==0)return;
      event.preventDefault();
      event.stopPropagation();
      pointerDirections.set(event.pointerId,direction);
      button.setPointerCapture(event.pointerId);
    });
    const release=event=>pointerDirections.delete(event.pointerId);
    button.addEventListener('pointerup',release);
    button.addEventListener('pointercancel',release);
    button.addEventListener('lostpointercapture',release);
    button.addEventListener('click',event=>{
      if(event.detail!==0)return;
      heldDirections.add(direction);
      window.setTimeout(()=>heldDirections.delete(direction),180);
    });
    pad.append(button);
  }
  host.append(pad);
  function apply(){
    switcher.setAttribute('aria-pressed',String(enabled));
    auto.setAttribute('aria-pressed',String(automatic));
    controls.hidden=!enabled;
    balloon.hidden=!enabled;
    pad.hidden=!enabled;
  }
  function clearSteering(){heldDirections.clear();pointerDirections.clear();}
  function stop(){enabled=false;automatic=false;then=0;lateralOffset=0;clearSteering();apply();}
  switcher.onclick=()=>{if(enabled){stop();return;}enabled=true;automatic=true;then=0;apply();};
  auto.onclick=()=>{automatic=true;then=0;apply();};
  function takeControl(){if(enabled&&automatic){automatic=false;apply();}}
  host.addEventListener('wheel',takeControl,{passive:true});
  host.addEventListener('pointerdown',takeControl,{passive:true});
  host.addEventListener('pointermove',event=>{
    if(event.pointerType!=='mouse'||event.buttons){cursor=undefined;return;}
    const r=host.getBoundingClientRect();
    cursor={x:event.clientX-r.left,y:event.clientY-r.top};
  },{passive:true});
  host.addEventListener('pointerleave',()=>{cursor=undefined;});
  window.addEventListener('keydown',event=>{
    if(!enabled||!directions.has(event.key)||event.altKey||event.ctrlKey||event.metaKey
      ||event.target.closest?.('input,textarea,select,[contenteditable],[role="tab"]'))return;
    event.preventDefault();
    heldDirections.add(event.key);
  });
  window.addEventListener('keyup',event=>heldDirections.delete(event.key));
  window.addEventListener('blur',clearSteering);
  game.events.on('postrender',()=>{
    if(!enabled||!scene.cameras?.main)return;
    const camera=scene.cameras.main;
    const start=scene.getFlightPathPosition(0),end=scene.getFlightPathPosition(1);
    if(!start||!end||start.y===end.y)return;
    const now=performance.now();
    const elapsed=Math.min(40,now-(then||now));
    const centerX=host.clientWidth*.5,centerY=host.clientHeight*.5;
    const activeDirections=new Set([...heldDirections,...pointerDirections.values()]);
    const horizontal=Number(activeDirections.has('ArrowRight'))-Number(activeDirections.has('ArrowLeft'));
    const vertical=Number(activeDirections.has('ArrowDown'))-Number(activeDirections.has('ArrowUp'));
    const distance=elapsed*.36/camera.zoom;
    if(automatic){
      const climb=(1-vertical*2)*elapsed*.00001375;
      progress=Math.max(0,progress+climb)%1;
      const maxOffset=centerX*.7/camera.zoom;
      lateralOffset=Math.max(-maxOffset,Math.min(maxOffset,lateralOffset+horizontal*distance));
      const point=scene.getFlightPathPosition(progress);
      if(point)camera.centerOn(point.x+lateralOffset,point.y);
    }else{
      const center=camera.getWorldPoint(centerX,centerY);
      progress=Math.min(1,Math.max(0,(center.y-start.y)/(end.y-start.y)));
      if(cursor||horizontal||vertical){
        // The central dead zone lets the player stop without moving off the map.
        const steer=offset=>Math.sign(offset)*Math.max(0,Math.abs(offset)-.18)/.82;
        const x=horizontal||(cursor?steer((cursor.x-centerX)/centerX):0);
        const y=vertical||(cursor?steer((cursor.y-centerY)/centerY):0);
        camera.centerOn(center.x+x*distance,center.y+y*distance);
      }
    }
    meter.value=Math.round(progress*100);
    const point=automatic||!cursor?{x:centerX,y:centerY}:cursor;
    const x=Math.max(24,Math.min(host.clientWidth-24,point.x));
    const y=Math.max(28,Math.min(host.clientHeight-34,point.y));
    balloon.style.transform=`translate(${x}px,${y}px) translate(10px,-90%)`;
    then=now;
  });
  stop();
  return {panel,stop};
}
