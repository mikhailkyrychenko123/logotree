import type { TreeScene } from './game';
import './balloon-flight.css';
import { loadPreviewGameState, savePreviewGameState } from './game-state-sync';

type Stage = 'flying' | 'mooring' | 'parked';
type GiftKind = 'leaf' | 'coin' | 'crystal';
type Gift = { kind: GiftKind; x: number; y: number; speed: number; node: HTMLDivElement };
type Crow = { x: number; y: number; speed: number; node: HTMLDivElement };
type Point = { x: number; y: number; side: number };
const CROWS_ENABLED = new URLSearchParams(location.search).get('crows') === '1';
const TRAVELER_AVATAR_KEY = 'logotree.travelerOfficeAvatar.v1';
const TREEHOUSE_KEY = 'logotree.treehouseBuilt.v1';
const RAID_STATE_KEY = 'logotree.officeRaidState.v1';
const FLIGHT_RESOURCES_KEY = 'logotree.flightResources.v1';
const OFFICE_PREVIEW_ROOT = 'office-map-test/';
const TREE_AVATAR_SHEET = new URL(`${OFFICE_PREVIEW_ROOT}units/storyboards/traveler-office-avatars-30.png`, document.baseURI).href;
const MOORING_FRAMES = 66;
const MOORING_DURATION_MS = MOORING_FRAMES / 30 * 1000;

const balloonSvg = `<svg viewBox="0 0 120 172" role="img" aria-label="Colorful hot air balloon" xmlns="http://www.w3.org/2000/svg">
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
</svg>`;
const personSvg = `<svg viewBox="0 0 26 36" aria-hidden="true">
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
</svg>`;
const houseSvg = `<svg viewBox="0 0 92 82" aria-hidden="true"><path d="M7 39 45 8l39 31" fill="#9a6846" stroke="#634936" stroke-width="4" stroke-linejoin="round"/><path d="M17 36 45 15l28 21v38H17Z" fill="#e7c98d" stroke="#76513a" stroke-width="3"/><path d="M38 74V50q7-10 14 0v24" fill="#80583f" stroke="#634936" stroke-width="2"/><rect x="23" y="43" width="11" height="12" rx="2" fill="#91b8b3" stroke="#76513a" stroke-width="2"/><path d="M71 20V3" stroke="#634936" stroke-width="2.5"/><path d="M73 4h16l-7 7 7 6H73Z" fill="#d86f66" stroke="#9a4e4b" stroke-width="1.5"/></svg>`;
const crowAccessories = [
  '<path d="M36 20q1-13 15-15 11 1 15 9l-3 7-25 3Z" fill="#d6a548" stroke="#8d6630" stroke-width="2"/><path d="M38 19q13 4 27 0" fill="none" stroke="#f5d98b" stroke-width="3" stroke-linecap="round"/><circle cx="50" cy="5" r="4" fill="#e9c66c" stroke="#8d6630" stroke-width="1.5"/>',
  '<path d="M44 26a7 7 0 1 1 14 0m3 0a7 7 0 1 1 14 0M58 25h4" fill="none" stroke="#c88e38" stroke-width="3"/><path d="M40 21 36 18m39 3 4-3" stroke="#735539" stroke-width="2" stroke-linecap="round"/>',
  '<path d="M24 54q16 8 31-2l8 8q-17 14-37 4Z" fill="#d76e62" stroke="#8f4d48" stroke-width="2"/><path d="m46 59-1 12 8-4" fill="#e69a7a" stroke="#8f4d48" stroke-width="1.5" stroke-linejoin="round"/>',
  '<path d="m40 11 5-8 6 7 7-8 3 10 9-2-5 9-25 2Z" fill="#e8c45f" stroke="#916e32" stroke-width="2" stroke-linejoin="round"/><circle cx="51" cy="9" r="1.5" fill="#fff5c4"/>',
  '<path d="m37 21 4-13 4 9 7-12 2 12 9-7-4 14-20 4Z" fill="#667a9a" stroke="#394758" stroke-width="2"/><path d="M44 16q10-5 17 0" fill="none" stroke="#c5d3e2" stroke-width="2"/>'
];
const crowSvg = (variant: number): string => `<svg viewBox="0 0 100 84" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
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
const parachuteSvg = `<svg viewBox="0 0 64 72" aria-hidden="true">
  <path class="parachute-canopy" d="M3 30C7 13 18 4 32 4s25 9 29 26q-2 6-7 2-4 7-10 2-5 7-12 2-7 5-12-1-6 5-11-2-4 4-6-3Z" fill="#fff8e9" stroke="#627c69" stroke-width="2" stroke-linejoin="round"/>
  <path d="M32 5 8 31m24-26-12 28m12-28v30m0-30 12 28M32 5l24 26" fill="none" stroke="#fff" stroke-opacity=".78" stroke-width="1.4"/>
  <path d="M4 30q4 6 8 1m1 2q5 5 10-1m2 2q7 4 13-1m2 1q6 5 11-1m2 1q6 5 9-2" fill="none" stroke="#526f5a" stroke-width="1.5" stroke-linecap="round"/>
  <path d="m5 30 18 26m-10-24 13 24m9-21-2 21m16-24L40 56m19-26L41 56" fill="none" stroke="#88775e" stroke-width="1.25" stroke-linecap="round"/>
  <path d="M23 57h18v12H23z" fill="#f2d9a2" stroke="#806044" stroke-width="1.5"/><path d="M23 60h18v3H23z" fill="#d77268"/><path d="M31 57v12" stroke="#d77268" stroke-width="2"/>
  <path d="M32 57c-7-6-10 1-1 2 8-1 5-8 1-2Z" fill="#d77268" stroke="#9f5c51" stroke-width=".8"/>
