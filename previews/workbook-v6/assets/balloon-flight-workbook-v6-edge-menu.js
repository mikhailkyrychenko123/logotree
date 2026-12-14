import { chooseFirstEstate } from "/phaser2/flight-league-preview-20261213-homes/office-map-test/estate-styles.js";
import { showBranchEstates, showSupplyPickup, occupiedBranchNumbers, showOwnedOffices } from './branch-estates-workbook-v6-profile2.js';
const crowAccessories = [
  '<path d="M36 20q1-13 15-15 11 1 15 9l-3 7-25 3Z" fill="#d6a548" stroke="#8d6630" stroke-width="2"/><path d="M38 19q13 4 27 0" fill="none" stroke="#f5d98b" stroke-width="3" stroke-linecap="round"/><circle cx="50" cy="5" r="4" fill="#e9c66c" stroke="#8d6630" stroke-width="1.5"/>',
  '<path d="M44 26a7 7 0 1 1 14 0m3 0a7 7 0 1 1 14 0M58 25h4" fill="none" stroke="#c88e38" stroke-width="3"/><path d="M40 21 36 18m39 3 4-3" stroke="#735539" stroke-width="2" stroke-linecap="round"/>',
  '<path d="M24 54q16 8 31-2l8 8q-17 14-37 4Z" fill="#d76e62" stroke="#8f4d48" stroke-width="2"/><path d="m46 59-1 12 8-4" fill="#e69a7a" stroke="#8f4d48" stroke-width="1.5" stroke-linejoin="round"/>',
  '<path d="m40 11 5-8 6 7 7-8 3 10 9-2-5 9-25 2Z" fill="#e8c45f" stroke="#916e32" stroke-width="2" stroke-linejoin="round"/><circle cx="51" cy="9" r="1.5" fill="#fff5c4"/>',
  '<path d="m37 21 4-13 4 9 7-12 2 12 9-7-4 14-20 4Z" fill="#667a9a" stroke="#394758" stroke-width="2"/><path d="M44 16q10-5 17 0" fill="none" stroke="#c5d3e2" stroke-width="2"/>'
];
const crowSvg = (variant) => `<svg viewBox="0 0 100 84" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
  <g stroke="#26332d" stroke-linejoin="round" stroke-linecap="round">
    <path d="m31 51-20-8 9 17-13 4 28 4Z" fill="#26332d" stroke-width="2.5"/>
    <path class="flight-crow-wing" d="M38 44Q18 28 22 46q4 16 23 21 11-2 11-12Z" fill="#596961" stroke-width="2.5"/>
    <path d="M26 46q-4-17 10-24 16-9 31 1 12 8 9 26-3 20-24 22-20 1-26-25Z" fill="#3b4842" stroke-width="2.5"/>
    <path d="M34 52q14-8 34-1l-3 15q-16 9-31-1Z" fill="#75847b" stroke="#303b35" stroke-width="1.8"/>
    <path d="M52 31q-2-18 12-22 14-3 20 9 5 11-4 22-8 8-21 2Z" fill="#414e47" stroke-width="2.5"/>
    <ellipse cx="66" cy="25" rx="7.2" ry="8.2" fill="#fff5dc" stroke="#29352f" stroke-width="1.6"/>
    <ellipse cx="68" cy="26" rx="2.7" ry="3.8" fill="#283630" stroke="none"/><circle cx="69" cy="24.5" r="1" fill="#fff" stroke="none"/>
    <path d="m77 30 20 5-19 8q-5-6-1-13Z" fill="#e0a03d" stroke="#9c682e" stroke-width="2"/>
    <path d="m43 69-2 9m16-9 2 9m-23 0h9m10 0h10" fill="none" stroke="#a9703d" stroke-width="2.5"/>
    <path d="M50 43q4 4 8 0" fill="none" stroke="#e7eee1" stroke-width="1.8"/>
    ${crowAccessories[variant]}
  </g>
</svg>`;