</svg>`;

export class BalloonFlightController {
  private readonly scene: TreeScene;
  private readonly host: HTMLElement;
  private readonly onExit: () => void;
  private layer!: HTMLDivElement;
  private balloon!: HTMLDivElement;
  private hud!: HTMLDivElement;
  private giftsRoot!: HTMLDivElement;
  private controls!: HTMLDivElement;
  private rope!: SVGPathElement;
  private person!: HTMLDivElement;
  private landingRing!: HTMLDivElement;
  private landingLabel!: HTMLDivElement;
  private landingSitesRoot!: HTMLDivElement;
  private crowRoot!: HTMLDivElement;
  private resourcePurse!: HTMLDivElement;
  private hitEffect!: HTMLDivElement;
  private actionDock!: HTMLDivElement;
  private plus!: HTMLButtonElement;
  private zoomHint!: HTMLDivElement;
  private mooringCaption!: HTMLDivElement;
  private house?: HTMLDivElement;
  private readonly flightInput = new AbortController();
  private logoNote!: HTMLDivElement;
  private landingSites: HTMLDivElement[] = [];
  private siteAnchors: Point[] = [];
  private anchor?: Point;
  private houseSide = 1;
  private stage: Stage = 'flying';
  private frame = 0;
  private parkedTimer = 0;
  private branchMenuCloseTimer = 0;
  private hitEffectTimer = 0;
  private previousFrame = 0;
  private elapsed = 0;
  private progress = 0.015;
  private lateral = 0;
  private leftHeld = false;
  private rightHeld = false;
  private upHeld = false;
  private downHeld = false;
  private thrustHeld = false;
  private verticalOffset = 0;
  private gifts: Gift[] = [];
  private crows: Crow[] = [];
  private nextGiftAt = 1.8;
  private nextCrowAt = 7.5;
  private resources: Record<GiftKind, number> = { leaf: 0, coin: 0, crystal: 0 };
  private destroyed = false;
  private lastAnchorScreen = '';
  private keyDown = (event: KeyboardEvent) => this.handleKey(event, true);
  private keyUp = (event: KeyboardEvent) => this.handleKey(event, false);
  private flightLateralLimit = 0;
  private mooringStartedAt = 0;
  private mooringFrom = { x: 0, y: 0 };
  private mooringTarget = { x: 0, y: 0 };
  private mooringFrame = 0;
  private resize = () => { this.updateFlightBounds(); this.positionFlightElements(); };

  constructor(scene: TreeScene, host: HTMLElement, onExit: () => void) {
    this.scene = scene;
    this.host = host;
    this.onExit = onExit;
  }

  start(): void {
    if (this.destroyed || this.layer) return;
    this.layer = document.createElement('div');
    this.layer.className = 'balloon-flight-layer';
    this.layer.innerHTML = `
      <div class="flight-ground"><span>THE TREE CANOPY</span></div>
      <section class="flight-hud" aria-live="polite"><span class="flight-hud-title">TREE EXPLORER</span><strong class="flight-state">Climbing the tree</strong><progress class="flight-progress" max="100" value="2"></progress><small class="flight-percent">2% of the climb</small></section>
      <section class="flight-resource-purse" aria-label="Collected supplies for units and traps"><span class="flight-resource-heading">SUPPLIES <small>FOR UNITS &amp; TRAPS</small></span><div class="flight-resource-row"><span class="flight-resource-item" data-resource="leaf" title="Leaves"><i aria-hidden="true">🍃</i><b class="flight-leaf">0</b></span><span class="flight-resource-item" data-resource="coin" title="Coins"><i aria-hidden="true">●</i><b class="flight-coin">0</b></span><span class="flight-resource-item" data-resource="crystal" title="Crystals"><i aria-hidden="true">✦</i><b class="flight-crystal">0</b></span></div></section>
      <svg class="flight-rope" aria-hidden="true"><path pathLength="100"/></svg>
      <div class="flight-gifts"></div>
      <div class="flight-crows" aria-hidden="true"></div>
      <div class="flight-person" aria-hidden="true"><span class="flight-avatar"></span><span class="flight-rider-body"></span></div>
      <div class="flight-balloon">${balloonSvg}</div>
      <div class="flight-house">${houseSvg}</div>
      <div class="flight-landing-ring" aria-hidden="true"></div><div class="flight-landing-label">LANDING SITE</div><div class="flight-sites" aria-label="Other available home sites"></div>
      <div class="flight-action-dock" aria-label="Branch actions">
        <button class="flight-plus" type="button" aria-label="Open branch actions" aria-expanded="false">+</button>
        <div class="flight-action-fan">
          <button class="flight-action flight-action-office" type="button"><span class="flight-action-icon" aria-hidden="true">⌂</span><span class="flight-action-label">BUILD OFFICE</span></button>
          <button class="flight-action flight-action-battle" type="button" aria-describedby="flight-battle-hint"><span class="flight-action-icon" aria-hidden="true">⚔</span><span class="flight-action-label">BATTLE</span></button>
          <button class="flight-action flight-action-logo" type="button"><span class="flight-action-icon" aria-hidden="true">✦</span><span class="flight-action-label">MY LOGO</span></button>
        </div>
        <p class="flight-action-hint" id="flight-battle-hint" aria-live="polite"></p>
      </div>
      <div class="flight-logo-note-backdrop"><section class="flight-logo-note" role="dialog" aria-modal="true" aria-labelledby="flight-logo-note-title"><button class="flight-logo-note-close" type="button" aria-label="Close">×</button><span class="flight-logo-note-mark" aria-hidden="true">✦</span><span class="flight-menu-eyebrow">A PLACE IN THE CANOPY</span><h3 id="flight-logo-note-title">Your logo can live here</h3><p>Personal logo placement is coming soon. Your branch, office and league are already part of one journey.</p><button class="flight-logo-note-ok" type="button">GOT IT</button></section></div>
      <div class="flight-sites-summary" aria-live="polite"></div>
      <div class="flight-zoom-hint"><span class="flight-magnifier" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.4"/><path d="m15.5 15.5 5 5M8 10.8h5.6M10.8 8v5.6"/></svg></span><span><b>Zoom a logo to reveal products</b><small>Wheel or pinch to zoom · drag to explore</small></span></div>
      <div class="flight-steer-pad" role="group" aria-label="Balloon steering"><button class="flight-steer flight-up" type="button" aria-label="Move up">↑</button><button class="flight-steer flight-left" type="button" aria-label="Move left">←</button><span aria-hidden="true"></span><button class="flight-steer flight-right" type="button" aria-label="Move right">→</button><button class="flight-steer flight-down" type="button" aria-label="Move down">↓</button></div>
      <div class="flight-controls"><button class="flight-control flight-thrust" type="button" aria-label="Fly faster"><span>»</span> Fly faster</button><button class="flight-control flight-stop" type="button" aria-label="Stop and moor">Ⅱ</button><button class="flight-exit" type="button">Exit flight</button></div>
      <div class="flight-mooring-caption" aria-hidden="true"><span>BRANCH SECURED</span><small>Your balloon is safely moored</small></div>`;
    this.host.append(this.layer);
    this.balloon = this.layer.querySelector('.flight-balloon') as HTMLDivElement;
    this.hud = this.layer.querySelector('.flight-hud') as HTMLDivElement;
    this.giftsRoot = this.layer.querySelector('.flight-gifts') as HTMLDivElement;
    this.controls = this.layer.querySelector('.flight-controls') as HTMLDivElement;
    this.rope = this.layer.querySelector('.flight-rope path') as SVGPathElement;
    this.person = this.layer.querySelector('.flight-person') as HTMLDivElement;
    this.landingRing = this.layer.querySelector('.flight-landing-ring') as HTMLDivElement;
    this.landingLabel = this.layer.querySelector('.flight-landing-label') as HTMLDivElement;
    this.landingSitesRoot = this.layer.querySelector('.flight-sites') as HTMLDivElement;
    this.crowRoot = this.layer.querySelector('.flight-crows') as HTMLDivElement;
    this.resourcePurse = this.layer.querySelector('.flight-resource-purse') as HTMLDivElement;
    this.hitEffect = document.createElement('div');
    this.hitEffect.className = 'flight-hit-vignette';
    this.hitEffect.setAttribute('role', 'status');
    this.hitEffect.setAttribute('aria-live', 'polite');
    this.hitEffect.innerHTML = '<div class="flight-hit-cloud" aria-hidden="true"></div><div class="flight-hit-message"><b>BALLOON PUNCTURED</b><small class="flight-hit-loss"></small></div>';
    this.layer.append(this.hitEffect);
    this.resources = this.readSavedResources();
    this.actionDock = this.layer.querySelector('.flight-action-dock') as HTMLDivElement;
    this.plus = this.layer.querySelector('.flight-plus') as HTMLButtonElement;
    this.zoomHint = this.layer.querySelector('.flight-zoom-hint') as HTMLDivElement;
    this.mooringCaption = this.layer.querySelector('.flight-mooring-caption') as HTMLDivElement;
    this.logoNote = this.layer.querySelector('.flight-logo-note-backdrop') as HTMLDivElement;
    this.assignTravelerAvatar();
    this.updateFlightBounds();
    this.layer.classList.add('flight-flying');
    this.bindControls();
    this.lockFlightPointer();
    window.addEventListener('keydown', this.keyDown);
    window.addEventListener('keyup', this.keyUp);
    window.addEventListener('resize', this.resize);
    this.positionFlightElements();
    this.updateHud();
    void this.restoreRemoteResources();
    const savedHome=this.getSavedHome();
    if(savedHome){
      this.anchor=savedHome;this.stage='parked';this.scene.setFlightCamera(savedHome.x,savedHome.y,.68);this.layer.classList.remove('flight-flying');this.layer.classList.add('flight-parked');
      this.rope.closest('svg')?.classList.add('visible');this.landingRing.classList.add('visible');this.landingLabel.classList.add('visible');
      this.siteAnchors=this.scene.getNearbyFlightBranchAnchors(8).filter(point=>Math.hypot(point.x-savedHome.x,point.y-savedHome.y)>120).slice(0,4);this.renderLandingSites();
      const branch=this.scene.flightWorldToScreen(savedHome.x,savedHome.y);this.person.style.transform=`translate3d(${branch.x-12}px,${branch.y-34}px,0)`;this.person.classList.add('stepping');
      const screen=this.anchorScreen();this.setBalloon(screen.x,screen.y);this.showParkedUi();this.buildHouse();this.actionDock.classList.add('visible');this.updateActionState();
      this.parkedTimer=window.setInterval(()=>this.positionFlightElements(),100);
      return;
    }
    this.frame = requestAnimationFrame(this.tick);
  }

  private lockFlightPointer(): void {
    const block = (event: Event) => {
      if (this.stage !== 'flying' && this.stage !== 'mooring') return;
      if (event.type !== 'wheel' && event.target instanceof Element &&
          event.target.closest('button,a,input,select,textarea,[role="dialog"]')) return;
      if (event.cancelable) event.preventDefault();
      event.stopImmediatePropagation();
    };
    const options = { capture: true, passive: false, signal: this.flightInput.signal };
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchmove',
      'touchend', 'touchcancel', 'mousedown', 'mousemove', 'mouseup', 'wheel', 'gesturestart', 'gesturechange']) {
      this.host.addEventListener(type, block, options);
    }
    window.addEventListener('blur', () => {
      this.leftHeld = this.rightHeld = this.upHeld = this.downHeld = this.thrustHeld = false;
    }, { signal: this.flightInput.signal });
  }

  private bindControls(): void {
    const bindHold = (selector: string, set: (value: boolean) => void) => {
      const button = this.layer.querySelector(selector) as HTMLButtonElement;
      button.addEventListener('pointerdown', event => { event.preventDefault(); set(true); button.setPointerCapture(event.pointerId); });
      const release = (event: PointerEvent) => { event.preventDefault(); set(false); };
      button.addEventListener('pointerup', release);
      button.addEventListener('pointercancel', release);
      button.addEventListener('lostpointercapture', release);
    };
    bindHold('.flight-left', value => { this.leftHeld = value; });
    bindHold('.flight-right', value => { this.rightHeld = value; });
    bindHold('.flight-up', value => { this.upHeld = value; });
    bindHold('.flight-down', value => { this.downHeld = value; });
    bindHold('.flight-thrust', value => { this.thrustHeld = value; });
    this.balloon.setAttribute('role', 'button');
    this.balloon.setAttribute('aria-label', 'Toggle branch menu');
    this.balloon.addEventListener('click', () => this.toggleBranchMenu());
    this.layer.querySelector('.flight-stop')!.addEventListener('click', () => this.stopAndMoor());
    this.layer.querySelector('.flight-exit')!.addEventListener('click', () => this.onExit());
    this.plus.addEventListener('click', () => {
      if (window.matchMedia('(pointer: coarse)').matches) this.toggleBranchMenu();
      else this.openBranchMenu();
    });
    this.actionDock.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse') {
        window.clearTimeout(this.branchMenuCloseTimer);
        this.openBranchMenu();
      }
    });
    this.actionDock.addEventListener('pointerleave', event => {
      if (event.pointerType === 'mouse') {
        // The radial actions extend beyond the small plus button. Give the
        // pointer time to reach one before collapsing the fan.
        window.clearTimeout(this.branchMenuCloseTimer);
        this.branchMenuCloseTimer = window.setTimeout(() => this.closeBranchMenu(), 900);
      }
    });
    this.actionDock.addEventListener('focusin', event => {
      if (event.target !== this.plus) this.openBranchMenu();
    });
    this.actionDock.addEventListener('focusout', event => {
      if (!this.actionDock.contains(event.relatedTarget as Node | null)) this.closeBranchMenu();
    });
    this.layer.querySelector('.flight-action-office')!.addEventListener('click', () => {
      if (!this.getSavedHome()) void this.chooseFirstOffice();
      else window.location.assign(this.officeMapUrl());
    });
    this.layer.querySelector('.flight-action-battle')!.addEventListener('click', () => {
      if (!this.getRaidReadiness().ready) return;
      window.location.assign(this.officeMapUrl('?raid=choose'));
    });
    this.layer.querySelector('.flight-action-logo')!.addEventListener('click', () => this.openLogoNote());
    this.layer.querySelector('.flight-logo-note-close')!.addEventListener('click', () => this.closeLogoNote());
    this.layer.querySelector('.flight-logo-note-ok')!.addEventListener('click', () => this.closeLogoNote());
    this.logoNote.addEventListener('click', event => { if (event.target === this.logoNote) this.closeLogoNote(); });
  }

  private handleKey(event: KeyboardEvent, down: boolean): void {
    if (event.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) return;
    const key = event.key.toLowerCase();
    if (down && key === 'escape') {
      this.closeBranchMenu();
      this.closeLogoNote();
      if (this.stage === 'flying') this.stopAndMoor();
      return;
    }
    if (['arrowleft', 'a', 'arrowright', 'd', 'arrowup', 'w', 'arrowdown', 's', ' '].includes(key)) event.preventDefault();
    if (this.stage !== 'flying') return;
    if (key === 'arrowleft' || key === 'a') this.leftHeld = down;
    if (key === 'arrowright' || key === 'd') this.rightHeld = down;
    if (key === 'arrowup' || key === 'w') this.upHeld = down;
    if (key === 'arrowdown' || key === 's') this.downHeld = down;
    if (key === ' ') this.thrustHeld = down;
  }

  private tick = (now: number): void => {
    if (this.destroyed) return;
    const dt = Math.min(48, this.previousFrame ? now - this.previousFrame : 16) / 1000;
    this.previousFrame = now;
    this.elapsed += dt;
    if (this.stage === 'flying') this.updateFlight(dt);
    else if (this.stage === 'mooring') this.updateMooring(now);
    this.frame = this.stage === 'parked' ? 0 : requestAnimationFrame(this.tick);
  };

  private updateFlight(dt: number): void {
    const viewport = this.scene.getFlightViewportSize();
    const maxLateral = this.flightLateralLimit;
    this.lateral += ((Number(this.rightHeld) - Number(this.leftHeld)) * 220 + Math.sin(this.elapsed * 1.15) * 17) * dt;
    this.lateral = Math.max(-maxLateral, Math.min(maxLateral, this.lateral));
    const balloonHeight = Math.min(172, viewport.height * .32);
    const minY = Math.max(20, viewport.height * .38);
    const maxY = Math.max(minY, Math.min(viewport.height * .78, viewport.height - balloonHeight * .48 - 66));
    const balloonBaseY = viewport.height * .58;
    this.verticalOffset += (Number(this.downHeld) - Number(this.upHeld)) * 205 * dt;
    this.verticalOffset = Math.max(minY - balloonBaseY, Math.min(maxY - balloonBaseY, this.verticalOffset));
    this.progress += dt * (this.thrustHeld ? .027 : .009);
    if (this.progress >= 1) {
      this.progress %= 1;
      for (const gift of this.gifts) gift.node.remove();
      this.gifts.length = 0;
      this.nextGiftAt = this.elapsed + 1.8;
    }
    const point = this.scene.getFlightPathPosition(this.progress);
    if (point) {
      this.scene.setFlightCamera(point.x, point.y, .58);
      const x = viewport.width / 2 + this.lateral;
      const y = balloonBaseY + this.verticalOffset;
      this.setBalloon(x, y, Math.sin(this.elapsed * 1.7) * 2.5);
      this.layer.style.setProperty('--ground-opacity', String(Math.max(0, 1 - this.progress * 2.8)));
    }
    this.updateHud();
    if (this.elapsed >= this.nextGiftAt) this.spawnGift();
    if (CROWS_ENABLED && this.elapsed >= this.nextCrowAt) this.spawnCrow();
    const balloonX = viewport.width / 2 + this.lateral;
    const balloonY = balloonBaseY + this.verticalOffset;
    this.updateGifts(dt, viewport.width, viewport.height, balloonX, balloonY);
    if (CROWS_ENABLED) this.updateCrows(dt, viewport.width, balloonX, balloonY);
  }

  private updateHud(): void {
    const percent = Math.min(100, Math.round(this.progress * 100));
    const progress = this.layer.querySelector<HTMLProgressElement>('.flight-progress')!;
    if (progress.value !== percent) progress.value = percent;
    const label = this.layer.querySelector('.flight-percent')!;
    const text = `${percent}% of the climb`;
    if (label.textContent !== text) label.textContent = text;
    this.setResourceCount('leaf', this.resources.leaf);
    this.setResourceCount('coin', this.resources.coin);
    this.setResourceCount('crystal', this.resources.crystal);
  }

  private setResourceCount(kind: GiftKind, count: number): void {
    const value = this.layer.querySelector(`.flight-${kind}`)!;
    const next = String(count);
    if (value.textContent !== next) value.textContent = next;
  }

  private readSavedResources(): Record<GiftKind, number> {
    try {
      const saved = JSON.parse(localStorage.getItem(FLIGHT_RESOURCES_KEY) || '{}') as Partial<Record<GiftKind, number>>;
      const count = (value: unknown) => Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : 0;
      return { leaf: count(saved.leaf), coin: count(saved.coin), crystal: count(saved.crystal) };
    } catch { return { leaf: 0, coin: 0, crystal: 0 }; }
  }

  private async restoreRemoteResources(): Promise<void> {
    const state = await loadPreviewGameState();
    const saved = state?.flightResources as Partial<Record<GiftKind, number>> | undefined;
    if (!saved || this.destroyed) return;
    const count = (value: unknown) => Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : 0;
    this.resources = { leaf: count(saved.leaf), coin: count(saved.coin), crystal: count(saved.crystal) };
    try { localStorage.setItem(FLIGHT_RESOURCES_KEY, JSON.stringify(this.resources)); } catch { /* Keep the run playable if storage is unavailable. */ }
    this.updateHud();
  }

  private saveResources(): void {
    try { localStorage.setItem(FLIGHT_RESOURCES_KEY, JSON.stringify(this.resources)); } catch { /* Keep the current run playable when storage is unavailable. */ }
    savePreviewGameState({ flightResources: { ...this.resources } });
  }

  private pulseResource(kind: GiftKind, delta: number): void {
    const item = this.resourcePurse.querySelector(`[data-resource="${kind}"]`) as HTMLSpanElement;
    item.classList.remove('gained', 'lost');
    void item.offsetWidth;
    item.classList.add(delta > 0 ? 'gained' : 'lost');
    window.setTimeout(() => item.classList.remove('gained', 'lost'), 760);
  }

  private spawnGift(): void {
    if (this.stage !== 'flying' || this.gifts.length >= 4) { this.nextGiftAt = this.elapsed + .9; return; }
    const viewport = this.scene.getFlightViewportSize();
    const kinds: GiftKind[] = ['leaf', 'coin', 'crystal'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const node = document.createElement('div');
    node.className = `flight-gift flight-gift-${kind}`;
    node.innerHTML = `${parachuteSvg}<span>${kind === 'leaf' ? '🍃' : kind === 'coin' ? '●' : '✦'}</span>`;
    this.giftsRoot.append(node);
    const gift = { kind, x: 35 + Math.random() * Math.max(20, viewport.width - 70), y: -35, speed: 55 + Math.random() * 40, node };
    this.gifts.push(gift);
    this.nextGiftAt = this.elapsed + 3.2 + Math.random() * 2.1;
    this.positionGift(gift);
  }

  private updateGifts(dt: number, width: number, height: number, balloonX: number, balloonY: number): void {
    for (let index = this.gifts.length - 1; index >= 0; index--) {
      const gift = this.gifts[index];
      gift.y += gift.speed * dt;
      this.positionGift(gift);
      if (Math.hypot(gift.x - balloonX, gift.y - balloonY) < 48) {
        this.resources[gift.kind]++;
        this.saveResources();
        this.pulseResource(gift.kind, 1);
        this.showPickupEffect(gift);
        gift.node.classList.add('flight-gift-collected');
        gift.node.innerHTML = '<span>+1</span>';
        window.setTimeout(() => gift.node.remove(), 560);
        this.gifts.splice(index, 1);
        this.updateHud();
      } else if (gift.y > height + 45 || gift.x < -25 || gift.x > width + 25) {
        gift.node.remove();
        this.gifts.splice(index, 1);
      }
    }
  }

  private showPickupEffect(gift: Gift): void {
    const pop = document.createElement('div');
    pop.className = `flight-pickup-pop flight-pickup-${gift.kind}`;
    pop.textContent = `+1 ${gift.kind.toUpperCase()}`;
    pop.style.left = `${gift.x}px`;
    pop.style.top = `${gift.y}px`;
    this.layer.append(pop);
    window.setTimeout(() => pop.remove(), 720);
  }

  private spawnCrow(): void {
    const viewport = this.scene.getFlightViewportSize();
    if (this.stage !== 'flying' || this.crows.length >= 2) { this.nextCrowAt = this.elapsed + 2; return; }
    const direction = Math.random() < .5 ? 1 : -1;
    const variant = Math.floor(Math.random() * crowAccessories.length);
    const node = document.createElement('div');
    node.className = 'flight-crow';
    node.innerHTML = crowSvg(variant);
    this.crowRoot.append(node);
    const crow = {
      x: direction > 0 ? -42 : viewport.width + 42,
      y: viewport.height * .58 + this.verticalOffset + (Math.random() - .5) * 96,
      speed: direction * (74 + Math.random() * 34),
      node,
    };
    this.crows.push(crow);
    this.positionCrow(crow);
    this.nextCrowAt = this.elapsed + 8 + Math.random() * 4;
  }

  private updateCrows(dt: number, width: number, balloonX: number, balloonY: number): void {
    for (let index = this.crows.length - 1; index >= 0; index--) {
      const crow = this.crows[index];
      crow.x += crow.speed * dt;
      this.positionCrow(crow);
      if (Math.hypot(crow.x - balloonX, crow.y - balloonY) < 42) {
        crow.node.remove();
        this.crows.splice(index, 1);
        this.onCrowHit();
      } else if (crow.x < -70 || crow.x > width + 70) {
        crow.node.remove();
        this.crows.splice(index, 1);
      }
    }
  }

  private positionCrow(crow: Crow): void {
    crow.node.style.transform = `translate3d(${crow.x - 34}px,${crow.y - 24}px,0) scaleX(${Math.sign(crow.speed)})`;
  }

  private onCrowHit(): void {
    const available = (['leaf', 'coin', 'crystal'] as GiftKind[]).filter(kind => this.resources[kind] > 0);
    const lost = available.length ? available[Math.floor(Math.random() * available.length)] : undefined;
    const lossText = this.layer.querySelector('.flight-hit-loss') as HTMLElement;
    if (lost) {
      this.resources[lost]--;
      this.saveResources();
      this.pulseResource(lost, -1);
      lossText.textContent = `−1 ${lost.toUpperCase()} SUPPLY`;
      this.updateHud();
    } else {
      lossText.textContent = 'YOUR SUPPLY BAG WAS EMPTY';
    }
    this.balloon.classList.remove('flight-balloon-hit');
    void this.balloon.offsetWidth;
    this.balloon.classList.add('flight-balloon-hit');
    this.hitEffect.classList.remove('visible');
    void this.hitEffect.offsetWidth;
    this.hitEffect.classList.add('visible');
    window.clearTimeout(this.hitEffectTimer);
    this.hitEffectTimer = window.setTimeout(() => {
      this.hitEffect.classList.remove('visible');
      this.balloon.classList.remove('flight-balloon-hit');
    }, 1650);
  }

  private positionGift(gift: Gift): void { gift.node.style.transform = `translate3d(${gift.x - 28}px,${gift.y - 35}px,0)`; }

  private stopAndMoor(): void {
    if (this.stage !== 'flying') return;
    this.stage = 'mooring';
    this.layer.classList.remove('flight-flying');
    this.leftHeld = this.rightHeld = this.upHeld = this.downHeld = this.thrustHeld = false;
    for (const gift of this.gifts) gift.node.remove();
    this.gifts.length = 0;
    for (const crow of this.crows) crow.node.remove();
    this.crows.length = 0;
    const branch = this.scene.getVisibleFlightBranchAnchor();
    const pathPoint = this.scene.getFlightPathPosition(this.progress);
    const point = branch || (pathPoint ? { ...pathPoint, side: 1 } : undefined);
    if (!point) { this.stage = 'parked'; this.showParkedUi(); this.actionDock.classList.add('visible'); this.updateActionState(); return; }
    this.anchor = point;
    const target = this.anchorScreen();
    const startX = this.scene.getFlightViewportSize().width / 2 + this.lateral;
    const startY = this.scene.getFlightViewportSize().height * .58 + this.verticalOffset;
    this.mooringStartedAt = performance.now();
    this.mooringFrom = { x: startX, y: startY };
    this.mooringTarget = target;
    this.mooringFrame = 0;
    this.layer.querySelector('.flight-state')!.textContent = 'Mooring at a branch…';
    this.layer.classList.add('flight-mooring');
    this.actionDock.classList.remove('visible', 'open');
    this.plus.setAttribute('aria-expanded', 'false');
    this.mooringCaption.classList.remove('visible');
    const branchPosition = this.scene.flightWorldToScreen(point.x, point.y);
    this.person.style.transform = `translate3d(${startX - 12}px,${startY + 26}px,0)`;
    this.person.classList.add('descending');
    this.rope.setAttribute('d', `M ${startX + 4} ${startY + 38} C ${startX + 15} ${startY + 75}, ${branchPosition.x - 28} ${branchPosition.y - 10}, ${branchPosition.x} ${branchPosition.y} C ${branchPosition.x - 19} ${branchPosition.y - 10}, ${branchPosition.x - 13} ${branchPosition.y + 8}, ${branchPosition.x} ${branchPosition.y + 4} C ${branchPosition.x + 17} ${branchPosition.y}, ${branchPosition.x + 12} ${branchPosition.y - 13}, ${branchPosition.x + 3} ${branchPosition.y - 9}`);
    this.rope.style.strokeDasharray = '100';
    this.rope.style.strokeDashoffset = '100';
    this.rope.closest('svg')?.classList.add('visible', 'drawing');
    this.updateHud();
  }

  private updateMooring(now: number): void {
    const elapsed = Math.max(0, now - this.mooringStartedAt);
    this.mooringFrame = Math.min(MOORING_FRAMES, Math.floor(elapsed / MOORING_DURATION_MS * MOORING_FRAMES));
    this.layer.dataset.mooringFrame = String(this.mooringFrame);
    const frame = this.mooringFrame;
    const approach = Math.min(1, frame / 34);
    const eased = approach < 1 ? 1 - Math.pow(1 - approach, 3) : 1;
    const settle = frame < 34 ? (1 - eased) * 7 : Math.sin((frame - 34) * .68) * Math.max(0, (1 - (frame - 34) / 32) * 2.2);
    this.setBalloon(this.mooringFrom.x + (this.mooringTarget.x - this.mooringFrom.x) * eased, this.mooringFrom.y + (this.mooringTarget.y - this.mooringFrom.y) * eased, settle);
    const step = Math.max(0, Math.min(1, (frame - 17) / 34));
    const stepEase = step * step * (3 - 2 * step);
    const branch = this.anchor ? this.scene.flightWorldToScreen(this.anchor.x, this.anchor.y) : this.mooringTarget;
    this.person.style.transform = `translate3d(${this.mooringFrom.x - 12 + (branch.x - this.mooringFrom.x) * stepEase}px,${this.mooringFrom.y + 26 + (branch.y - 34 - (this.mooringFrom.y + 26)) * stepEase}px,0)`;
    this.person.style.opacity = String(Math.min(1, frame / 18));
    const ropeProgress = Math.max(0, Math.min(1, (frame - 16) / 38));
    this.rope.style.strokeDashoffset = String(100 - ropeProgress * 100);
    if (frame >= 48) {
      this.landingRing.classList.add('visible');
      this.landingLabel.classList.add('visible');
      this.mooringCaption.classList.add('visible');
    }
    if (frame < MOORING_FRAMES) return;
    this.stage = 'parked';
    this.layer.classList.remove('flight-mooring');
    this.layer.classList.add('flight-parked');
    this.rope.closest('svg')?.classList.remove('drawing');
    this.rope.style.strokeDashoffset = '0';
    this.person.style.opacity = '1';
    this.person.style.transform = `translate3d(${branch.x - 12}px,${branch.y - 34}px,0)`;
    this.person.classList.remove('descending');
    this.landingRing.classList.add('visible');
    this.landingLabel.classList.add('visible');
    this.siteAnchors=this.scene.getNearbyFlightBranchAnchors(8).filter(point=>Math.hypot(point.x-this.anchor!.x,point.y-this.anchor!.y)>120).slice(0,4);
    this.renderLandingSites();
    void this.person.offsetWidth;
    this.person.classList.add('stepping');
    this.showParkedUi();
    window.setTimeout(() => { if (!this.destroyed && this.stage === 'parked') this.actionDock.classList.add('visible'); }, 260);
    this.parkedTimer = window.setInterval(() => this.positionFlightElements(), 100);
  }

  private showParkedUi(): void {
    this.layer.querySelector('.flight-state')!.textContent = 'Tethered safely to a branch';
    this.layer.classList.add('flight-parked');
    this.controls.classList.add('parked');
    this.zoomHint.classList.add('visible');
    this.positionFlightElements();
  }

  private anchorScreen(): { x: number; y: number } {
    if (!this.anchor) return { x: this.scene.getFlightViewportSize().width / 2, y: this.scene.getFlightViewportSize().height * .68 };
    const branch = this.scene.flightWorldToScreen(this.anchor.x, this.anchor.y);
    const viewport = this.scene.getFlightViewportSize();
    this.houseSide = this.anchor.side;
    if ((this.houseSide > 0 ? viewport.width - branch.x : branch.x) < 120) this.houseSide *= -1;
    return { x: Math.max(46, Math.min(viewport.width - 46, branch.x - this.houseSide * 96)), y: Math.max(62, Math.min(viewport.height - 85, branch.y - 108)) };
  }

  private positionFlightElements(): void {
    if (this.destroyed || !this.anchor || this.stage === 'flying') return;
    const branch = this.scene.flightWorldToScreen(this.anchor.x, this.anchor.y);
    const screen = this.anchorScreen();
    const signature = `${branch.x.toFixed(1)}:${branch.y.toFixed(1)}:${screen.x.toFixed(1)}:${screen.y.toFixed(1)}:${this.scene.getZoom().toFixed(3)}`;
    if (signature === this.lastAnchorScreen) return;
    this.lastAnchorScreen = signature;
    this.balloon.style.transform = `translate3d(${screen.x}px,${screen.y}px,0) translate(-50%,-50%)`;
    if (this.mooringFrame === 0) this.rope.setAttribute('d', `M ${screen.x + 8} ${screen.y + 34} Q ${screen.x - this.anchor.side * 15} ${screen.y + 62}, ${branch.x} ${branch.y}`);
    this.person.style.transform = `translate3d(${branch.x - 12}px,${branch.y - 34}px,0)`;
    this.landingRing.style.transform=`translate3d(${branch.x-22}px,${branch.y-22}px,0)`;
    this.landingLabel.style.transform=`translate3d(${branch.x+25}px,${branch.y-18}px,0)`;
    this.actionDock.style.transform = `translate3d(${branch.x - 19}px,${branch.y - 76}px,0)`;
    this.actionDock.dataset.fan = branch.x < this.scene.getFlightViewportSize().width * .5 ? 'right' : 'left';
    if (this.house) this.house.style.transform = `translate3d(${Math.max(4,Math.min(this.scene.getFlightViewportSize().width-92,branch.x + this.houseSide * 74 - 44))}px,${branch.y - 83}px,0)`;
    this.positionLandingSites();
  }

  private renderLandingSites(): void {
    this.landingSitesRoot.replaceChildren();this.landingSites=[];
    for(const [index] of this.siteAnchors.entries()){
      const marker=document.createElement('div');marker.className='flight-site-marker';marker.innerHTML=`<span aria-hidden="true">⌂</span><small>OPEN SITE ${index+1}</small>`;
      this.landingSitesRoot.append(marker);this.landingSites.push(marker);
    }
    this.layer.querySelector('.flight-sites-summary')!.textContent=this.siteAnchors.length
      ? `${this.siteAnchors.length} more branch sites nearby · explore the canopy to find another home`
      : 'More home sites are waiting higher in the canopy';
  }

  private positionLandingSites(): void {
    if(!this.siteAnchors.length||!this.landingSites.length)return;
    const viewport=this.scene.getFlightViewportSize();
    this.siteAnchors.forEach((point,index)=>{
      const screen=this.scene.flightWorldToScreen(point.x,point.y),marker=this.landingSites[index];
      marker.style.transform=`translate3d(${screen.x-21}px,${screen.y-18}px,0)`;
      marker.classList.toggle('on-screen',screen.x>=16&&screen.x<=viewport.width-16&&screen.y>=20&&screen.y<=viewport.height-20);
    });
  }

  private setBalloon(x: number, y: number, rotate = 0): void {
    this.balloon.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%) rotate(${rotate}deg)`;
  }

  private updateFlightBounds(): void {
    const width=this.scene.getFlightViewportSize().width,edge=Math.min(46,width*.12);
    this.flightLateralLimit=Math.max(0,Math.min(width*.31,width/2-edge));
  }

  private toggleBranchMenu(): void {
    if (this.stage !== 'parked') return;
    if (this.actionDock.classList.contains('open')) this.closeBranchMenu();
    else this.openBranchMenu();
  }

  private openBranchMenu(): void {
    if (this.stage !== 'parked') return;
    window.clearTimeout(this.branchMenuCloseTimer);
    this.updateActionState();
    this.actionDock.classList.add('open');
    this.plus.setAttribute('aria-expanded', 'true');
  }

  private closeBranchMenu(): void {
    window.clearTimeout(this.branchMenuCloseTimer);
    this.actionDock?.classList.remove('open');
    this.plus?.setAttribute('aria-expanded', 'false');
  }

  private openLogoNote(): void {
    this.closeBranchMenu();
    this.logoNote.classList.add('open');
    (this.layer.querySelector('.flight-logo-note-ok') as HTMLButtonElement).focus();
  }

  private closeLogoNote(): void {
    if (!this.logoNote?.classList.contains('open')) return;
    this.logoNote.classList.remove('open');
    this.plus?.focus();
  }

  private async chooseFirstOffice(): Promise<void> {
    if (!this.anchor || this.getSavedHome()) return;
    this.closeBranchMenu();
    const moduleUrl = new URL('estate-styles.js', this.officeMapUrl()).href;
    const { chooseFirstEstate } = await import(/* @vite-ignore */ moduleUrl) as {
      chooseFirstEstate(): Promise<number | null>;
    };
    const style = await chooseFirstEstate();
    if (style === null || this.destroyed || !this.anchor || this.getSavedHome()) return;
    this.buildHouse(style);
    window.location.assign(this.officeMapUrl('?newHome=1'));
  }

  private buildHouse(style?: number): void {
    if (!this.anchor || this.house) return;
    this.closeBranchMenu();
    this.house = document.createElement('div');
    this.house.className = 'flight-house visible';
    this.house.innerHTML = houseSvg;
    this.layer.append(this.house);
    if (style !== undefined) {
      localStorage.setItem(TREEHOUSE_KEY, JSON.stringify({ ...this.anchor, style }));
      localStorage.setItem('logotree.playerEstateStyle.v1', String(style));
    }
    this.positionFlightElements();
    this.layer.querySelector('.flight-state')!.textContent = 'Your treehouse is ready';
    this.updateActionState();
  }

  private assignTravelerAvatar(): void {
    let index=0;
    try{
      const stored=Number.parseInt(localStorage.getItem(TRAVELER_AVATAR_KEY)||'',10);
      index=Number.isInteger(stored)&&stored>=0&&stored<30?stored:Math.floor(Math.random()*30);
      localStorage.setItem(TRAVELER_AVATAR_KEY,String(index));
    }catch{index=Math.floor(Math.random()*30);}
    const avatar=this.layer.querySelector('.flight-avatar') as HTMLSpanElement;
    avatar.style.backgroundImage=`url("${TREE_AVATAR_SHEET}")`;
    avatar.style.backgroundSize='600% 500%';
    avatar.style.backgroundPosition=`${(index%6)*20}% ${Math.floor(index/6)*25}%`;
  }

  private officeMapUrl(search=''): string { return new URL(`${OFFICE_PREVIEW_ROOT}index.html${search}`,document.baseURI).href; }
  private getRaidReadiness(): {ready:boolean;message:string} {
    let ownHome=false,hasOffice=false,raiders=0;
    try{
      ownHome=Boolean(this.getSavedHome())||localStorage.getItem(TREEHOUSE_KEY)==='1';
      const state=JSON.parse(localStorage.getItem(RAID_STATE_KEY)||'null') as {hasOffice?:boolean;advocates?:number;analysts?:number}|null;
      hasOffice=Boolean(state?.hasOffice);raiders=Math.max(0,Number(state?.advocates)||0)+Math.max(0,Number(state?.analysts)||0);
    }catch{}
    if(!ownHome)return{ready:false,message:'Build your office on a branch first.'};
    if(!hasOffice)return{ready:false,message:'Your office is not ready yet. Open the Office Map to establish it and train a raid team.'};
    if(!raiders)return{ready:false,message:'Recruit an Advocate or Case Analyst on the Office Map to unlock battles.'};
    return{ready:true,message:`${raiders} raiders ready · choose a rival and one of their homes.`};
  }

  private updateActionState(): void {
    const ownsHome=Boolean(this.getSavedHome());
    const office=this.layer.querySelector('.flight-action-office') as HTMLButtonElement;
    office.querySelector('.flight-action-label')!.textContent=ownsHome?'GO TO OFFICE':'BUILD OFFICE';
    office.setAttribute('aria-label',ownsHome?'Go to your office map':'Build your office on this branch');
    const raid=this.layer.querySelector('.flight-action-battle') as HTMLButtonElement;
    const readiness=this.getRaidReadiness();raid.disabled=!readiness.ready;
    raid.title=readiness.message;
    this.layer.querySelector('.flight-action-hint')!.textContent=readiness.message;
  }

  private getSavedHome(): Point | undefined {
    try{
      const stored=localStorage.getItem(TREEHOUSE_KEY);if(!stored||stored==='1')return;
      const point=JSON.parse(stored) as Point;
      return Number.isFinite(point?.x)&&Number.isFinite(point?.y)?point:undefined;
    }catch{return;}
  }

  destroy(): void {
    this.flightInput.abort();
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    window.clearInterval(this.parkedTimer);
    window.clearTimeout(this.branchMenuCloseTimer);
    window.clearTimeout(this.hitEffectTimer);
    window.removeEventListener('keydown', this.keyDown);
    window.removeEventListener('keyup', this.keyUp);
    window.removeEventListener('resize', this.resize);
    for (const gift of this.gifts) gift.node.remove();
    this.gifts.length = 0;
    for (const crow of this.crows) crow.node.remove();
    this.crows.length = 0;
    this.layer?.remove();
    this.landingSites.length=0;this.siteAnchors.length=0;
  }
}