var e=`<svg viewBox="0 0 92 82" aria-hidden="true"><path d="M7 39 45 8l39 31" fill="#9a6846" stroke="#634936" stroke-width="4" stroke-linejoin="round"/><path d="M17 36 45 15l28 21v38H17Z" fill="#e7c98d" stroke="#76513a" stroke-width="3"/><path d="M38 74V50q7-10 14 0v24" fill="#80583f" stroke="#634936" stroke-width="2"/><rect x="23" y="43" width="11" height="12" rx="2" fill="#91b8b3" stroke="#76513a" stroke-width="2"/><path d="M71 20V3" stroke="#634936" stroke-width="2.5"/><path d="M73 4h16l-7 7 7 6H73Z" fill="#d86f66" stroke="#9a4e4b" stroke-width="1.5"/></svg>`,t=class{scene;host;onExit;layer;balloon;hud;giftsRoot;controls;rope;person;plus;zoomHint;house;menu;anchor;houseSide=1;stage=`flying`;frame=0;parkedTimer=0;previousFrame=0;elapsed=0;progress=.015;lateral=0;leftHeld=!1;rightHeld=!1;thrustHeld=!1;gifts=[];nextGiftAt=1.8;resources={leaf:0,coin:0,crystal:0};destroyed=!1;lastAnchorScreen=``;keyDown=e=>this.handleKey(e,!0);keyUp=e=>this.handleKey(e,!1);resize=()=>this.positionFlightElements();constructor(e,t,n){this.scene=e,this.host=t,this.onExit=n}start(){this.destroyed||this.layer||(this.layer=document.createElement(`div`),this.layer.className=`balloon-flight-layer`,this.layer.innerHTML=`
      <div class="flight-ground"><span>THE TREE CANOPY</span></div>
      <section class="flight-hud" aria-live="polite"><span class="flight-hud-title">TREE EXPLORER</span><button type="button" class="flight-state flight-branch-status" disabled>Climbing the tree</button><small>Gifts <b class="flight-leaf">0</b> · <b class="flight-coin">0</b> · <b class="flight-crystal">0</b></small><progress class="flight-progress" max="100" value="2"></progress><small class="flight-percent">2% of the climb</small></section>
      <svg class="flight-rope" aria-hidden="true"><path/></svg>
      <div class="flight-gifts"></div>
      <div class="flight-person"><svg viewBox="0 0 26 36" aria-hidden="true">
  <path d="m8 25-2 8q-.5 2 1.5 2h4l2-8 2 8h4q2 0 1.5-2l-2-9Z" fill="#76513f"/>
  <path d="M9 17q4-3 9 0l3 10q-7 4-15 0Z" fill="#6d9a72" stroke="#456c50" stroke-width="1.2"/>
  <path d="m9 19-4 5q-.8 1.5.7 2t4.5-4m6-3 4 4q1 1 2-.2t-4-6" fill="#f0c18b" stroke="#9c7054" stroke-width="1"/>
  <path d="M8 10q.5-6 5.5-6t5.5 6v5q-.5 6-5.5 6T8 15Z" fill="#f2c99a" stroke="#9c7054" stroke-width="1.2"/>
  <path d="M7.5 9q1-7 6.5-7 5 0 6.5 7-6-2-13 0Z" fill="#5e805f" stroke="#45634a" stroke-width="1.2"/>
  <path d="M8 8q5-3 12 0" fill="none" stroke="#d7e2bd" stroke-width="1.2" stroke-linecap="round"/>
  <circle cx="11.5" cy="12" r=".8" fill="#344a3c"/><circle cx="16.5" cy="12" r=".8" fill="#344a3c"/>
  <path d="M12 15q1.5 1.5 3 0" fill="none" stroke="#a76557" stroke-width=".9" stroke-linecap="round"/>
  <circle cx="9.5" cy="14.5" r="1" fill="#e49b88" opacity=".7"/><circle cx="18.5" cy="14.5" r="1" fill="#e49b88" opacity=".7"/>
  <path d="M8 18q5 3 10 0l1.5 3q-5 4-11 0Z" fill="#e8b85e" stroke="#bf8746" stroke-width=".8"/>
</svg></div>
      <div class="flight-balloon"><svg viewBox="0 0 120 172" role="img" aria-label="Colorful hot air balloon" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="balloon-gloss" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".86"/><stop offset=".34" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#182947" stop-opacity=".2"/></linearGradient>
    <linearGradient id="basket-shine" x1="0" x2="1"><stop stop-color="#9d5834"/><stop offset=".52" stop-color="#d79853"/><stop offset="1" stop-color="#70432e"/></linearGradient>
    <clipPath id="balloon-envelope"><path d="M60 7C86 7 106 25 109 51c3 25-9 48-24 63-8 8-17 14-25 17-8-3-17-9-25-17C20 99 8 76 11 51 14 25 34 7 60 7Z"/></clipPath>
    <filter id="balloon-shadow" x="-30%" y="-20%" width="160%" height="160%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#254536" flood-opacity=".24"/></filter>
  </defs>
  <g filter="url(#balloon-shadow)">
    <g clip-path="url(#balloon-envelope)">
      <path fill="#ee5d58" d="M0 0h25v140H0z"/><path fill="#f28b48" d="M25 0h18v140H25z"/><path fill="#f4c650" d="M43 0h17v140H43z"/>
      <path fill="#5dae83" d="M60 0h17v140H60z"/><path fill="#3d9bc1" d="M77 0h18v140H77z"/><path fill="#656fc2" d="M95 0h25v140H95z"/>
      <path d="M43 9C31 43 37 91 54 128M60 7c-1 38-1 85 0 124M77 10c12 34 6 82-11 118" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width="1.7"/>
      <path d="M60 7C86 7 106 25 109 51c3 25-9 48-24 63-8 8-17 14-25 17-8-3-17-9-25-17C20 99 8 76 11 51 14 25 34 7 60 7Z" fill="url(#balloon-gloss)"/>
      <path d="M29 28c8-10 17-14 27-15" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-opacity=".55"/>
    </g>
    <path d="M60 7C86 7 106 25 109 51c3 25-9 48-24 63-8 8-17 14-25 17-8-3-17-9-25-17C20 99 8 76 11 51 14 25 34 7 60 7Z" fill="none" stroke="#fff" stroke-width="2.2" stroke-opacity=".9"/>
    <path d="M39 111 48 137M81 111 72 137" fill="none" stroke="#76513d" stroke-width="1.8"/>
    <path d="m46 135-3 13q17 8 34 0l-3-13" fill="url(#basket-shine)" stroke="#68432f" stroke-width="1.8"/>
    <path d="m47 141 27 0M45 146l31 0" stroke="#f0c28a" stroke-width="1" stroke-opacity=".8"/>
  </g>
</svg></div>
      <div class="flight-house">${e}</div>
      <a class="flight-plus flight-profile-anchor" aria-label="Open traveler account"><span class="flight-profile-face" aria-hidden="true"></span></a>
      <div class="flight-zoom-hint"><span class="flight-magnifier" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.4"/><path d="m15.5 15.5 5 5M8 10.8h5.6M10.8 8v5.6"/></svg></span><span><b>Zoom a logo to reveal products</b><small>Wheel or pinch to zoom · drag to explore</small></span></div>
      <div class="flight-controls"><button class="flight-control flight-left" type="button" aria-label="Move left">‹</button><button class="flight-control flight-up" type="button" aria-label="Move up">↑</button><button class="flight-control flight-down" type="button" aria-label="Move down">↓</button><button class="flight-control flight-thrust" type="button"><span aria-hidden="true">»</span> Fly faster</button><button class="flight-control flight-right" type="button" aria-label="Move right">›</button><button class="flight-control flight-stop" type="button" aria-label="Choose a branch to land on"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 20h14"/></svg> Land</button><button class="flight-exit" type="button">Exit flight</button></div>
      <div class="flight-menu-backdrop"><section class="flight-menu" role="dialog" aria-modal="true" aria-labelledby="flight-menu-title"><button class="flight-menu-close" type="button" aria-label="Close">×</button><span class="flight-menu-eyebrow">A NEW HOME IN THE TREE</span><h3 id="flight-menu-title">Build your treehouse?</h3><p>A little home, a flag in the breeze, and a safe place for your collected gifts.</p><div class="flight-menu-gifts"><span>🍃 <b class="flight-menu-leaf">0</b></span><span>● <b class="flight-menu-coin">0</b></span><span>✦ <b class="flight-menu-crystal">0</b></span></div><button class="flight-build" type="button">Build my house <span>⌂</span></button><small>More ways to use gifts can be added later.</small></section></div>`,this.host.append(this.layer),this.balloon=this.layer.querySelector(`.flight-balloon`),this.hud=this.layer.querySelector(`.flight-hud`),this.giftsRoot=this.layer.querySelector(`.flight-gifts`),this.controls=this.layer.querySelector(`.flight-controls`),this.rope=this.layer.querySelector(`.flight-rope path`),this.person=this.layer.querySelector(`.flight-person`),this.plus=this.layer.querySelector(`.flight-plus`),this.zoomHint=this.layer.querySelector(`.flight-zoom-hint`),this.menu=this.layer.querySelector(`.flight-menu-backdrop`),this.bindControls(),this.bindFlightTouch(),this.bindBranchActions(),this.bindMooringControls(),this.layoutFlightControls(),window.addEventListener(`keydown`,this.keyDown),window.addEventListener(`keyup`,this.keyUp),window.addEventListener(`resize`,this.resize),this.positionFlightElements(),this.frame=requestAnimationFrame(this.tick))}
windSpeed=0;
lastWind='';
branchPins=new Map();
branchPinLimit=-1;
refreshBranchPins(){
  const anchors=this.scene.flightBranchAnchors||[];
  if(anchors.length!==this.branchPinLimit){
    this.branchPinLimit=anchors.length;
    this.demoBranches=new Set(occupiedBranchNumbers(anchors.length));
  }
  if(this.stage==='mooring'||this.stage==='choosing'){
    for(const pin of this.branchPins.values())pin.remove();
    this.branchPins.clear();
    return;
  }
  let own;
  try{own=JSON.parse(localStorage.getItem('logotree.treehouseBuilt.v1')||'null')?.number}catch{}
  const camera=this.scene.cameras.main,origin=camera.getWorldPoint(0,0);
  const {width,height}=this.scene.getFlightViewportSize();
  const visible=new Set();
  for(const anchor of anchors){
    if(!this.demoBranches?.has(anchor.number)&&own!==anchor.number)continue;
    if(this.stage==='parked'&&anchor.number===this.anchor?.number)continue;
    const x=(anchor.x-origin.x)*camera.zoom,y=(anchor.y-origin.y)*camera.zoom;
    if(x<18||x>width-18||y<38||y>height-32)continue;
    visible.add(anchor.number);
    let pin=this.branchPins.get(anchor.number);
    if(!pin){
      pin=document.createElement('button');
      pin.type='button';pin.className='branch-occupied-pin';
      pin.title='Moor at occupied branch '+anchor.number;
      pin.setAttribute('aria-label',pin.title);
      pin.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.8 10.6 4a2 2 0 0 1 2.8 0l7.6 6.8M5.5 10v8.6a1.4 1.4 0 0 0 1.4 1.4H17a1.5 1.5 0 0 0 1.5-1.5v-8.4M10 20v-5.7h4V20"/><path d="M18.3 3v4.4M16.1 5.2h4.4" stroke-width="1.45"/></svg>';
      pin.addEventListener('click',()=>this.stopAndMoor(anchors.find(item=>item.number===anchor.number)||anchor));
      this.layer.append(pin);
      this.branchPins.set(anchor.number,pin);
    }
    const transform='translate3d('+Math.round(x-15)+'px,'+Math.round(y-32)+'px,0)';
    if(pin.style.transform!==transform)pin.style.transform=transform;
  }
  for(const [number,pin] of this.branchPins)if(!visible.has(number)){pin.remove();this.branchPins.delete(number)}
}
syncParked=()=>{
  if(this.destroyed)return;
  this.steeringPad.hidden=this.stage!=='flying';
  const balloonTab=this.stage==='parked'||this.stage==='choosing'?0:-1;
  if(this.balloon.tabIndex!==balloonTab)this.balloon.tabIndex=balloonTab;
  this.refreshBranchPins();
  if(this.stage==='choosing'){
    this.updateLandingChoices();
    if(this.balloon.getAttribute('aria-expanded')==='true')this.positionBranchFan?.();
  }
  if(this.stage!=='parked'||!this.anchor)return;
  this.positionFlightElements();
  if(this.plus.getAttribute('aria-expanded')==='true')this.positionBranchFan?.();
};
collectSupply(kind){
  try{localStorage.setItem('logotree.flightResources.v1',JSON.stringify(this.resources))}catch{}
  showSupplyPickup(this.layer,kind);
}
hasBuiltOffice(){
  try{return JSON.parse(localStorage.getItem('logotree.officeRaidState.v1')||'null')?.hasOffice===true}catch{return false}
}
layoutFlightControls(){
  const pad=document.createElement('div');
  pad.className='flight-steering-pad';
  pad.setAttribute('role','group');
  pad.setAttribute('aria-label','Balloon steering');
  for(const [direction,arrow] of Object.entries({up:'↑',left:'←',right:'→',down:'↓'})){
    const button=this.layer.querySelector('.flight-'+direction);
    button.textContent=arrow;
    pad.append(button);
  }
  this.layer.append(pad);
  this.steeringPad=pad;
  const progress=this.hud.querySelector('.flight-leaf')?.parentElement;
  if(progress)progress.classList.add('flight-legacy-supplies');
  const supplies=document.createElement('section');
  supplies.className='flight-supply-status';
  supplies.setAttribute('aria-label','Supplies for units and traps');
  supplies.innerHTML='<div class="supply-items"><span>🍃 <b data-kind="leaf">0</b></span><span>● <b data-kind="coin">0</b></span><span>✦ <b data-kind="crystal">0</b></span></div>';
  this.hud.querySelector(".flight-state").after(supplies);
  this.supplyValues=[...supplies.querySelectorAll('[data-kind]')];
  this.refreshSupplies();
}
refreshSupplies(){
  for(const item of this.supplyValues||[]){
    const next=String(this.resources[item.dataset.kind]);
    if(item.textContent!==next)item.textContent=next;
  }
}
bindMooringControls(){
  this.branchStatus=this.hud.querySelector('.flight-branch-status');
  this.branchStatus.addEventListener('click',()=>{
    if(this.stage==='parked'&&Number.isInteger(this.anchor?.number))showBranchEstates(this.anchor.number);
  });
  this.resumeButton=document.createElement('button');
  this.resumeButton.type='button';
  this.resumeButton.className='flight-control flight-resume';
  this.resumeButton.textContent='Resume flight';
  this.resumeButton.hidden=true;
  this.controls.prepend(this.resumeButton);this.hud.append(this.controls);

  this.resumeButton.addEventListener('click',()=>this.resumeFlight());
  this.windLabel=document.createElement('span');
  this.windLabel.className='flight-wind-status';
  this.hud.append(this.windLabel);
  this.scene.game.events.on('postrender',this.syncParked);
}
updateWind(){
  const phase=this.elapsed%20;
  const envelope=Math.sin(Math.PI*Math.max(0,Math.min(1,(phase-7)/8)));
  const direction=Math.floor(this.elapsed/20)%2===0?1:-1;
  const touch=matchMedia('(pointer:coarse)').matches;
  this.windSpeed=Math.sin(this.elapsed*1.15)*12+direction*envelope*(touch?82:60);
  const next=envelope>.08?(direction>0?'Wind →':'← Wind'):(phase>=5&&phase<7?(direction>0?'Gust coming →':'← Gust coming'):'Calm wind');
  if(next!==this.lastWind){this.lastWind=next;this.windLabel.textContent=next}
}
chooseLanding(){
  if(this.stage!=='flying'||this.destroyed)return;
  this.stage='choosing';
  cancelAnimationFrame(this.frame);
  this.frame=0;
  this.leftHeld=this.rightHeld=this.upHeld=this.downHeld=this.thrustHeld=false;
  this.layer.classList.add('flight-choosing');
  this.resumeButton.hidden=false;
  this.windLabel.hidden=true;
  this.landingPins=new Map();
  this.updateLandingChoices();
}
updateLandingChoices(){
  const camera=this.scene.cameras.main,origin=camera.getWorldPoint(0,0);
  const {width,height}=this.scene.getFlightViewportSize();
  const balloonX=width/2+this.lateral,balloonY=height*.68+this.verticalOffset;
  let own;
  try{own=JSON.parse(localStorage.getItem('logotree.treehouseBuilt.v1')||'null')?.number}catch{}
  const visible=(this.scene.flightBranchAnchors||[])
    .filter(anchor=>Number.isInteger(anchor.number))
    .map(anchor=>({anchor,x:(anchor.x-origin.x)*camera.zoom,y:(anchor.y-origin.y)*camera.zoom,occupied:anchor.number===own||this.demoBranches?.has(anchor.number)}))
    .filter(point=>point.x>=35&&point.x<=width-35&&point.y>=38&&point.y<=height-32)
    .sort((a,b)=>Math.hypot(a.x-balloonX,a.y-balloonY)-Math.hypot(b.x-balloonX,b.y-balloonY));
  const choices=visible.filter(point=>point.occupied);
  let freeCount=0;
  for(const candidate of visible){
    if(candidate.occupied)continue;
    if(choices.every(point=>Math.hypot(point.x-candidate.x,point.y-candidate.y)>70)){choices.push(candidate);freeCount++}
    if(freeCount===3)break;
  }
  const caption=this.layer.querySelector('.flight-state');
  const next=choices.length?'Choose a branch':'No branch in view';
  if(caption.textContent!==next)caption.textContent=next;
  for(const [number,pin] of this.landingPins){
    if(choices.some(({anchor})=>anchor.number===number))continue;
    pin.remove();this.landingPins.delete(number);
  }
  for(const {anchor,x,y,occupied} of choices){
    let pin=this.landingPins.get(anchor.number);
    if(!pin){
      pin=document.createElement('button');
      pin.type='button';pin.className=occupied?'flight-landing-pin occupied':'flight-landing-pin';
      const free=document.createElement('span');
      free.className='flight-landing-free';
      if(occupied){
        free.innerHTML='<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 4 5 1 10 10-4 4L5 9 4 4Zm8 6 5-5 3-1-1 4-5 5M5 19l4-4m6 2 5 4m-11-4-5 4M17 15l4 4"/></svg>';
        free.title='Occupied';
      }else free.textContent='Free';
      pin.append(free,document.createTextNode('Branch '+anchor.number));
      pin.setAttribute('aria-label','Moor at '+(occupied?'occupied':'free')+' branch '+anchor.number);
      pin.addEventListener('click',()=>{if(this.stage==='choosing')this.stopAndMoor(anchor)});
      this.layer.append(pin);
      this.landingPins.set(anchor.number,pin);
    }
    const transform='translate3d('+Math.round(x)+'px,'+Math.round(y)+'px,0) translate(-50%,-100%)';
    if(pin.style.transform!==transform)pin.style.transform=transform;
  }
}
clearLandingChoices(){
  for(const pin of this.landingPins?.values()||[])pin.remove();
  this.landingPins?.clear();
  this.layer.classList.remove('flight-choosing');
}
resumeFlight(){
  if(this.destroyed)return;
  if(this.stage==='choosing'){
    this.closeBranchFan?.();
    this.clearLandingChoices();
    this.stage='flying';
    this.layer.querySelector('.flight-state').textContent='Climbing the tree';
    this.resumeButton.hidden=true;
    this.windLabel.hidden=false;
    this.previousFrame=0;
    this.frame=requestAnimationFrame(this.tick);
    return;
  }
  if(this.stage!=='parked')return;
  this.closeBranchFan?.();
  this.closeMenu();
  this.anchor=undefined;this.moorOffset=undefined;this.branchStatus.disabled=true;this.branchStatus.title='';
  this.stage='flying';
  this.lastAnchorScreen='';
  this.leftHeld=this.rightHeld=this.upHeld=this.downHeld=this.thrustHeld=false;
  this.lateral=this.verticalOffset=0;
  this.plus.classList.remove('visible');
  this.rope.closest('svg')?.classList.remove('visible');
  this.person.classList.remove('stepping');
  this.house?.remove();
  this.house=undefined;
  this.zoomHint.classList.remove('visible');
  this.controls.classList.remove('parked');
  this.layer.classList.remove('flight-parked','flight-mooring');
  this.layer.querySelector('.flight-state').textContent='Climbing the tree';
  this.resumeButton.hidden=true;
  this.windLabel.hidden=false;
  this.previousFrame=0;
  this.frame=requestAnimationFrame(this.tick);
}
bindFlightTouch(){
  this.flightTouch=new AbortController();
  const options={capture:true,passive:false,signal:this.flightTouch.signal};
  const block=event=>{
    if(this.stage!=='flying'&&this.stage!=='mooring')return;
    if(event.type!=='wheel'&&event.target instanceof Element&&event.target.closest('button,a,input,select,textarea,[role="dialog"],[role="button"]'))return;
    if(event.cancelable)event.preventDefault();
    event.stopImmediatePropagation();
  };
  for(const type of ['pointerdown','pointermove','pointerup','pointercancel','touchstart','touchmove','touchend','touchcancel','mousedown','mousemove','mouseup','wheel','gesturestart','gesturechange']){
    this.host.addEventListener(type,block,options);
  }
  window.addEventListener('blur',()=>{
    this.leftHeld=this.rightHeld=this.upHeld=this.downHeld=this.thrustHeld=false;
  },{signal:this.flightTouch.signal});
}
bindBranchActions(){
  const office=this.menu.querySelector('.flight-build');
  const panel=this.menu.querySelector('.flight-menu');
  const nav=document.createElement('div');
  nav.style.cssText='display:grid;gap:8px;margin-top:8px';
  nav.innerHTML='<button class="flight-control" type="button" data-branch-raid>⚔ Battle</button><button class="flight-control" type="button" data-branch-logo>✦ My logo</button><p data-branch-hint role="status" style="margin:0"></p>';
  office.after(nav);
  const url='/phaser2/flight-league-preview-20261213-homes/office-map-test/index.html';
  this.branchActions={office,raid:nav.querySelector('[data-branch-raid]'),hint:nav.querySelector('[data-branch-hint]')};
  const fan=document.createElement('div');
  fan.hidden=true;
  fan.className='flight-action-dock flight-reference-fan';
  fan.innerHTML='<div class="flight-action-fan"><button data-office type="button" class="flight-action flight-action-office"><span class="flight-action-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5M9.5 21v-7h5v7"/></svg></span><span class="flight-action-label">Office</span></button><button data-battle type="button" class="flight-action flight-action-battle"><span class="flight-action-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m4 4 5 1 10 10-4 4L5 9 4 4Zm8 6 5-5 3-1-1 4-5 5M5 19l4-4m6 2 5 4m-11-4-5 4M17 15l4 4"/></svg></span><span class="flight-action-label">Battle</span></button><button data-logo type="button" class="flight-action flight-action-logo"><span class="flight-action-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2c.9 6 4 9.1 10 10-6 .9-9.1 4-10 10-.9-6-4-9.1-10-10 6-.9 9.1-4 10-10Z"/><path d="M19 3v4m-2-2h4"/></svg></span><span class="flight-action-label">Logo</span></button></div><p class="flight-action-hint" role="status"></p>';
  this.layer.append(fan);
  const fanOffice=fan.querySelector('[data-office]'),fanBattle=fan.querySelector('[data-battle]'),fanNote=fan.querySelector('[role="status"]');
  let closeTimer=0,balloonPinned=false;
  const hide=()=>{
    if(this.stage==='choosing')this.plus.classList.remove('visible');
    balloonPinned=false;this.balloon.setAttribute('aria-expanded','false');this.layer.classList.remove('flight-branch-open');fan.hidden=true;fan.classList.remove('open','visible');this.plus.setAttribute('aria-expanded','false')};
  this.closeBranchFan=hide;
  this.positionBranchFan=()=>{
    const box=this.layer.getBoundingClientRect();
    const choosing=this.stage==='choosing';
    const anchor=(choosing?this.balloon:this.plus).getBoundingClientRect();
    const fit=(value,min,max)=>Math.max(min,Math.min(Math.max(min,max),value));
    if(choosing){
      const x=fit(anchor.left-box.left+(anchor.width-this.plus.offsetWidth)/2,8,box.width-this.plus.offsetWidth-8);
      const y=fit(anchor.bottom-box.top+7,8,box.height-this.plus.offsetHeight-8);
      this.plus.style.transform=`translate3d(${x}px,${y}px,0)`;
    }
    const center=anchor.left-box.left+(anchor.width-40)/2;
    const desiredY=anchor.top-box.top+(choosing?anchor.height-35:(anchor.height-40)/2);
    if(center<-40||center>box.width||desiredY<-40||desiredY>box.height+10){hide();return}
    const dockRight=Math.ceil(this.balloon.offsetWidth/2+16);
    const dockRise=Math.round(this.balloon.offsetHeight*.47+32);
    const actionWidth=fanOffice.offsetWidth||58;
    const widthNeeded=20+dockRight+35+actionWidth+8;
    // Allow for the last button, its label and the status note.
    const bottomNeeded=Math.max(50+fanNote.offsetHeight+10,20-dockRise+134+actionWidth+25);
    const x=fit(center,8,box.width-widthNeeded);
    const y=fit(desiredY,Math.max(8,dockRise-12),box.height-bottomNeeded);
    fan.dataset.fan='right';
    fan.style.setProperty('--dock-right',dockRight+'px');
    fan.style.setProperty('--dock-rise',dockRise+'px');
    fan.style.left=x+'px';
    fan.style.top=y+'px';
    const halfHint=fanNote.offsetWidth/2;
    fanNote.style.marginLeft=fit(0,8+halfHint-x-20,box.width-8-halfHint-x-20)+'px';
  };
  const show=()=>{
    const choosing=this.stage==='choosing';
    if(this.stage!=='parked'&&!choosing)return;
    clearTimeout(closeTimer);
    this.refreshBranchActions();
    fanOffice.title=office.textContent;fanOffice.querySelector('.flight-action-label').textContent='Office';
    fanOffice.setAttribute('aria-label',office.textContent);
    fanBattle.disabled=choosing||this.branchActions.raid.disabled;
    fanOffice.disabled=choosing&&!this.hasSavedBranch();
    fanNote.textContent=this.branchActions.hint.textContent;
    fanNote.classList.toggle('has-office-link',fanBattle.disabled&&this.hasSavedBranch());
    if(choosing)fanNote.textContent='Choose a branch to unlock its actions.';
    else if(fanBattle.disabled&&this.hasSavedBranch()){
      const link=document.createElement('a');
      link.href=url;
      link.textContent='Go to your office';
      fanNote.replaceChildren(document.createTextNode(this.hasBuiltOffice()?'Train fighters in your office. ':'Set up your office first. '),link);
    }
    if(choosing)this.plus.classList.add('visible');
    fan.hidden=false;
    this.positionBranchFan();
    if(fan.hidden)return;
    fan.classList.add('visible');
    requestAnimationFrame(()=>{if(!fan.hidden)fan.classList.add('open')});
    this.plus.setAttribute('aria-expanded','true');this.balloon.setAttribute('aria-expanded','true');this.layer.classList.add('flight-branch-open');
  };
  this.openBranchFan=show;
  fan.id='flight-branch-menu';
  this.balloon.setAttribute('role','button');
  this.balloon.setAttribute('aria-label','Toggle branch menu');
  this.balloon.setAttribute('aria-controls',fan.id);
  this.balloon.setAttribute('aria-expanded','false');
  const toggleBalloonMenu=event=>{
    if(this.stage!=='parked'&&this.stage!=='choosing')return;
    event.preventDefault();
    event.stopPropagation();
    if(!fan.hidden){hide();return;}
    balloonPinned=true;
    show();
  };
  this.balloon.addEventListener('click',toggleBalloonMenu);
  this.balloon.addEventListener('keydown',event=>{
    if(!event.repeat&&(event.key==='Enter'||event.key===' '))toggleBalloonMenu(event);
  });
  const avatarKey='logotree.travelerOfficeAvatar.v1';
  let avatar;
  try{
    avatar=Number.parseInt(localStorage.getItem(avatarKey)||'',10);
    if(!Number.isInteger(avatar)||avatar<0||avatar>=30){
      avatar=Math.floor(Math.random()*30);
      localStorage.setItem(avatarKey,String(avatar));
    }
  }catch{avatar=0}
  const updateAvatar=(fallback)=>{
    const face=this.plus.querySelector('.flight-profile-face');
    let custom;
    try{custom=JSON.parse(localStorage.getItem('logotree.identitySettings.homesPreview.v1')||'{}').avatarData}catch{}
    const image=/^data:image\/(?:png|jpeg|webp);base64,/.test(custom||'')?custom:null;
    face.style.backgroundImage=image?'url("'+image+'")':'';
    face.style.backgroundSize=image?'cover':'';
    face.style.backgroundPosition=image?'center':(fallback%6)*20+'% '+Math.floor(fallback/6)*25+'%';
    face.style.transform=image?'none':'';
  };
  updateAvatar(avatar);
  this.plus.setAttribute('aria-expanded','false');
  this.plus.addEventListener('pointerenter',event=>{if(event.pointerType==='mouse')show()});
  const deferHide=event=>{if(!balloonPinned&&event.pointerType==='mouse')closeTimer=setTimeout(hide,450)};
  this.plus.addEventListener('pointerleave',deferHide);
  fan.addEventListener('pointerenter',()=>clearTimeout(closeTimer));
  fanNote.addEventListener('pointerenter',()=>clearTimeout(closeTimer));
  fan.addEventListener('pointerleave',deferHide);
  fan.querySelectorAll('button').forEach(button=>{button.addEventListener('pointerenter',()=>clearTimeout(closeTimer));button.addEventListener('pointerleave',deferHide)});
  fan.addEventListener('pointerleave',deferHide);
  const profile=new URL(url,location.origin);
  profile.searchParams.set('profile','1');
  profile.searchParams.set('returnTo',location.pathname+location.search);
  this.plus.href=profile.href;
  const openTravelerProfile=(panel,trigger)=>{
    if(document.querySelector('.flight-traveler-overlay[open]'))return;
    const selectedProfile=new URL(profile);
    if(panel)selectedProfile.searchParams.set('profileTab',panel);
    hide();
    const overlay=document.createElement('dialog');
    overlay.className='flight-traveler-overlay';
    overlay.setAttribute('aria-label','Your Traveler');
    const frame=document.createElement('iframe');
    frame.title='Your Traveler';
    const frameUrl=new URL(selectedProfile);
    frameUrl.searchParams.set('profile','overlay');
    frame.src=frameUrl.href;
    const fallback=document.createElement('div');
    fallback.className='flight-traveler-loading';
    const close=document.createElement('button');
    close.type='button';close.textContent='Close';close.onclick=()=>overlay.close();
    const direct=document.createElement('a');direct.href=selectedProfile.href;direct.textContent='Open profile directly';
    fallback.append(close,direct);
    overlay.append(frame,fallback);
    const listener=event=>{
      if(event.origin!==location.origin||event.source!==frame.contentWindow)return;
      if(event.data?.type==='traveler-overlay-ready')fallback.hidden=true;
      if(event.data?.type==='traveler-overlay-close')overlay.close();
    };
    window.addEventListener('message',listener);
    overlay.addEventListener('close',()=>{
      window.removeEventListener('message',listener);
      overlay.remove();
      try{
        const next=Number.parseInt(localStorage.getItem(avatarKey)||'',10);
        updateAvatar(Number.isInteger(next)&&next>=0&&next<30?next:avatar);
      }catch{}
      if(this.stage==='choosing'&&fan.hidden)this.balloon.focus({preventScroll:true});
      else if(trigger===this.plus||fan.hidden)this.plus.focus({preventScroll:true});
      else trigger.focus({preventScroll:true});
    },{once:true});
    document.body.append(overlay);
    overlay.showModal();
  };
  this.plus.addEventListener('click',event=>{
    event.stopImmediatePropagation();
    if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    openTravelerProfile(null,this.plus);
  },true);
  this.layer.addEventListener('keydown',event=>{if(event.key==='Escape'&&!fan.hidden){hide();this.plus.focus()}});
  fanOffice.addEventListener('click',()=>office.click());
  fanBattle.addEventListener('click',()=>this.branchActions.raid.click());
  fan.querySelector('[data-logo]').addEventListener('click',event=>openTravelerProfile('logo',event.currentTarget));

  office.addEventListener('click',event=>{
    event.stopImmediatePropagation();
    if(this.hasBuiltOffice()&&this.hasSavedBranch()){this.closeBranchFan?.();showOwnedOffices();return;}
    if(this.hasSavedBranch()){location.assign(url);return;}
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
    });
  },true);
  this.branchActions.raid.addEventListener('click',()=>{if(!this.branchActions.raid.disabled)showBranchEstates(this.anchor?.number)});
  nav.querySelector('[data-branch-logo]').addEventListener('click',event=>openTravelerProfile('logo',event.currentTarget));
}
hasSavedBranch(){
  try{return Boolean(localStorage.getItem('logotree.treehouseBuilt.v1'))}catch{return false}
}
refreshBranchActions(){
  const {office,raid,hint}=this.branchActions;
  const owns=Boolean(this.house)||this.hasSavedBranch();
  let state=null;
  try{state=JSON.parse(localStorage.getItem('logotree.officeRaidState.v1')||'null')}catch{}
  const raiders=(Number(state?.advocates)||0)+(Number(state?.analysts)||0);
  office.textContent=owns?'⌂ Go to Office':'⌂ Build Office';
  this.menu.querySelector('#flight-menu-title').textContent='Branch actions';
  this.menu.querySelector('.flight-menu > p').textContent='Choose what to do on this branch.';
  this.menu.querySelector('.flight-menu > small').hidden=true;
  raid.disabled=!owns||!state?.hasOffice||raiders<=0;
  hint.textContent=!owns||!state?.hasOffice?'Build your office to unlock battles.':raiders<=0?'Recruit an Advocate or Case Analyst to unlock battles.':raiders+' raiders ready.';
}
bindControls(){let e=(e,t)=>{let n=this.layer.querySelector(e);n.addEventListener(`pointerdown`,e=>{e.preventDefault(),t(!0),n.setPointerCapture(e.pointerId)});let r=e=>{e.preventDefault(),t(!1)};n.addEventListener(`pointerup`,r),n.addEventListener(`pointercancel`,r),n.addEventListener(`lostpointercapture`,r)};e(`.flight-left`,e=>{this.leftHeld=e}),e(`.flight-right`,e=>{this.rightHeld=e}),e(`.flight-up`,e=>{this.upHeld=e}),e(`.flight-down`,e=>{this.downHeld=e}),e(`.flight-thrust`,e=>{this.thrustHeld=e}),this.layer.querySelector(`.flight-stop`).addEventListener(`click`,()=>this.chooseLanding()),this.layer.querySelector(`.flight-exit`).addEventListener(`click`,()=>this.onExit()),this.plus.addEventListener(`click`,()=>this.openMenu()),this.layer.querySelector(`.flight-menu-close`).addEventListener(`click`,()=>this.closeMenu()),this.menu?.addEventListener(`click`,e=>{e.target===this.menu&&this.closeMenu()}),this.layer.querySelector(`.flight-build`).addEventListener(`click`,()=>this.branchActions.office.click())}handleKey(e,t){if(e.target instanceof HTMLElement&&/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;let n=e.key.toLowerCase();[`arrowleft`,`a`,`arrowright`,`d`,`arrowup`,`w`,`arrowdown`,`s`,` `].includes(n)&&e.preventDefault(),this.stage===`flying`&&((n===`arrowleft`||n===`a`)&&(this.leftHeld=t),(n===`arrowright`||n===`d`)&&(this.rightHeld=t),(n===`arrowup`||n===`w`)&&(this.upHeld=t),(n===`arrowdown`||n===`s`)&&(this.downHeld=t),n===` `&&(this.thrustHeld=t),t&&n===`escape`&&this.chooseLanding())}tick=e=>{if(this.destroyed)return;let t=Math.min(48,this.previousFrame?e-this.previousFrame:16)/1e3;this.previousFrame=e,this.elapsed+=t,this.stage===`flying`?this.updateFlight(t):this.stage===`mooring`&&this.updateMooring(e),this.frame=this.stage===`parked`?0:requestAnimationFrame(this.tick)};upHeld=false;downHeld=false;verticalOffset=0;updateFlight(e){let t=this.scene.getFlightViewportSize(),i=Math.min(t.width*.34,Math.max(0,t.width/2-46));this.verticalOffset=Math.max(-t.height*.34,Math.min(t.height*.12,this.verticalOffset+(Number(this.downHeld)-Number(this.upHeld))*205*e));this.updateWind(),this.lateral+=((Number(this.rightHeld)-Number(this.leftHeld))*220+this.windSpeed)*e,this.lateral=Math.max(-i,Math.min(i,this.lateral)),this.progress+=e*(this.thrustHeld?.027:.009);
    if(this.progress>=1){
      this.progress%=1;
      for(const gift of this.gifts)gift.node.remove();
      this.gifts.length=0;
      this.flyingCrow?.node.remove();
      this.flyingCrow=null;
      this.nextGiftAt=this.elapsed+1.8;
    }
    let a=this.scene.getFlightPathPosition(this.progress);if(a){this.scene.setFlightCamera(a.x,a.y,.68);let e=t.width/2+this.lateral,r=(t.height*.68+this.verticalOffset);this.setBalloon(e,r,Math.sin(this.elapsed*1.7)*2.5),this.layer.style.setProperty(`--ground-opacity`,String(Math.max(0,1-this.progress*2.8)))}this.updateHud(),this.elapsed>=this.nextGiftAt&&this.spawnGift(),this.updateGifts(e,t.width,t.height,t.width/2+this.lateral,(t.height*.68+this.verticalOffset));this.updateFlyingCrow(e,t.width,t.height,t.width/2+this.lateral,t.height*.68+this.verticalOffset)}
crowEnabled=new URLSearchParams(location.search).get('crows')==='1';
flyingCrow=null;
nextFlyingCrow=8;
updateFlyingCrow(dt,width,height,x,y){
  if(!this.crowEnabled)return;
  if(!this.flyingCrow && this.elapsed>=this.nextFlyingCrow){
    const direction=Math.random()<.5?1:-1;
    const node=document.createElement('div');
    node.setAttribute('aria-hidden','true');
    node.style.cssText='position:absolute;left:0;top:0;width:65px;height:55px;pointer-events:none;z-index:5';
    node.innerHTML=crowSvg(Math.floor(Math.random()*crowAccessories.length));
    this.layer.append(node);
    this.flyingCrow={node,x:direction>0?-40:width+40,y:Math.max(32,Math.min(height-45,y+(Math.random()-.5)*92)),speed:direction*95};
    this.nextFlyingCrow=this.elapsed+12+Math.random()*5;
  }
  const crow=this.flyingCrow;
  if(!crow)return;
  crow.x+=crow.speed*dt;
  crow.node.style.transform='translate3d('+(crow.x-32)+'px,'+(crow.y-26)+'px,0) scaleX('+Math.sign(crow.speed)+')';
  if(Math.hypot(crow.x-x,crow.y-y)<42){
    crow.node.remove();
    this.flyingCrow=null;
    const stocked=['leaf','coin','crystal'].filter(kind=>this.resources[kind]>0);
    const lost=stocked[Math.floor(Math.random()*stocked.length)];
    if(lost){
      this.resources[lost]--;
      try{localStorage.setItem('logotree.flightResources.v1',JSON.stringify(this.resources))}catch{}
      this.updateHud();
    }
    const pop=document.createElement('div');
    pop.setAttribute('role','status');
    pop.style.cssText='position:absolute;left:50%;top:45%;translate:-50% -50%;pointer-events:none;z-index:30;padding:12px 20px;border-radius:30px;background:#303a36dc;color:#fff7df;text-align:center;font-weight:700;box-shadow:0 0 18px 10px #69736b66';
    pop.textContent=lost?'Balloon hit · −1 '+lost:'Balloon hit';
    this.layer.append(pop);
    pop.animate([{opacity:0,transform:'scale(.92)'},{opacity:1,offset:.15},{opacity:1,offset:.65},{opacity:0,transform:'scale(1.12)'}],{duration:1350}).finished.then(()=>pop.remove(),()=>pop.remove());
  }else if(crow.x<-75||crow.x>width+75){
    crow.node.remove();
    this.flyingCrow=null;
  }
}
updateHud(){this.refreshSupplies();let e=Math.min(100,Math.round(this.progress*100));this.layer.querySelector(`.flight-progress`).value=e,this.layer.querySelector(`.flight-percent`).textContent=`${e}% of the climb`,this.layer.querySelector(`.flight-leaf`).textContent=String(this.resources.leaf),this.layer.querySelector(`.flight-coin`).textContent=String(this.resources.coin),this.layer.querySelector(`.flight-crystal`).textContent=String(this.resources.crystal),this.layer.querySelector(`.flight-menu-leaf`).textContent=String(this.resources.leaf),this.layer.querySelector(`.flight-menu-coin`).textContent=String(this.resources.coin),this.layer.querySelector(`.flight-menu-crystal`).textContent=String(this.resources.crystal)}spawnGift(){if(this.stage!==`flying`||this.gifts.length>=4){this.nextGiftAt=this.elapsed+.9;return}let e=this.scene.getFlightViewportSize(),t=[`leaf`,`coin`,`crystal`],n=t[Math.floor(Math.random()*t.length)],r=document.createElement(`div`);r.className=`flight-gift flight-gift-${n}`,r.innerHTML=`<svg viewBox="0 0 64 72" aria-hidden="true">
  <path class="parachute-canopy" d="M3 30C7 13 18 4 32 4s25 9 29 26q-2 6-7 2-4 7-10 2-5 7-12 2-7 5-12-1-6 5-11-2-4 4-6-3Z" fill="#fff8e9" stroke="#627c69" stroke-width="2" stroke-linejoin="round"/>
  <path d="M32 5 8 31m24-26-12 28m12-28v30m0-30 12 28M32 5l24 26" fill="none" stroke="#fff" stroke-opacity=".78" stroke-width="1.4"/>
  <path d="M4 30q4 6 8 1m1 2q5 5 10-1m2 2q7 4 13-1m2 1q6 5 11-1m2 1q6 5 9-2" fill="none" stroke="#526f5a" stroke-width="1.5" stroke-linecap="round"/>
  <path d="m5 30 18 26m-10-24 13 24m9-21-2 21m16-24L40 56m19-26L41 56" fill="none" stroke="#88775e" stroke-width="1.25" stroke-linecap="round"/>
  <path d="M23 57h18v12H23z" fill="#f2d9a2" stroke="#806044" stroke-width="1.5"/><path d="M23 60h18v3H23z" fill="#d77268"/><path d="M31 57v12" stroke="#d77268" stroke-width="2"/>
  <path d="M32 57c-7-6-10 1-1 2 8-1 5-8 1-2Z" fill="#d77268" stroke="#9f5c51" stroke-width=".8"/>
</svg><span>${n===`leaf`?`🍃`:n===`coin`?`●`:`✦`}</span>`,this.giftsRoot.append(r);let i={kind:n,x:35+Math.random()*Math.max(20,e.width-70),y:-35,speed:55+Math.random()*40,node:r};this.gifts.push(i),this.nextGiftAt=this.elapsed+3.2+Math.random()*2.1,this.positionGift(i)}updateGifts(e,t,n,r,i){for(let a=this.gifts.length-1;a>=0;a--){let o=this.gifts[a];o.y+=o.speed*e,this.positionGift(o),Math.hypot(o.x-r,o.y-i)<48?(this.resources[o.kind]++,this.collectSupply(o.kind),o.node.remove(),this.gifts.splice(a,1),this.updateHud()):(o.y>n+45||o.x<-25||o.x>t+25)&&(o.node.remove(),this.gifts.splice(a,1))}}positionGift(e){e.node.style.transform=`translate3d(${e.x-28}px,${e.y-35}px,0)`}stopAndMoor(branch){if(this.stage!=='flying'&&!((this.stage==='parked'||this.stage==='choosing')&&branch))return;
const fromParked=this.stage==='parked',fromChoice=this.stage==='choosing',start=fromParked?this.anchorScreen():null;
if(fromChoice)this.closeBranchFan?.();
if(fromChoice){this.clearLandingChoices();this.resumeButton.hidden=true;this.previousFrame=0;this.frame=requestAnimationFrame(this.tick)}
if(fromParked){this.closeBranchFan?.();this.plus.classList.remove('visible');this.previousFrame=0;this.frame=requestAnimationFrame(this.tick)}
this.flyingCrow?.node.remove();this.flyingCrow=null;this.stage=`mooring`,this.leftHeld=this.rightHeld=this.thrustHeld=!1;for(let e of this.gifts)e.node.remove();this.gifts.length=0;let e=branch||this.scene.getVisibleFlightBranchAnchor(),t=this.scene.getFlightPathPosition(this.progress),n=e||(t?{...t,side:1}:void 0);if(!n){this.stage=`parked`,this.showParkedUi();return}this.anchor=n;this.moorOffset=undefined;this.captureMoorOffset();let r=this.anchorScreen(),i=start?.x??this.scene.getFlightViewportSize().width/2+this.lateral,a=start?.y??this.scene.getFlightViewportSize().height*.68+this.verticalOffset;this.layer.dataset.moorStart=`${performance.now()}:${i}:${a}:${r.x}:${r.y}`,this.layer.querySelector(`.flight-state`).textContent=`Mooring at a branch…`,this.layer.classList.add(`flight-mooring`),this.updateHud()}updateMooring(e){let[t,n,r,i,a]=(this.layer.dataset.moorStart||``).split(`:`).map(Number),o=Math.min(1,(e-t)/1050),s=1-(1-o)**3;this.setBalloon(n+(i-n)*s,r+(a-r)*s,(1-s)*8),o<1||(this.stage=`parked`,this.layer.classList.remove(`flight-mooring`),this.layer.classList.add(`flight-parked`),this.rope.closest(`svg`)?.classList.add(`visible`),this.person.style.transform=`translate3d(${i-12}px,${a+30}px,0)`,this.person.offsetWidth,this.person.classList.add(`stepping`),this.showParkedUi(),this.plus.classList.add(`visible`),this.positionFlightElements(),this.openBranchFan())}showParkedUi(){this.resumeButton.hidden=false;
  this.branchStatus.disabled=!Number.isInteger(this.anchor?.number);
  this.branchStatus.title=this.branchStatus.disabled?'':'View estates on this branch';

  if(Number.isInteger(this.anchor?.number)){
    if(!this.branchBadge){
      this.branchBadge=document.createElement('span');
      this.branchBadge.className='flight-balloon-branch-badge';
      this.balloon.append(this.branchBadge);
    }
    this.branchBadge.textContent='Branch '+this.anchor.number;
  }else if(this.branchBadge){this.branchBadge.textContent='';}
this.windLabel.hidden=true;this.layer.querySelector(`.flight-state`).textContent=this.anchor?.number?`Branch ${this.anchor.number}`:`Landed`,this.layer.classList.add(`flight-parked`),this.controls.classList.add(`parked`),this.zoomHint.classList.add(`visible`),this.positionFlightElements()}branchScreen(){
  const camera=this.scene.cameras.main;
  const origin=camera.getWorldPoint(0,0);return{x:(this.anchor.x-origin.x)*camera.zoom,y:(this.anchor.y-origin.y)*camera.zoom};
}
captureMoorOffset(){
  const anchor=this.branchScreen(),desired=this.anchorScreen(),view=this.scene.getFlightViewportSize();
  const mx=Math.min(52,view.width/2),my=Math.min(88,view.height/2);
  this.moorOffset={
    x:Math.max(mx,Math.min(view.width-mx,desired.x))-anchor.x,
    y:Math.max(my,Math.min(view.height-my,desired.y))-anchor.y,
  };
}
anchorScreen(){
  if(!this.anchor){const view=this.scene.getFlightViewportSize();return{x:view.width/2,y:view.height*.68}}
  const point=this.branchScreen();
  this.houseSide=this.anchor.side;
  return{x:point.x+(this.moorOffset?.x??-this.houseSide*96),y:point.y+(this.moorOffset?.y??-108)};
}
positionFlightElements(){if(this.destroyed||!this.anchor||this.stage===`flying`)return;let e=this.branchScreen(),t=this.anchorScreen(),n=`${e.x.toFixed(1)}:${e.y.toFixed(1)}:${t.x.toFixed(1)}:${t.y.toFixed(1)}:${this.scene.getZoom().toFixed(3)}`;n!==this.lastAnchorScreen&&(this.lastAnchorScreen=n,this.balloon.style.transform=`translate3d(${t.x}px,${t.y}px,0) translate(-50%,-50%)`,this.rope.setAttribute(`d`,`M ${t.x+8} ${t.y+34} Q ${t.x-this.anchor.side*15} ${t.y+62}, ${e.x} ${e.y}`),this.person.style.transform=`translate3d(${e.x-12}px,${e.y-34}px,0)`,this.plus.style.transform=`translate3d(${t.x-this.plus.offsetWidth/2}px,${t.y+this.balloon.offsetHeight/2+7}px,0)`,this.house&&(this.house.style.transform=`translate3d(${e.x+this.houseSide*74-44}px,${e.y-83}px,0)`))}setBalloon(e,t,n=0){this.balloon.style.transform=`translate3d(${e}px,${t}px,0) translate(-50%,-50%) rotate(${n}deg)`}openMenu(){if(this.stage!==`parked`)return;this.updateHud();this.refreshBranchActions();this.menu?.classList.add(`open`)}closeMenu(){this.menu?.classList.remove(`open`)}buildHouse(){this.anchor&&!this.house&&(this.closeMenu(),this.house=document.createElement(`div`),this.house.className=`flight-house visible`,this.house.innerHTML=e,this.layer.append(this.house),this.positionFlightElements(),this.plus.classList.add(`visible`),this.layer.querySelector(`.flight-state`).textContent=this.anchor?.number?`Branch ${this.anchor.number}`:`Office built`)}destroy(){if(!this.destroyed){this.destroyed=!0,this.flightTouch?.abort(),this.scene.game.events.off("postrender",this.syncParked),cancelAnimationFrame(this.frame),window.clearInterval(this.parkedTimer),window.removeEventListener(`keydown`,this.keyDown),window.removeEventListener(`keyup`,this.keyUp),window.removeEventListener(`resize`,this.resize);for(let e of this.gifts)e.node.remove();this.gifts.length=0,this.layer?.remove()}}};export{t as BalloonFlightController};