import Phaser from 'phaser';

const LOGOS_PER_TIER = 3;
const TIER_PITCH = 520;
const FIXED_STRESS_TREE_LOGO_COUNT = 130;
const FIXED_STRESS_TREE_WIDTH = 1850;
const FIXED_STRESS_TREE_HEIGHT = 23370;
const TREE_RASTER_TILE_SIZE = 1024;
const MAX_BUFFERED_LOGOS = 24;
const DETAIL_CHUNK_CELLS = 4;
const PRODUCT_TILE_TEXTURE_PIXELS = 80;
const DETAIL_CACHE_MAX_BYTES = 32 * 1024 * 1024;
const DETAIL_CACHE_IDLE_MS = 1200;
const BIRD_FACES_RIGHT = [false,true,true,false,false,true,false,false,true];

function escapeXml(value:string):string{
  return value.replace(/[&<>"']/g,character=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;' }[character]||character));
}

export type TreeDiagnosticMode = 'full' | 'empty' | 'tree' | 'logos' | 'products';
export type ThirdLayerMode = 'webp' | 'products';
export type TreeRenderMode = 'tiles' | 'svg' | 'lines';

export interface TreeProduct {
  key: string;
  id: number;
  title: string;
  merchantId: string;
  category: string;
  url: string;
  price: string;
  currency: string;
  imageUrl: string;
  sourceImageUrl?: string;
  bitmap?: ImageBitmap;
}

export interface TreeLogo {
  id: string;
  name: string;
  mosaicImage: HTMLCanvasElement | HTMLImageElement;
  intermediateImage?: HTMLCanvasElement | HTMLImageElement;
  detailImage?: HTMLCanvasElement | HTMLImageElement;
  cellSize: number;
  productsByCell: Map<number, TreeProduct>;
  originalCanvas: HTMLCanvasElement;
  originalPreview?: string;
  width: number;
  height: number;
  stress?: boolean;
  placeholder?: boolean;
  shapeCells?: Uint8Array;
  tileGapRatio?: number;
  tileRotationSeed?: number;
  randomTileRotation?: boolean;
  tileTintColors?: Uint8Array;
  tileTintAlpha?: Uint8Array;
}

export interface TreeCallbacks {
  hover: (logo: TreeLogo, worldX: number, worldY: number, zoom: number, pointer: Phaser.Input.Pointer, area: 'ring' | 'tile') => void;
  leave: () => void;
  activate: (logo: TreeLogo, worldX: number, worldY: number, zoom: number, area: 'ring' | 'tile') => void;
  requestVisible: (logoIds: string[]) => void;
  requestMosaicAssets: (logoIds: string[], layerBand: number, productDetail: boolean) => void;
  requestMosaicMapping: (logoId: string) => void;
  requestLogo: (logoId: string) => void;
  retainVisible: (logoIds: string[]) => void;
  requestProducts: (products: TreeProduct[]) => void;
}

interface StoredTreeRasterTile {
  key: string;
  layout: string;
  worldWidth: number;
  worldHeight: number;
  x: number;
  y: number;
  density: number;
  blob: Blob;
  bytes: number;
}

interface StoredTreeSvg {
  layout: string;
  worldWidth: number;
  worldHeight: number;
  blob: Blob;
  bytes: number;
}

let fixedStressTreeSvgPromise: Promise<Blob> | undefined;

function loadFixedStressTreeSvg(): Promise<Blob> {
  if (!fixedStressTreeSvgPromise) {
    fixedStressTreeSvgPromise = fetch('/phaser2/tree-130.svg?v=tree130-svg-v3', { cache: 'force-cache' }).then(response => {
      if (!response.ok) throw new Error(`Could not load the 130-logo tree SVG (${response.status})`);
      return response.blob();
    }).catch(error => {
      fixedStressTreeSvgPromise = undefined;
      throw error;
    });
  }
  return fixedStressTreeSvgPromise;
}

function treeLayoutCacheKey(logos: TreeLogo[]): string {
  let hash = 2166136261,hash2=0x9e3779b9;
  const parts = logos.map(logo => {
    let minX = logo.width, minY = logo.height, maxX = -1, maxY = -1;
    const cells = logo.shapeCells;
    if (cells) {
      for (let index = 0; index < cells.length; index++) if (cells[index]) {
        const x = index % logo.width, y = Math.floor(index / logo.width);
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
      }
    } else {
      for (const index of logo.productsByCell.keys()) {
        const x = index % logo.width, y = Math.floor(index / logo.width);
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
      }
    }
    const bounds = maxX < 0 ? 'empty' : `${minX},${minY},${maxX},${maxY}`;
    return `${logo.id}:${logo.width}x${logo.height}:${bounds}`;
  });
  const source = `tree-v2|${parts.join('|')}`;
  for (let index = 0; index < source.length; index++) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
    hash2 ^= source.charCodeAt(index)+0x9e3779b9+(hash2<<6)+(hash2>>>2);
    hash2=Math.imul(hash2,0x85ebca6b);
  }
  return `${(hash >>> 0).toString(16).padStart(8, '0')}${(hash2 >>> 0).toString(16).padStart(8, '0')}`;
}

function openTreeRasterDatabase(): Promise<IDBDatabase | null> {
  if (!('indexedDB' in window)) return Promise.resolve(null);
  return new Promise(resolve => {
    const request = indexedDB.open('logotree-tree-tiles-v1', 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('tiles')) {
        const store = db.createObjectStore('tiles', { keyPath: 'key' });
        store.createIndex('layout', 'layout', { unique: false });
      }
      if (!db.objectStoreNames.contains('fullTrees')) db.createObjectStore('fullTrees', { keyPath: 'layout' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
}

function loadStoredTreeSvg(layout: string): Promise<StoredTreeSvg | null> {
  return openTreeRasterDatabase().then(db => {
    if (!db) return null;
    return new Promise<StoredTreeSvg | null>(resolve => {
      const request = db.transaction('fullTrees', 'readonly').objectStore('fullTrees').get(layout);
      request.onsuccess = () => resolve((request.result as StoredTreeSvg | undefined) || null);
      request.onerror = () => resolve(null);
      db.onversionchange = () => db.close();
    }).finally(() => db.close());
  });
}

function saveStoredTreeSvg(svg: StoredTreeSvg): void {
  void openTreeRasterDatabase().then(db => {
    if (!db) return;
    const transaction = db.transaction('fullTrees', 'readwrite');
    transaction.objectStore('fullTrees').put(svg);
    transaction.oncomplete = () => db.close();
    transaction.onerror = () => db.close();
  });
}

function loadStoredTreeRasterTiles(layout: string): Promise<StoredTreeRasterTile[]> {
  return openTreeRasterDatabase().then(db => {
    if (!db) return [];
    return new Promise<StoredTreeRasterTile[]>(resolve => {
      const request = db.transaction('tiles', 'readonly').objectStore('tiles').index('layout').getAll(layout);
      request.onsuccess = () => resolve(request.result as StoredTreeRasterTile[]);
      request.onerror = () => resolve([]);
      db.onversionchange = () => db.close();
    }).finally(() => db.close());
  });
}

function saveStoredTreeRasterTile(tile: StoredTreeRasterTile): void {
  void openTreeRasterDatabase().then(db => {
    if (!db) return;
    const transaction = db.transaction('tiles', 'readwrite');
    transaction.objectStore('tiles').put(tile);
    transaction.oncomplete = () => db.close();
    transaction.onerror = () => db.close();
  });
}

function pruneStoredTreeRasterTiles(layout:string,width:number,height:number):void{
  void openTreeRasterDatabase().then(db=>{
    if(!db)return;
    const transaction=db.transaction('tiles','readwrite'),request=transaction.objectStore('tiles').openCursor();
    request.onsuccess=()=>{
      const cursor=request.result;
      if(!cursor)return;
      const tile=cursor.value as StoredTreeRasterTile;
      if(tile.layout!==layout||tile.worldWidth!==width||tile.worldHeight!==height)cursor.delete();
      cursor.continue();
    };
    transaction.oncomplete=()=>db.close();
    transaction.onerror=()=>db.close();
  });
}

function drawDashedCornerMarks(graphics: Phaser.GameObjects.Graphics, x: number, y: number, width: number, height: number): void {
  const radius = Math.min(28, width * .14, height * .2);
  const arm = Math.min(42, width * .22, height * .3);
  const dash = 5, gap = 4.5;
  const corners: Array<Array<{x:number;y:number}>> = [];
  const addCorner = (start:{x:number;y:number}, center:{x:number;y:number}, from:number, to:number, end:{x:number;y:number}) => {
    const points=[start];
    const arcSteps=16;
    for(let i=1;i<=arcSteps;i++){
      const angle=from+(to-from)*i/arcSteps;
      points.push({x:center.x+Math.cos(angle)*radius,y:center.y+Math.sin(angle)*radius});
    }
    points.push(end);
    corners.push(points);
  };
  addCorner({x:x+arm,y},{x:x+radius,y:y+radius},-Math.PI/2,-Math.PI,{x,y:y+arm});
  addCorner({x:x+width-arm,y},{x:x+width-radius,y:y+radius},-Math.PI/2,0,{x:x+width,y:y+arm});
  addCorner({x:x+width,y:y+height-arm},{x:x+width-radius,y:y+height-radius},0,Math.PI/2,{x:x+width-arm,y:y+height});
  addCorner({x:x+arm,y:y+height},{x:x+radius,y:y+height-radius},Math.PI/2,Math.PI,{x,y:y+height-arm});
  graphics.lineStyle(2.4,0x789875,.84);
  for(const points of corners){
    let drawing=true,remaining=dash;
    for(let i=0;i<points.length-1;i++){
      const a=points[i],b=points[i+1],dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
      let consumed=0;
      while(consumed<length-.001){
        const part=Math.min(remaining,length-consumed);
        if(drawing&&part>.01){
          const from=consumed/length,to=(consumed+part)/length;
          graphics.lineBetween(a.x+dx*from,a.y+dy*from,a.x+dx*to,a.y+dy*to);
        }
        consumed+=part;remaining-=part;
        if(remaining<=.001){drawing=!drawing;remaining=drawing?dash:gap}
      }
    }
  }
}

export class TreeScene extends Phaser.Scene {
  private logos: TreeLogo[] = [];
  private callbacks: TreeCallbacks;
  private diagnosticMode: TreeDiagnosticMode;
  private thirdLayerMode: ThirdLayerMode;
  private treeRenderMode: TreeRenderMode;
  private treeLabelsEnabled = false;
  private productZoomStart?: number;
  private positions = new Map<string, { x: number; y: number; width: number; height: number; focusX?: number; focusY?: number; focusWidth?: number; focusHeight?: number }>();
  private positionsByY: Array<{id:string;y:number;top:number;bottom:number}> = [];
  private logoById = new Map<string, TreeLogo>();
  private logoIndexById = new Map<string, number>();
  private panning: { x: number; y: number; scrollX: number; scrollY: number } | null = null;
  private viewportDrawPending = false;
  private lastPanEndedAt = 0;
  private panSettleTimer = 0;
  private activeTouches = new Map<number, Phaser.Input.Pointer>();
  private pinchDistance = 0;
  private dragMoved = false;
  private fitZoom = 0.7;
  private worldHeight = 1400;
  private worldWidth = 1200;
  private focusedLogoId: string | null = null;
  private pendingFocusId: string | null = null;
  private focusGeneration = 0;
  private lastVisibleLogoSignature = '';
  private layoutSignature = '';
  private layoutRevision = 0;
  private treeRasterCache = new Map<string, { textureKey: string; bytes: number; usedAt: number; x: number; y: number; density: number }>();
  private treeRasterClock = 0;
  private treeRasterBlobs = new Map<string, StoredTreeRasterTile>();
  private activeTreeRasterTextureKeys = new Set<string>();
  private pendingTreeRasterRestores = new Set<string>();
  private pendingTreeRasterWrites = new Set<string>();
  private treeRasterStorageReady = false;
  private treeRasterLayoutKey = '';
  private treeRasterHydrationToken = 0;
  private treeRasterPrebuildToken = 0;
  private treeRasterPrebuildTimer = 0;
  private treeSvgWorker?: Worker;
  private treeSvgImage?: HTMLImageElement;
  private treeLabelSvg?: SVGSVGElement;
  private treeLabelSvgSignature = '';
  private treeSvgObjectUrl = '';
  private treeSvgStored?: StoredTreeSvg | null;
  private treeSvgCacheReady = false;
  private treeSvgLayoutKey = '';
  private treeSvgRequestSignature = '';
  private treeSvgDisplayedSignature = '';
  private treeSvgToken = 0;
  private treeSvgDisplayWidth = 0;
  private treeSvgDisplayHeight = 0;
  private treeSvgWorldX = 0;
  private treeSvgWorldY = 0;
  private treeSvgBytes = 0;
  private treeSvgBuildMs = 0;
  private treeRasterPersistentBytes = 0;
  private treeRasterRestoreCount = 0;
  private treeRasterCacheHitCount = 0;
  private renderedTreeRasterDensity = 1;
  private renderWindowTop = 0;
  private renderWindowBottom = 0;
  private renderWindowLeft = 0;
  private renderWindowRight = 0;
  private renderedDetailBand = -1;
  private renderedMosaicBand = -1;
  private lastTreeRootY: number | null = null;
  private lastTreeRootX: number | null = null;
  private manuallyClearedFocusId: string | null = null;
  private cullingElapsed = 0;
  private demandSignature = '';
  private bufferedSignature = '';
  private logoTextureSources = new Map<string, HTMLCanvasElement | HTMLImageElement>();
  private mosaicFilterMode = Phaser.Textures.FilterMode.NEAREST;
  private detailTextureCache = new Map<string, { textureKey: string; bytes: number; usedAt: number }>();
  private detailLogoTokens = new WeakMap<TreeLogo, number>();
  private nextDetailLogoToken = 1;
  private detailCacheBytes = 0;
  private activeDetailTextureKeys = new Set<string>();
  private birdSprites: Array<{key:string;width:number;height:number;facesRight:boolean}> = [];
  private treeDrawCount = 0;
  private treeRasterBakeCount = 0;
  private lastDrawMs = 0;
  private lastRasterBakeMs = 0;

  constructor(callbacks: TreeCallbacks, diagnosticMode: TreeDiagnosticMode = 'full', thirdLayerMode: ThirdLayerMode = 'webp', treeRenderMode: TreeRenderMode = 'tiles', productZoomStart?: number, treeLabelsEnabled = false) {
    super('LogotreeScene');
    this.callbacks = callbacks;
    this.diagnosticMode = diagnosticMode;
    this.thirdLayerMode = thirdLayerMode;
    this.treeRenderMode = treeRenderMode;
    this.treeLabelsEnabled = treeLabelsEnabled || treeRenderMode === 'lines';
    this.productZoomStart = diagnosticMode !== 'empty' && diagnosticMode !== 'tree' && Number.isFinite(productZoomStart) ? productZoomStart : undefined;
  }

  preload(): void {
  }

  create(): void {
    if (this.treeRenderMode !== 'tiles') {
      const host = document.getElementById('gameHost');
      const canvas = host?.querySelector('canvas');
      if (host) {
        const image = document.createElement('img');
        image.className = 'tree-svg-layer';
        image.alt = '';
        image.draggable = false;
        image.decoding = 'async';
        image.style.display = 'none';
        if (canvas) host.insertBefore(image, canvas); else host.prepend(image);
        this.treeSvgImage = image;
        if (this.treeLabelsEnabled && this.treeRenderMode === 'svg') {
          const labels = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          labels.classList.add('tree-svg-label-layer');
          labels.setAttribute('aria-hidden', 'true');
          labels.style.display = 'none';
          host.insertBefore(labels, canvas || null);
          this.treeLabelSvg = labels;
        }
      }
    }
    this.input.mouse?.disableContextMenu();
    this.input.addPointer(1);
    this.input.on('wheel', (pointer: Phaser.Input.Pointer, _over: unknown[], _dx: number, dy: number) => {
      const camera = this.cameras.main;
      const before = camera.getWorldPoint(pointer.x, pointer.y);
      const next = Phaser.Math.Clamp(camera.zoom * Math.exp(-dy * 0.0012), this.fitZoom, 40);
      camera.setZoom(next);
      const after = camera.getWorldPoint(pointer.x, pointer.y);
      camera.scrollX += before.x - after.x;
      camera.scrollY += before.y - after.y;
      this.callbacks.leave();
    });
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.wasTouch) {
        this.activeTouches.set(pointer.id, pointer);
        this.callbacks.leave();
        this.dragMoved = false;
        if (this.activeTouches.size >= 2) {
          const [a, b] = [...this.activeTouches.values()];
          this.pinchDistance = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y);
          this.panning = null;
        } else {
          const camera = this.cameras.main;
          this.panning = { x: pointer.x, y: pointer.y, scrollX: camera.scrollX, scrollY: camera.scrollY };
        }
        return;
      }
      if (pointer.button !== 0) return;
      const camera = this.cameras.main;
      this.panning = { x: pointer.x, y: pointer.y, scrollX: camera.scrollX, scrollY: camera.scrollY };
      this.dragMoved = false;
      this.callbacks.leave();
    });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (pointer.wasTouch && this.activeTouches.has(pointer.id)) {
        this.activeTouches.set(pointer.id, pointer);
        if (this.activeTouches.size >= 2) {
          const [a, b] = [...this.activeTouches.values()];
          const distance = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y);
          if (this.pinchDistance > 0 && distance > 0) {
            const midX = (a.x + b.x) / 2;
            const midY = (a.y + b.y) / 2;
            const camera = this.cameras.main;
            const before = camera.getWorldPoint(midX, midY);
            camera.setZoom(Phaser.Math.Clamp(camera.zoom * distance / this.pinchDistance, this.fitZoom, 40));
            const after = camera.getWorldPoint(midX, midY);
            camera.scrollX += before.x - after.x;
            camera.scrollY += before.y - after.y;
            this.dragMoved = true;
          }
          this.pinchDistance = distance;
          return;
        }
      }
      if (!this.panning || !pointer.isDown) return;
      const dx = pointer.x - this.panning.x;
      const dy = pointer.y - this.panning.y;
      if (Math.abs(dx) + Math.abs(dy) > 5) this.dragMoved = true;
      const camera = this.cameras.main;
      camera.scrollX = this.panning.scrollX - dx / camera.zoom;
      camera.scrollY = this.panning.scrollY - dy / camera.zoom;
    });
    const endPointer = (pointer?: Phaser.Input.Pointer) => {
      if (pointer?.wasTouch) {
        this.activeTouches.delete(pointer.id);
        this.pinchDistance = 0;
        if (this.activeTouches.size === 1) {
          const remaining = [...this.activeTouches.values()][0];
          const camera = this.cameras.main;
          this.panning = { x: remaining.x, y: remaining.y, scrollX: camera.scrollX, scrollY: camera.scrollY };
        } else if (this.activeTouches.size === 0) this.panning = null;
      } else if (this.activeTouches.size === 0) this.panning = null;
      if (!this.panning && this.activeTouches.size === 0 && this.dragMoved) {
        this.lastPanEndedAt = performance.now();
      }
      if (!this.panning && this.activeTouches.size === 0 && this.viewportDrawPending) {
        this.schedulePanSettledDraw();
      }
      if (this.dragMoved) window.setTimeout(() => { this.dragMoved = false; }, 120);
    };
    this.input.on('pointerup', endPointer);
    this.input.on('pointerupoutside', endPointer);
    this.input.on('pointerup', () => {
      const selectedId = this.focusedLogoId;
      if (!selectedId || this.dragMoved) return;
      // Defer until Phaser has dispatched the logo's own pointerup handler.
      // A click anywhere on the canvas dismisses selection; a pan keeps it.
      requestAnimationFrame(() => {
        if (!this.dragMoved) this.clearFocusForClick(selectedId);
      });
    });
    const host=document.getElementById('gameHost');
    if(host&&typeof ResizeObserver!=='undefined'){
      let hostWidth=host.clientWidth,hostHeight=host.clientHeight;
      const observer=new ResizeObserver(entries=>{
        const rect=entries[0]?.contentRect;
        if(!rect)return;
        const width=Math.round(rect.width),height=Math.round(rect.height);
        if(width===hostWidth&&height===hostHeight)return;
        hostWidth=width;hostHeight=height;
        this.drawTree(false);
      });
      observer.observe(host);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>observer.disconnect());
    }
    this.drawTree(true);
    if(this.pendingFocusId)this.focusLogo(this.pendingFocusId);
    else this.emitVisibleDemand(true);
  }

  update(_time: number, delta: number): void {
    if (!this.logos.length || this.diagnosticMode === 'empty') return;
    if (this.treeRenderMode !== 'tiles') this.updateTreeSvgViewport();
    this.cullingElapsed += delta;
    const camera=this.cameras.main,topLeft=camera.getWorldPoint(0,0),bottomRight=camera.getWorldPoint(this.scale.width,this.scale.height);
    const top=topLeft.y,bottom=bottomRight.y,span=Math.max(1,bottom-top),spanX=Math.max(1,bottomRight.x-topLeft.x);
    if(this.cullingElapsed>=120){
      this.cullingElapsed=0;
      const focusChanged=this.updateFocusedLogoFromViewport();
      const margin=span*.2,marginX=spanX*.2;
      const outside=(top-margin<this.renderWindowTop&&this.renderWindowTop>0)||(bottom+margin>this.renderWindowBottom&&this.renderWindowBottom<this.worldHeight)
        ||(topLeft.x-marginX<this.renderWindowLeft&&this.renderWindowLeft>0)||(bottomRight.x+marginX>this.renderWindowRight&&this.renderWindowRight<this.worldWidth);
      const needsDraw=outside||this.detailBand()!==this.renderedDetailBand||this.mosaicBand()!==this.renderedMosaicBand||this.treeRasterDensity()!==this.renderedTreeRasterDensity;
      if(this.panning||this.activeTouches.size){
        this.viewportDrawPending=this.viewportDrawPending||focusChanged||needsDraw;
        return;
      }
      this.evictDetailTextures();
      if(focusChanged){
        this.drawTree(false);
        this.emitVisibleDemand(true);
        return;
      }
      const previousLogos=this.logos;
      this.emitVisibleDemand();
      // If retention replaced off-screen mosaics, its callback already drew
      // the updated scene. Avoid an immediate second full rebuild on this frame.
      if(needsDraw&&this.logos===previousLogos)this.drawTree(false);
    }
  }

  private updateFocusedLogoFromViewport(): boolean {
    if(this.productZoomStart===undefined||this.cameras.main.zoom<this.productZoomStart)return false;
    const camera=this.cameras.main,topLeft=camera.getWorldPoint(0,0),bottomRight=camera.getWorldPoint(this.scale.width,this.scale.height);
    const viewArea=Math.max(1,(bottomRight.x-topLeft.x)*(bottomRight.y-topLeft.y));
    let nextId:string|null=null,nextCoverage=0;
    for(const [id,position] of this.positions){
      const overlapWidth=Math.max(0,Math.min(bottomRight.x,position.x+position.width/2)-Math.max(topLeft.x,position.x-position.width/2));
      if(overlapWidth<=0)continue;
      const overlapHeight=Math.max(0,Math.min(bottomRight.y,position.y+position.height/2)-Math.max(topLeft.y,position.y-position.height/2));
      const coverage=overlapWidth*overlapHeight/viewArea;
      if(coverage>nextCoverage){nextCoverage=coverage;nextId=id}
    }
    if(!nextId||nextCoverage<.7||nextId===this.focusedLogoId||(!this.focusedLogoId&&nextId===this.manuallyClearedFocusId))return false;
    this.focusedLogoId=nextId;
    this.manuallyClearedFocusId=null;
    this.focusGeneration++;
    return true;
  }

  private visibleLogoSignature(): string {
    return this.visibleLogoIds().slice().sort().join('|');
  }

  private visibleChunkSignature(): string {
    if(!this.worldHeight)return'';
    const camera=this.cameras.main,topLeft=camera.getWorldPoint(0,0),bottomRight=camera.getWorldPoint(this.scale.width,this.scale.height);
    const padX=(bottomRight.x-topLeft.x)*.25,padY=(bottomRight.y-topLeft.y)*.25;
    const firstX=Math.floor(Math.max(0,topLeft.x-padX)/TREE_RASTER_TILE_SIZE),lastX=Math.floor(Math.min(this.worldWidth-1,bottomRight.x+padX)/TREE_RASTER_TILE_SIZE);
    const firstY=Math.floor(Math.max(0,topLeft.y-padY)/TREE_RASTER_TILE_SIZE),lastY=Math.floor(Math.min(this.worldHeight-1,bottomRight.y+padY)/TREE_RASTER_TILE_SIZE);
    return `${firstX}-${lastX}:${firstY}-${lastY}`;
  }

  private detailBand(): number {
    const zoom=this.cameras.main.zoom;
    const logo=this.logos.find(item=>item.width>0);
    if(!logo)return 0;
    const cellWorld=250/logo.width,cellScreen=cellWorld*zoom;
    if(this.productZoomStart!==undefined&&zoom>=this.productZoomStart)return Math.max(1,cellScreen<8?0:cellScreen<56?1:cellScreen<112?2:cellScreen<200?3:4);
    if(cellScreen<8)return 0;
    if(cellScreen<56)return 1;
    if(cellScreen<112)return 2;
    if(cellScreen<200)return 3;
    return 4;
  }

  private mosaicBand(): number {
    // Use each saved WebP close to its native pixels-per-cell density.
    const logo=this.logos.find(item=>item.width>0);
    const cellScreen=logo?250/Math.max(1,logo.width)*this.cameras.main.zoom:0;
    if(this.productZoomStart!==undefined&&this.cameras.main.zoom<this.productZoomStart){
      const zoomProgress=this.cameras.main.zoom/this.productZoomStart;
      if(zoomProgress>=.78)return 2;
      if(zoomProgress>=.52)return 1;
      return 0;
    }
    // In live product mode, keep the intermediate WebP under independently
    // interactive product-photo chunks instead of loading the detail WebP.
    if(cellScreen>=6)return this.thirdLayerMode==='products'||this.diagnosticMode==='products'?1:2;
    if(cellScreen>=3)return 1;
    return 0;
  }

  private beforeProductZoom(): boolean {
    return this.productZoomStart !== undefined && this.cameras.main.zoom < this.productZoomStart;
  }

  private productDetailActive(): boolean {
    return this.thirdLayerMode === 'products'
      && this.detailBand() > 0
      && (this.productZoomStart === undefined || this.cameras.main.zoom >= this.productZoomStart);
  }

  private isFocusedProductLogo(logo: TreeLogo): boolean {
    return this.productDetailActive()
      && (this.productZoomStart === undefined || this.focusedLogoId === logo.id);
  }

  private visibleDetailSignature(): string {
    return `detail-${this.detailBand()}`;
  }

  private detailLogoToken(logo: TreeLogo): number {
    let token = this.detailLogoTokens.get(logo);
    if (token === undefined) {
      token = this.nextDetailLogoToken++;
      this.detailLogoTokens.set(logo, token);
    }
    return token;
  }

  private getOrCreateDetailChunk(logo: TreeLogo, chunkX: number, chunkY: number, stepX: number, stepY: number): { textureKey: string; width: number; height: number } | undefined {
    const startX = chunkX * DETAIL_CHUNK_CELLS, startY = chunkY * DETAIL_CHUNK_CELLS;
    const cellsWide = Math.min(DETAIL_CHUNK_CELLS, logo.width - startX);
    const cellsHigh = Math.min(DETAIL_CHUNK_CELLS, logo.height - startY);
    if (cellsWide <= 0 || cellsHigh <= 0) return;
    const worldWidth = cellsWide * stepX, worldHeight = cellsHigh * stepY;
    // Keep product tiles at 80×80 source pixels at maximum zoom. Fixed-size chunks
    // can then be reused while panning without regenerating the visible strip.
    const scale = Math.min(PRODUCT_TILE_TEXTURE_PIXELS / stepX, PRODUCT_TILE_TEXTURE_PIXELS / stepY, 2048 / worldWidth, 2048 / worldHeight);
    const width = Math.max(1, Math.ceil(worldWidth * scale));
    const height = Math.max(1, Math.ceil(worldHeight * scale));
    const token = this.detailLogoToken(logo);
    const cacheId = `${token}:${chunkX}:${chunkY}`;
    const cached = this.detailTextureCache.get(cacheId);
    if (cached) {
      cached.usedAt = performance.now();
      return { textureKey: cached.textureKey, width, height };
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    const cellScaleX = stepX * scale, cellScaleY = stepY * scale;
    const gapRatio = Phaser.Math.Clamp(logo.tileGapRatio ?? .045, 0, .45);
    let painted = 0;
    const missing: TreeProduct[] = [];

    for (let cellY = startY; cellY < startY + cellsHigh; cellY++) {
      for (let cellX = startX; cellX < startX + cellsWide; cellX++) {
        const cell = cellY * logo.width + cellX, product = logo.productsByCell.get(cell);
        if (!product?.bitmap) { if (product) missing.push(product); continue; }
        const px = (cellX - startX) * cellScaleX, py = (cellY - startY) * cellScaleY;
        const gapX = cellScaleX * gapRatio / 2, gapY = cellScaleY * gapRatio / 2;
        const innerWidth = Math.max(1, cellScaleX - gapX * 2), innerHeight = Math.max(1, cellScaleY - gapY * 2);
        context.fillStyle = '#fff';
        context.fillRect(px, py, cellScaleX, cellScaleY);
        if (logo.randomTileRotation) {
          let hash = ((logo.tileRotationSeed || 0) ^ Math.imul(cell + 1, 0x9e3779b1)) >>> 0;
          hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
          hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
          hash ^= hash >>> 16;
          const angle = ((hash >>> 0) / 4294967296 - .5) * Math.PI;
          context.save();
          context.beginPath();
          context.rect(px + gapX, py + gapY, innerWidth, innerHeight);
          context.clip();
          context.translate(px + cellScaleX / 2, py + cellScaleY / 2);
          context.rotate(angle);
          context.drawImage(product.bitmap, -innerWidth / 2, -innerHeight / 2, innerWidth, innerHeight);
          context.restore();
        } else {
          context.drawImage(product.bitmap, px + gapX, py + gapY, innerWidth, innerHeight);
        }
        const tintOffset = cell * 3, tintAlpha = (logo.tileTintAlpha?.[cell] || 0) / 255;
        if (tintAlpha > 0 && logo.tileTintColors) {
          const colors = logo.tileTintColors;
          context.fillStyle = `rgba(${colors[tintOffset]},${colors[tintOffset + 1]},${colors[tintOffset + 2]},${tintAlpha})`;
          context.fillRect(px + gapX, py + gapY, innerWidth, innerHeight);
        }
        painted++;
      }
    }
    if (missing.length) {
      this.callbacks.requestProducts([...new Map(missing.map(product => [product.key, product])).values()]);
      return;
    }
    if (!painted) return;

    const textureKey = `logo-detail-${token}-${chunkX}-${chunkY}`;
    const texture = this.textures.addCanvas(textureKey, canvas);
    if (!texture) return;
    texture.setFilter(this.mosaicFilterMode);
    texture.refresh();
    const bytes = width * height * 4;
    this.detailTextureCache.set(cacheId, { textureKey, bytes, usedAt: performance.now() });
    this.detailCacheBytes += bytes;
    return { textureKey, width, height };
  }

  private evictDetailTextures(): void {
    const now = performance.now();
    const candidates = [...this.detailTextureCache.entries()]
      .filter(([, entry]) => !this.activeDetailTextureKeys.has(entry.textureKey)
        && (now - entry.usedAt >= DETAIL_CACHE_IDLE_MS || this.detailCacheBytes > DETAIL_CACHE_MAX_BYTES))
      .sort((a, b) => a[1].usedAt - b[1].usedAt);
    for (const [cacheId, entry] of candidates) {
      if (this.detailCacheBytes <= DETAIL_CACHE_MAX_BYTES && now - entry.usedAt < DETAIL_CACHE_IDLE_MS) break;
      if (this.textures.exists(entry.textureKey)) this.textures.remove(entry.textureKey);
      this.detailTextureCache.delete(cacheId);
      this.detailCacheBytes -= entry.bytes;
    }
  }

  private addHighQualityLogoChunks(logo: TreeLogo, x: number, y: number, width: number, height: number): void {
    const camera = this.cameras.main;
    const topLeft = camera.getWorldPoint(0, 0), bottomRight = camera.getWorldPoint(this.scale.width, this.scale.height);
    const spanX = bottomRight.x - topLeft.x, spanY = bottomRight.y - topLeft.y;
    const stepX = width / logo.width, stepY = height / logo.height, logoLeft = x - width / 2, logoTop = y - height / 2;
    const marginX = spanX * .3, marginY = spanY * .3;
    const left = Math.max(logoLeft, topLeft.x - marginX), top = Math.max(logoTop, topLeft.y - marginY);
    const right = Math.min(logoLeft + width, bottomRight.x + marginX), bottom = Math.min(logoTop + height, bottomRight.y + marginY);
    if (right <= left || bottom <= top) return;

    const chunkColumns = Math.ceil(logo.width / DETAIL_CHUNK_CELLS), chunkRows = Math.ceil(logo.height / DETAIL_CHUNK_CELLS);
    const firstChunkX = Math.max(0, Math.floor((left - logoLeft) / stepX / DETAIL_CHUNK_CELLS));
    const lastChunkX = Math.min(chunkColumns - 1, Math.floor((right - logoLeft) / stepX / DETAIL_CHUNK_CELLS));
    const firstChunkY = Math.max(0, Math.floor((top - logoTop) / stepY / DETAIL_CHUNK_CELLS));
    const lastChunkY = Math.min(chunkRows - 1, Math.floor((bottom - logoTop) / stepY / DETAIL_CHUNK_CELLS));

    for (let chunkY = firstChunkY; chunkY <= lastChunkY; chunkY++) {
      for (let chunkX = firstChunkX; chunkX <= lastChunkX; chunkX++) {
        const chunkLeft = logoLeft + chunkX * DETAIL_CHUNK_CELLS * stepX;
        const chunkTop = logoTop + chunkY * DETAIL_CHUNK_CELLS * stepY;
        const chunkWidth = Math.min(DETAIL_CHUNK_CELLS, logo.width - chunkX * DETAIL_CHUNK_CELLS) * stepX;
        const chunkHeight = Math.min(DETAIL_CHUNK_CELLS, logo.height - chunkY * DETAIL_CHUNK_CELLS) * stepY;
        if (chunkLeft + chunkWidth < left || chunkLeft > right || chunkTop + chunkHeight < top || chunkTop > bottom) continue;
        const detail = this.getOrCreateDetailChunk(logo, chunkX, chunkY, stepX, stepY);
        if (!detail) continue;
        this.activeDetailTextureKeys.add(detail.textureKey);
        const detailImage=this.add.image(chunkLeft + chunkWidth / 2, chunkTop + chunkHeight / 2, detail.textureKey)
          .setDisplaySize(chunkWidth, chunkHeight).setDepth(3.2);
        const cellsWide=Math.min(DETAIL_CHUNK_CELLS,logo.width-chunkX*DETAIL_CHUNK_CELLS);
        const cellsHigh=Math.min(DETAIL_CHUNK_CELLS,logo.height-chunkY*DETAIL_CHUNK_CELLS);
        const hitArea=new Phaser.Geom.Rectangle(0,0,detail.width,detail.height);
        detailImage.setInteractive(hitArea,(area:Phaser.Geom.Rectangle,lx:number,ly:number)=>{
          if(!Phaser.Geom.Rectangle.Contains(area,lx,ly))return false;
          const gridX=chunkX*DETAIL_CHUNK_CELLS+lx/detail.width*cellsWide;
          const gridY=chunkY*DETAIL_CHUNK_CELLS+ly/detail.height*cellsHigh;
          const cx=Math.floor(gridX),cy=Math.floor(gridY),withinX=gridX-cx,withinY=gridY-cy;
          if(withinX<.07||withinX>.93||withinY<.07||withinY>.93)return false;
          return logo.productsByCell.has(cy*logo.width+cx);
        });
        this.bindProductEvents(detailImage,logo);
      }
    }
  }

  private bindProductEvents(image: Phaser.GameObjects.Image, logo: TreeLogo): void {
    image.on('pointerover',(pointer:Phaser.Input.Pointer)=>{
      const world=this.cameras.main.getWorldPoint(pointer.x,pointer.y);
      this.callbacks.hover(logo,world.x,world.y,this.cameras.main.zoom,pointer,'tile');
    });
    image.on('pointermove',(pointer:Phaser.Input.Pointer)=>{
      const world=this.cameras.main.getWorldPoint(pointer.x,pointer.y);
      this.callbacks.hover(logo,world.x,world.y,this.cameras.main.zoom,pointer,'tile');
    });
    image.on('pointerout',()=>this.callbacks.leave());
    image.on('pointerup',(pointer:Phaser.Input.Pointer)=>{
      if(this.dragMoved)return;
      this.clearFocusForClick(logo.id);
      const world=this.cameras.main.getWorldPoint(pointer.x,pointer.y);
      this.callbacks.activate(logo,world.x,world.y,this.cameras.main.zoom,'tile');
    });
  }

  private enableBrandGalleryHitZone(logo: TreeLogo, x: number, y: number, width: number, height: number, includeLogo: boolean): void {
    const marginX = Math.max(width * .08, 14 / this.cameras.main.zoom);
    const marginY = Math.max(height * .12, 14 / this.cameras.main.zoom);
    const zoneWidth = width + marginX * 2, zoneHeight = height + marginY * 2;
    const zone = this.add.zone(x, y, zoneWidth, zoneHeight).setDepth(3.1);
    const zoneArea = new Phaser.Geom.Rectangle(0, 0, zoneWidth, zoneHeight);
    const logoArea = new Phaser.Geom.Rectangle(marginX, marginY, width, height);
    zone.setInteractive(zoneArea, (area: Phaser.Geom.Rectangle, localX: number, localY: number) => {
      if (!Phaser.Geom.Rectangle.Contains(area, localX, localY)) return false;
      if (includeLogo || !Phaser.Geom.Rectangle.Contains(logoArea, localX, localY)) return true;
      const gridX = (localX - marginX) / width * logo.width;
      const gridY = (localY - marginY) / height * logo.height;
      const column = Math.floor(gridX), row = Math.floor(gridY);
      return !logo.productsByCell.has(row * logo.width + column);
    });
    zone.on('pointerover', (pointer: Phaser.Input.Pointer) => {
      const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      this.callbacks.hover(logo, world.x, world.y, this.cameras.main.zoom, pointer, 'ring');
    });
    zone.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      this.callbacks.hover(logo, world.x, world.y, this.cameras.main.zoom, pointer, 'ring');
    });
    zone.on('pointerout', () => this.callbacks.leave());
    zone.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (this.dragMoved) return;
      this.clearFocusForClick(logo.id);
      const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      this.callbacks.activate(logo, world.x, world.y, this.cameras.main.zoom, 'ring');
    });
  }

  private enableTreeLabelHitZone(logo:TreeLogo,x:number,y:number,width:number,height:number):void{
    const labelY=y-height/2-30;
    const hitWidth=Math.max(150,Math.min(360,logo.name.length*15+30));
    const zone=this.add.zone(x,labelY,hitWidth,48).setDepth(4.5);
    zone.setInteractive(new Phaser.Geom.Rectangle(-hitWidth/2,-24,hitWidth,48),Phaser.Geom.Rectangle.Contains);
    zone.on('pointerover',()=>{if(this.game.canvas)this.game.canvas.style.cursor='pointer'});
    zone.on('pointerout',()=>{if(this.game.canvas)this.game.canvas.style.cursor=''});
    zone.on('pointerup',(pointer:Phaser.Input.Pointer)=>{
      if(this.dragMoved)return;
      this.clearFocusForClick(logo.id);
      const world=this.cameras.main.getWorldPoint(pointer.x,pointer.y);
      this.callbacks.activate(logo,world.x,world.y,this.cameras.main.zoom,'ring');
    });
  }

  private enableProductInteractions(
    image: Phaser.GameObjects.Image,
    logo: TreeLogo,
    x: number,
    y: number,
    width: number,
    height: number,
    displaySource: HTMLCanvasElement | HTMLImageElement
  ): void {
    const sourceWidth = displaySource.width;
    const sourceHeight = displaySource.height;
    const imageArea = new Phaser.Geom.Rectangle(0, 0, sourceWidth, sourceHeight);
    const isProductTile = (area: Phaser.Geom.Rectangle, lx: number, ly: number) => {
      if (!Phaser.Geom.Rectangle.Contains(area, lx, ly)) return false;
      const gridX = lx / sourceWidth * logo.width, gridY = ly / sourceHeight * logo.height;
      const cx = Math.floor(gridX), cy = Math.floor(gridY);
      const withinX = gridX - cx, withinY = gridY - cy;
      if (withinX < 0.07 || withinX > 0.93 || withinY < 0.07 || withinY > 0.93) return false;
      const cell = cy * logo.width + cx;
      return logo.placeholder ? !!logo.shapeCells?.[cell] : logo.productsByCell.has(cell);
    };
    image.setInteractive(imageArea, isProductTile);
    this.bindProductEvents(image,logo);
    if (this.isFocusedProductLogo(logo)) {
      this.callbacks.requestMosaicMapping(logo.id);
      this.addHighQualityLogoChunks(logo, x, y, width, height);
    }
  }

  private visibleLogoIds(): string[] {
    const camera = this.cameras.main;
    const topLeft = camera.getWorldPoint(0, 0);
    const bottomRight = camera.getWorldPoint(this.scale.width, this.scale.height);
    const centerX=(topLeft.x+bottomRight.x)/2,centerY=(topLeft.y+bottomRight.y)/2;
    const spanX=bottomRight.x-topLeft.x,spanY=bottomRight.y-topLeft.y;
    const candidates=this.positionsInYRange(topLeft.y-spanY*.9,bottomRight.y+spanY*.9).map(item => {
      const p = this.positions.get(item.id),logo=this.logoById.get(item.id);
      if (!p||!logo) return null;
      const x = p.x, y = p.y;
      const logoPadX = p.width * .5 + 24, logoPadY = p.height * .5 + 24;
      if(x+logoPadX<topLeft.x-spanX*.45||x-logoPadX>bottomRight.x+spanX*.45||y+logoPadY<topLeft.y-spanY*.9||y-logoPadY>bottomRight.y+spanY*.9)return null;
      return {id:logo.id,distance:(x-centerX)**2+(y-centerY)**2};
    }).filter((item):item is {id:string;distance:number}=>!!item)
      .sort((a,b)=>a.distance-b.distance);
    return candidates.slice(0,MAX_BUFFERED_LOGOS).map(item=>item.id);
  }

  private displayedLogoIds(): string[] {
    const camera=this.cameras.main,topLeft=camera.getWorldPoint(0,0),bottomRight=camera.getWorldPoint(this.scale.width,this.scale.height);
    const spanX=bottomRight.x-topLeft.x,spanY=bottomRight.y-topLeft.y,padX=spanX*.5,padY=spanY*.5;
    const centerX=(topLeft.x+bottomRight.x)/2,centerY=(topLeft.y+bottomRight.y)/2;
    return this.positionsInYRange(topLeft.y-padY,bottomRight.y+padY).map(item=>{
      const p=this.positions.get(item.id);
      if(!p)return null;
      const halfWidth=p.width/2,halfHeight=p.height/2;
      if(p.x+halfWidth<topLeft.x-padX||p.x-halfWidth>bottomRight.x+padX
        ||p.y+halfHeight<topLeft.y-padY||p.y-halfHeight>bottomRight.y+padY)return null;
      return{id:item.id,distance:(p.x-centerX)**2+(p.y-centerY)**2};
    }).filter((item):item is {id:string;distance:number}=>!!item)
      .sort((a,b)=>a.distance-b.distance)
      .slice(0,MAX_BUFFERED_LOGOS)
      .map(item=>item.id);
  }

  private positionsInYRange(top:number,bottom:number):Array<{id:string;y:number;top:number;bottom:number}>{
    let low=0,high=this.positionsByY.length;
    while(low<high){const mid=(low+high)>>1;if(this.positionsByY[mid].bottom<top)low=mid+1;else high=mid}
    const out:Array<{id:string;y:number;top:number;bottom:number}>=[];
    for(let i=low;i<this.positionsByY.length&&this.positionsByY[i].top<=bottom;i++)out.push(this.positionsByY[i]);
    return out;
  }

  private emitVisibleDemand(force=false):void{
    if(!this.cameras?.main)return;
    if(this.diagnosticMode==='empty'||this.diagnosticMode==='tree'){
      if(this.bufferedSignature){this.bufferedSignature='';this.callbacks.retainVisible([])}
      return;
    }
    const camera=this.cameras.main,topLeft=camera.getWorldPoint(0,0),bottomRight=camera.getWorldPoint(this.scale.width,this.scale.height);
    const bufferedIds=this.getBufferedLogoIds();
    const span=bottomRight.y-topLeft.y,pad=span*1.25;
    const layerBand=this.mosaicBand(),productDetail=this.productDetailActive(),beforeProducts=this.beforeProductZoom();
    const focusOnlyProductMode=productDetail&&this.productZoomStart!==undefined;
    const productLogoId=focusOnlyProductMode?this.focusedLogoId:null;
    // Detail WebPs are large when decoded. Keep only the four nearest logos
    // at that zoom band and release the wider overview buffer as they arrive.
    const cappedLayerIds=(beforeProducts&&layerBand>=2)||productDetail?this.visibleLogoIds().slice(0,4):bufferedIds;
    const layerIds=productLogoId&&!cappedLayerIds.includes(productLogoId)?[...cappedLayerIds,productLogoId]:cappedLayerIds;
    const retentionIds=(beforeProducts&&layerBand>=2)||productDetail?layerIds:bufferedIds;
    const bufferedSignature=retentionIds.slice().sort().join('|');
    const bufferedChanged=bufferedSignature!==this.bufferedSignature;
    if(bufferedChanged){this.bufferedSignature=bufferedSignature;this.callbacks.retainVisible(retentionIds)}
    const stageKey=`${Math.floor((topLeft.y-pad)/(span*.55))}:${Math.floor((bottomRight.y+pad)/(span*.55))}:${layerBand}:${productDetail?1:0}:${beforeProducts?1:0}:${productLogoId||''}`;
    if(!force&&!bufferedChanged&&stageKey===this.demandSignature)return;
    this.demandSignature=stageKey;
    if(focusOnlyProductMode){
      // Keep nearby logos on their saved detail WebP and request product data
      // only for the single focused logo.
      const nearbyLogoIds=productLogoId?layerIds.filter(id=>id!==productLogoId):layerIds;
      if(nearbyLogoIds.length)this.callbacks.requestMosaicAssets(nearbyLogoIds,2,false);
      if(productLogoId)this.callbacks.requestMosaicAssets([productLogoId],2,true);
    }else{
      this.callbacks.requestMosaicAssets(layerIds,layerBand,productDetail);
    }
    const ids=this.positionsInYRange(topLeft.y-pad,bottomRight.y+pad).map(item=>item.id)
      .filter(id=>this.logoById.get(id)?.placeholder);
    if(ids.length)this.callbacks.requestVisible(ids);
  }

  setLogos(logos: TreeLogo[], preserveView = true): void {
    this.logos = logos;
    this.logoById=new Map(logos.map(logo=>[logo.id,logo]));
    this.logoIndexById=new Map(logos.map((logo,index)=>[logo.id,index]));
    const nextLayout=`${treeLayoutCacheKey(this.logos)}-${this.birdSprites.length?'birds':'no-birds'}`;
    this.switchTreeRasterLayout(nextLayout);
    if(this.focusedLogoId&&!logos.some(logo=>logo.id===this.focusedLogoId))this.focusedLogoId=null;
    if (this.sys.isActive()) {
      if(this.shouldDeferPanDraw()){
        this.viewportDrawPending=true;
        this.schedulePanSettledDraw();
        return;
      }
      this.drawTree(!preserveView);
      if(this.pendingFocusId)this.focusLogo(this.pendingFocusId);
      else this.emitVisibleDemand(true);
    }
  }

  setBirdSprites(sprites:HTMLCanvasElement[]):void{
    this.birdSprites=sprites.map((canvas,index)=>{
      const key=`tree-bird-${index}`;
      if(!this.textures.exists(key))this.textures.addCanvas(key,canvas);
      return{key,width:canvas.width,height:canvas.height,facesRight:BIRD_FACES_RIGHT[index% BIRD_FACES_RIGHT.length]};
    });
    this.switchTreeRasterLayout(`${treeLayoutCacheKey(this.logos)}-${this.birdSprites.length?'birds':'no-birds'}`);
    if(this.sys.isActive()){
      if(this.shouldDeferPanDraw()){
        this.viewportDrawPending=true;
        this.schedulePanSettledDraw();
      }else this.drawTree(false);
    }
  }

  private shouldDeferPanDraw():boolean{
    return !!this.panning||this.activeTouches.size>0||performance.now()-this.lastPanEndedAt<500;
  }

  private schedulePanSettledDraw():void{
    window.clearTimeout(this.panSettleTimer);
    const wait=Math.max(0,500-(performance.now()-this.lastPanEndedAt));
    this.panSettleTimer=window.setTimeout(()=>{
      this.panSettleTimer=0;
      if(!this.sys.isActive()||this.panning||this.activeTouches.size||!this.viewportDrawPending)return;
      this.viewportDrawPending=false;
      this.drawTree(false);
      this.emitVisibleDemand(true);
    },wait);
  }

  private usesFixedStressTreeSvg(): boolean {
    return this.logos.length===FIXED_STRESS_TREE_LOGO_COUNT&&this.logos.every(logo=>logo.stress===true);
  }

  private ensureTreeSvgWorker(): Worker | undefined {
    if(this.treeSvgWorker)return this.treeSvgWorker;
    try {
      const worker=new Worker(new URL('./tree-svg-worker.ts',import.meta.url),{type:'module'});
      this.treeSvgWorker=worker;
      worker.onmessage=(event:MessageEvent<{token:number;layout:string;width:number;height:number;svg:string;buildMs:number}>)=>{
        const result=event.data;
        const signature=`${result.layout}:${Math.ceil(result.width)}x${Math.ceil(result.height)}`;
        if(result.token!==this.treeSvgToken||result.layout!==this.treeSvgLayoutKey||signature!==this.treeSvgRequestSignature)return;
        const blob=new Blob([result.svg],{type:'image/svg+xml'});
        this.treeSvgBuildMs=result.buildMs;
        this.treeSvgBytes=blob.size;
        const record:StoredTreeSvg={layout:result.layout,worldWidth:Math.ceil(result.width),worldHeight:Math.ceil(result.height),blob,bytes:blob.size};
        this.treeSvgStored=record;
        this.showTreeSvg(blob,signature,record.worldWidth,record.worldHeight);
        saveStoredTreeSvg(record);
      };
      return worker;
    } catch(error) {
      console.warn('SVG tree worker is unavailable',error);
      return undefined;
    }
  }

  private switchTreeRasterLayout(nextLayout:string):void{
    if(nextLayout===this.layoutSignature)return;
    this.layoutSignature=nextLayout;this.layoutRevision++;
    if (this.treeRenderMode !== 'tiles') {
      const svgLayoutKey=this.treeRenderMode==='lines'?`${nextLayout}-lines`:nextLayout;
      this.treeSvgLayoutKey = svgLayoutKey;
      this.treeSvgRequestSignature = '';
      if(this.treeRenderMode==='svg'&&this.usesFixedStressTreeSvg()&&this.treeSvgDisplayedSignature==='fixed-130-tree-v3'){
        if(this.treeSvgStored)this.treeSvgStored={...this.treeSvgStored,layout:svgLayoutKey};
        this.treeSvgCacheReady=true;
        return;
      }
      this.treeSvgCacheReady = false;
      this.treeSvgStored = null;
      const token = ++this.treeSvgToken;
      const storedTree=this.treeRenderMode==='svg'&&this.usesFixedStressTreeSvg()
        ?loadFixedStressTreeSvg().then(blob=>({layout:svgLayoutKey,worldWidth:FIXED_STRESS_TREE_WIDTH,worldHeight:FIXED_STRESS_TREE_HEIGHT,blob,bytes:blob.size}))
        :loadStoredTreeSvg(svgLayoutKey);
      void storedTree.then(record => {
        if (token !== this.treeSvgToken || svgLayoutKey !== this.treeSvgLayoutKey) return;
        this.treeSvgStored = record;
        this.treeSvgCacheReady = true;
        if (this.sys.isActive()) this.drawTree(false);
      }).catch(() => {
        if (token !== this.treeSvgToken || svgLayoutKey !== this.treeSvgLayoutKey) return;
        this.treeSvgStored = null;
        this.treeSvgCacheReady = true;
        if (this.sys.isActive()) this.drawTree(false);
      });
      return;
    }
    for(const entry of this.treeRasterCache.values())if(this.textures.exists(entry.textureKey))this.textures.remove(entry.textureKey);
    this.treeRasterCache.clear();
    this.treeRasterBlobs.clear();
    this.treeRasterPersistentBytes=0;
    this.treeRasterStorageReady=false;
    this.treeRasterLayoutKey=nextLayout;
    this.hydrateTreeRasterTiles(nextLayout);
    this.scheduleTreeRasterPrebuild();
  }

  private clearFocusForClick(id: string): void {
    if (this.focusedLogoId !== id) return;
    this.focusedLogoId = null;
    this.manuallyClearedFocusId = id;
    this.focusGeneration++;
    this.drawTree(false);
  }

  focusLogo(id: string, requestMosaic = true): void {
    this.focusedLogoId=id;
    this.manuallyClearedFocusId=null;
    ++this.focusGeneration;
    if (!this.sys.isActive() || !this.cameras?.main) { this.pendingFocusId=id; return; }
    this.drawTree(false);
    const pos = this.positions.get(id);
    if (!pos) { this.pendingFocusId=id; return; }
    this.pendingFocusId=null;
    const camera = this.cameras.main;
    const targetY=pos.y-Math.min(pos.height*.15,48);
    camera.setZoom(Phaser.Math.Clamp(0.78, this.fitZoom, 40));
    // Aim at the logo, then nudge it above center so its leaf and branch are
    // both visible in the focused view. Re-center after the redraw because
    // drawTree restores the old viewport while rebuilding its culling window.
    camera.centerOn(pos.x,targetY);
    this.drawTree(false);
    camera.centerOn(pos.x,targetY);
    if (requestMosaic && this.logoById.get(id)?.placeholder) this.callbacks.requestLogo(id);
    this.emitVisibleDemand(true);
  }

  resetView(): void {
    this.focusedLogoId=null;
    this.pendingFocusId=null;
    this.manuallyClearedFocusId=null;
    this.focusGeneration++;
    // UI initialization can request the default view before Phaser creates
    // its camera. create() draws the default view and starts visible demand.
    if(!this.cameras?.main)return;
    this.drawTree(true);
    this.emitVisibleDemand(true);
  }

  getZoom(): number {
    return this.cameras.main.zoom;
  }

  getDiagnosticStats(){
    const raster=[...this.treeRasterCache.values()];
    const images=new Set<HTMLImageElement>();
    for(const logo of this.logos)for(const source of [logo.mosaicImage,logo.intermediateImage,logo.detailImage]){
      if(source instanceof HTMLImageElement&&source.complete&&source.naturalWidth>0)images.add(source);
    }
    const imageBytes=[...images].reduce((sum,image)=>sum+image.naturalWidth*image.naturalHeight*4,0);
    return {
      mode:this.diagnosticMode,
      thirdLayer:this.thirdLayerMode,
      treeRenderer:this.treeRenderMode,
      treeSvgBytes:this.treeSvgBytes,
      treeSvgBuildMs:this.treeSvgBuildMs,
      treeSvgReady:!!this.treeSvgDisplayedSignature,
      phaserTextures:Object.keys(this.textures.list).length,
      rasterCount:raster.length,
      rasterBytes:raster.reduce((sum,item)=>sum+item.bytes,0),
      rasterPersistentCount:this.treeRasterBlobs.size,
      rasterPersistentBytes:this.treeRasterPersistentBytes,
      rasterRestoreCount:this.treeRasterRestoreCount,
      rasterCacheHitCount:this.treeRasterCacheHitCount,
      activeRasterCount:this.activeTreeRasterTextureKeys.size,
      logoImageCount:images.size,
      logoImageBytes:imageBytes,
      detailTextureCount:this.detailTextureCache.size,
      detailBytes:this.detailCacheBytes,
      activeDetailCount:this.activeDetailTextureKeys.size,
      treeDrawCount:this.treeDrawCount,
      treeRasterBakeCount:this.treeRasterBakeCount,
      lastDrawMs:this.lastDrawMs,
      lastRasterBakeMs:this.lastRasterBakeMs
    };
  }

  private defaultViewportZoom(): number {
    const touchFirst = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    return this.scale.width <= 980 || touchFirst ? 0.49 : 0.71;
  }

  getBufferedLogoIds(): string[] {
    if(!this.cameras?.main)return[];
    const camera=this.cameras.main,topLeft=camera.getWorldPoint(0,0),bottomRight=camera.getWorldPoint(this.scale.width,this.scale.height);
    const spanX=bottomRight.x-topLeft.x,spanY=bottomRight.y-topLeft.y,centerX=(topLeft.x+bottomRight.x)/2,centerY=(topLeft.y+bottomRight.y)/2;
    const marginX=spanX*.22,marginY=spanY*1.25;
    const includeBranches=this.diagnosticMode==='full'||this.diagnosticMode==='tree';
    return this.positionsInYRange(topLeft.y-marginY,bottomRight.y+marginY).map(item=>{
      const p=this.positions.get(item.id);if(!p)return null;
      const x=includeBranches?(p.focusX??p.x):p.x,y=includeBranches?(p.focusY??p.y):p.y;
      const padX=includeBranches?(p.focusWidth??p.width)*.5+80:p.width*.5;
      const padY=includeBranches?(p.focusHeight??p.height)*.5+80:p.height*.5;
      if(x+padX<topLeft.x-marginX||x-padX>bottomRight.x+marginX||y+padY<topLeft.y-marginY||y-padY>bottomRight.y+marginY)return null;
      return{id:item.id,distance:(x-centerX)**2+(y-centerY)**2};
    }).filter((item):item is {id:string;distance:number}=>!!item)
      .sort((a,b)=>a.distance-b.distance)
      .slice(0,MAX_BUFFERED_LOGOS)
      .map(item=>item.id);
  }

  private treeRasterDensity(): number {
    return this.cameras.main.zoom >= 2 && this.worldWidth * 2 <= 8192 ? 2 : 1;
  }

  private treeRasterTileKey(layout: string, density: number, x: number, y: number): string {
    return `${layout}:${Math.ceil(this.worldWidth)}x${Math.ceil(this.worldHeight)}:${density}:${x}:${y}`;
  }

  private activeTreeRasterTiles(density: number): Array<{x:number;y:number;left:number;top:number;width:number;height:number}> {
    const camera=this.cameras.main,topLeft=camera.getWorldPoint(0,0),bottomRight=camera.getWorldPoint(this.scale.width,this.scale.height);
    const spanX=bottomRight.x-topLeft.x,spanY=bottomRight.y-topLeft.y;
    const bufferFactor=density===2?.08:.3;
    const left=Math.max(0,topLeft.x-spanX*bufferFactor),right=Math.min(this.worldWidth,bottomRight.x+spanX*bufferFactor);
    const top=Math.max(0,topLeft.y-spanY*bufferFactor),bottom=Math.min(this.worldHeight,bottomRight.y+spanY*bufferFactor);
    const firstX=Math.max(0,Math.floor(left/TREE_RASTER_TILE_SIZE)),lastX=Math.max(0,Math.floor(Math.max(0,right-.01)/TREE_RASTER_TILE_SIZE));
    const firstY=Math.max(0,Math.floor(top/TREE_RASTER_TILE_SIZE)),lastY=Math.max(0,Math.floor(Math.max(0,bottom-.01)/TREE_RASTER_TILE_SIZE));
    const tiles:Array<{x:number;y:number;left:number;top:number;width:number;height:number}> = [];
    for(let y=firstY;y<=lastY;y++)for(let x=firstX;x<=lastX;x++){
      const tileLeft=x*TREE_RASTER_TILE_SIZE,tileTop=y*TREE_RASTER_TILE_SIZE;
      tiles.push({x,y,left:tileLeft,top:tileTop,width:Math.min(TREE_RASTER_TILE_SIZE,this.worldWidth-tileLeft),height:Math.min(TREE_RASTER_TILE_SIZE,this.worldHeight-tileTop)});
    }
    return tiles;
  }

  private hydrateTreeRasterTiles(layout: string): void {
    const token=++this.treeRasterHydrationToken;
    this.treeRasterBlobs.clear();
    this.treeRasterPersistentBytes=0;
    loadStoredTreeRasterTiles(layout).then(records=>{
      if(token!==this.treeRasterHydrationToken||layout!==this.treeRasterLayoutKey)return;
      for(const record of records){
        if(record.layout!==layout||record.bytes<=0||!(record.blob instanceof Blob))continue;
        this.treeRasterBlobs.set(record.key,record);
        this.treeRasterPersistentBytes+=record.bytes;
      }
      this.treeRasterStorageReady=true;
      if(this.sys.isActive())this.drawTree(false);
      this.scheduleTreeRasterPrebuild();
    }).catch(()=>{
      if(token!==this.treeRasterHydrationToken)return;
      this.treeRasterStorageReady=true;
      if(this.sys.isActive())this.drawTree(false);
    });
  }

  private cacheTreeRasterCanvas(layout:string,density:number,x:number,y:number,canvas:HTMLCanvasElement,persist:boolean):string {
    const key=this.treeRasterTileKey(layout,density,x,y),textureKey=`tree-tile-${layout}-${density}-${x}-${y}`;
    if(this.textures.exists(textureKey))this.textures.remove(textureKey);
    const texture=this.textures.addCanvas(textureKey,canvas);
    texture?.setFilter(Phaser.Textures.FilterMode.LINEAR);
    if(texture)(texture as Phaser.Textures.CanvasTexture).refresh();
    this.treeRasterCache.set(key,{textureKey,bytes:canvas.width*canvas.height*4,usedAt:++this.treeRasterClock,x,y,density});
    if(persist)this.persistTreeRasterCanvas(layout,density,x,y,canvas);
    return key;
  }

  private persistTreeRasterCanvas(layout:string,density:number,x:number,y:number,canvas:HTMLCanvasElement):void{
    const key=this.treeRasterTileKey(layout,density,x,y);
    if(this.treeRasterBlobs.has(key)||this.pendingTreeRasterWrites.has(key))return;
    const worldWidth=Math.ceil(this.worldWidth),worldHeight=Math.ceil(this.worldHeight);
    this.pendingTreeRasterWrites.add(key);
    canvas.toBlob(blob=>{
      this.pendingTreeRasterWrites.delete(key);
      if(!blob||layout!==this.treeRasterLayoutKey)return;
      const record:StoredTreeRasterTile={key,layout,worldWidth,worldHeight,x,y,density,blob,bytes:blob.size};
      this.treeRasterBlobs.set(key,record);
      this.treeRasterPersistentBytes+=blob.size;
      saveStoredTreeRasterTile(record);
    },'image/webp',.9);
  }

  private restoreTreeRasterTile(record:StoredTreeRasterTile): void {
    if(this.treeRasterCache.has(record.key)||this.pendingTreeRasterRestores.has(record.key))return;
    this.pendingTreeRasterRestores.add(record.key);
    const layout=record.layout;
    createImageBitmap(record.blob).then(bitmap=>{
      if(layout!==this.treeRasterLayoutKey){bitmap.close();return}
      const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
      const context=canvas.getContext('2d');
      if(context)context.drawImage(bitmap,0,0);
      bitmap.close();
      if(context){
        this.cacheTreeRasterCanvas(layout,record.density,record.x,record.y,canvas,false);
        this.treeRasterRestoreCount++;
      }
    }).catch(()=>undefined).finally(()=>{
      this.pendingTreeRasterRestores.delete(record.key);
      if(layout===this.treeRasterLayoutKey&&this.sys.isActive())window.setTimeout(()=>this.drawTree(false),30);
    });
  }

  private prebuildTreeRasterTiles(token:number): void {
    if(this.treeRenderMode!=='tiles'||token!==this.treeRasterPrebuildToken||!this.treeRasterStorageReady||!this.sys.isActive()||!this.logos.length)return;
    if(this.diagnosticMode!=='full'&&this.diagnosticMode!=='tree')return;
    const densities=[1,...(this.worldWidth*2<=8192?[2]:[])];
    const xCount=Math.ceil(this.worldWidth/TREE_RASTER_TILE_SIZE),yCount=Math.ceil(this.worldHeight/TREE_RASTER_TILE_SIZE);
    for(const density of densities)for(let y=0;y<yCount;y++){
      const stripComplete=Array.from({length:xCount},(_,x)=>this.treeRasterTileKey(this.treeRasterLayoutKey,density,x,y))
        .every(key=>this.treeRasterBlobs.has(key)||this.pendingTreeRasterWrites.has(key));
      if(stripComplete)continue;
      this.drawTree(false,true,y*TREE_RASTER_TILE_SIZE,density);
      window.setTimeout(()=>this.prebuildTreeRasterTiles(token),45);
      return;
    }
    const width=Math.ceil(this.worldWidth),height=Math.ceil(this.worldHeight);
    for(const [key,tile] of this.treeRasterBlobs)if(tile.layout!==this.treeRasterLayoutKey||tile.worldWidth!==width||tile.worldHeight!==height)this.treeRasterBlobs.delete(key);
    this.treeRasterPersistentBytes=[...this.treeRasterBlobs.values()].reduce((sum,tile)=>sum+tile.bytes,0);
    pruneStoredTreeRasterTiles(this.treeRasterLayoutKey,width,height);
  }

  private scheduleTreeRasterPrebuild(): void {
    if(this.treeRenderMode!=='tiles')return;
    this.treeRasterPrebuildToken++;
    const token=this.treeRasterPrebuildToken;
    window.clearTimeout(this.treeRasterPrebuildTimer);
    this.treeRasterPrebuildTimer=window.setTimeout(()=>this.prebuildTreeRasterTiles(token),800);
  }

  private showTreeSvg(blob: Blob, signature: string, width: number, height: number, worldX=0, worldY=0): void {
    const image = this.treeSvgImage;
    if (!image) return;
    const nextUrl = URL.createObjectURL(blob);
    const previousUrl = this.treeSvgObjectUrl;
    image.onload = () => {
      this.treeSvgObjectUrl = nextUrl;
      this.treeSvgDisplayWidth = width;
      this.treeSvgDisplayHeight = height;
      this.treeSvgWorldX = worldX;
      this.treeSvgWorldY = worldY;
      this.treeSvgDisplayedSignature = signature;
      image.style.width = `${width}px`;
      image.style.height = `${height}px`;
      image.style.display = 'block';
      if (previousUrl && previousUrl !== nextUrl) URL.revokeObjectURL(previousUrl);
      this.updateTreeSvgViewport();
    };
    image.onerror = () => URL.revokeObjectURL(nextUrl);
    image.src = nextUrl;
  }

  private updateTreeSvgViewport(): void {
    const image = this.treeSvgImage;
    if (!image || !this.cameras?.main || !this.treeSvgDisplayWidth || !this.treeSvgDisplayHeight) return;
    const camera = this.cameras.main, topLeft = camera.getWorldPoint(0, 0), zoom = camera.zoom;
    const transform=`translate3d(${(this.treeSvgWorldX-topLeft.x)*zoom}px,${(this.treeSvgWorldY-topLeft.y)*zoom}px,0) scale(${zoom})`;
    image.style.transform = transform;
    if(this.treeLabelSvg)this.treeLabelSvg.style.transform=`translate3d(${-topLeft.x*zoom}px,${-topLeft.y*zoom}px,0) scale(${zoom})`;
  }

  private ensureTreeSvg(logoLayouts: Array<{logo:TreeLogo;index:number;side:number;attach:{x:number;y:number};width:number;height:number;x:number;y:number}>, tierCount:number, treeWidth:number): void {
    if (this.treeRenderMode === 'tiles' || !this.treeSvgCacheReady) return;
    if(this.treeRenderMode==='svg'&&this.usesFixedStressTreeSvg()){
      const cached=this.treeSvgStored;
      if(!cached)return;
      const signature='fixed-130-tree-v3';
      if(signature===this.treeSvgDisplayedSignature)return;
      this.treeSvgBytes=cached.bytes;
      this.treeSvgBuildMs=0;
      this.showTreeSvg(cached.blob,signature,cached.worldWidth,cached.worldHeight,(this.worldWidth-cached.worldWidth)/2,0);
      return;
    }
    const worker=this.ensureTreeSvgWorker();
    if(!worker)return;
    const width = Math.ceil(this.worldWidth), height = Math.ceil(this.worldHeight);
    const signature = `${this.treeSvgLayoutKey}:${width}x${height}`;
    if (signature === this.treeSvgDisplayedSignature || signature === this.treeSvgRequestSignature) return;
    const cached = this.treeSvgStored;
    if (cached && cached.layout === this.treeSvgLayoutKey && cached.worldWidth === width && cached.worldHeight === height) {
      this.treeSvgBytes = cached.bytes;
      this.treeSvgBuildMs = 0;
      this.showTreeSvg(cached.blob, signature, width, height);
      return;
    }
    const logos = logoLayouts.map(({logo,index,side,attach,width:logoWidth,height:logoHeight,x,y}) => {
      let minX=logo.width,minY=logo.height,maxX=-1,maxY=-1;
      const cells=logo.shapeCells;
      if(cells){
        for(let cell=0;cell<cells.length;cell++)if(cells[cell]){
          const cx=cell%logo.width,cy=Math.floor(cell/logo.width);minX=Math.min(minX,cx);minY=Math.min(minY,cy);maxX=Math.max(maxX,cx);maxY=Math.max(maxY,cy);
        }
      }else{
        for(const cell of logo.productsByCell.keys()){
          const cx=cell%logo.width,cy=Math.floor(cell/logo.width);minX=Math.min(minX,cx);minY=Math.min(minY,cy);maxX=Math.max(maxX,cx);maxY=Math.max(maxY,cy);
        }
      }
      if(maxX<0){minX=0;minY=0;maxX=logo.width-1;maxY=logo.height-1}
      const margin=logo.stress?5:9,stepX=logoWidth/logo.width,stepY=logoHeight/logo.height;
      const left=x-(logoWidth+2*margin*stepX)/2,top=y-(logoHeight+2*margin*stepY)/2;
      const leafLeft=minX-margin,leafRight=maxX+1+margin,leafTop=minY-margin,leafBottom=maxY+1+margin;
      const leafCenterY=(leafTop+leafBottom)/2;
      const edge={x:left+((side<0?leafRight:leafLeft)+margin)*stepX,y:top+(leafCenterY+margin)*stepY};
      return {index,side,attach,edge,name:logo.name,logoX:x,logoY:y,logoWidth,logoHeight,labelX:x,labelY:y-logoHeight/2-30};
    });
    const token=++this.treeSvgToken;
    this.treeSvgRequestSignature=signature;
    worker.postMessage({token,layout:this.treeSvgLayoutKey,width,height,treeWidth,tierCount,mode:this.treeRenderMode==='lines'?'lines':'organic',logos});
  }

  private updateTreeLabelSvg(logoLayouts:Array<{logo:TreeLogo;side:number;width:number;height:number;x:number;y:number}>,width:number,height:number):void{
    const svg=this.treeLabelSvg;
    if(!svg)return;
    const labels=logoLayouts.map(({logo,side,width:logoWidth,height:logoHeight,x,y})=>{
      const labelX=x,labelY=y-logoHeight/2-30;
      const startY=y-logoHeight/2-7,endY=labelY+8;
      const bend=Math.max(14,Math.min(34,Math.abs(endY-startY)*.45));
      const d=`M${x.toFixed(1)} ${startY.toFixed(1)} C${(x+side*bend).toFixed(1)} ${(startY-8).toFixed(1)} ${(x-side*bend).toFixed(1)} ${(endY+8).toFixed(1)} ${labelX.toFixed(1)} ${endY.toFixed(1)}`;
      return `<path d="${d}" fill="none" stroke="#7b8b77" stroke-width="2" stroke-linecap="round" stroke-dasharray="3 7"/><text x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" fill="#294c3e" stroke="#fff" stroke-width="5" stroke-linejoin="round" paint-order="stroke" font-family="Arial,sans-serif" font-size="24" font-weight="700">${escapeXml(logo.name)}</text>`;
    }).join('');
    const signature=`${width}x${height}:${labels}`;
    if(signature===this.treeLabelSvgSignature)return;
    this.treeLabelSvgSignature=signature;
    svg.setAttribute('width',String(width));svg.setAttribute('height',String(height));
    svg.setAttribute('viewBox',`0 0 ${width} ${height}`);
    svg.innerHTML=labels;
    svg.style.display='block';
    this.updateTreeSvgViewport();
  }

  private pruneTreeRasterCache(keep:Set<string>): void {
    for(const [key,entry] of [...this.treeRasterCache])if(!keep.has(key)){
      if(this.textures.exists(entry.textureKey))this.textures.remove(entry.textureKey);
      this.treeRasterCache.delete(key);
    }
  }

  setMosaicFilter(mode:'linear'|'nearest'):void{
    this.mosaicFilterMode=mode==='nearest'?Phaser.Textures.FilterMode.NEAREST:Phaser.Textures.FilterMode.LINEAR;
    for(const id of this.logoTextureSources.keys()){
      const key=`logo-mosaic-${id}`;
      if(this.textures.exists(key))this.textures.get(key).setFilter(this.mosaicFilterMode);
    }
    for(const entry of this.detailTextureCache.values()){
      if(this.textures.exists(entry.textureKey))this.textures.get(entry.textureKey).setFilter(this.mosaicFilterMode);
    }
  }

  getLogoBounds(id: string): { x: number; y: number; width: number; height: number } | undefined {
    return this.positions.get(id);
  }

  private drawTree(resetCamera: boolean, bakeOnly = false, tileTopOverride?: number, tileDensityOverride?: number): void {
    if (!this.sys.isActive() || !this.cameras?.main) return;
    const drawStarted=performance.now();
    this.treeDrawCount++;
    const camera = this.cameras.main;
    const previousZoom = camera.zoom;
    const previousCenter = camera.getWorldPoint(this.scale.width / 2, this.scale.height / 2);
    if(!bakeOnly){
      this.children.removeAll(true);
      this.activeDetailTextureKeys.clear();
      this.activeTreeRasterTextureKeys.clear();
    }
    // Three leaves share each branching tier. New tiers extend the crown upward
    // without turning every logo into another rung on a tall straight pole.
    const tierCount = Math.max(1, Math.ceil(this.logos.length / LOGOS_PER_TIER));
    const treeWidth = 1180;
    const logoWidth = 250;
    const trunkRootY = 700 + (tierCount - 1) * TIER_PITCH;
    const contentWidth = treeWidth + logoWidth + 420;
    const contentHeight = trunkRootY + 310;
    const fitWidth = Math.max(1, this.scale.width - 72);
    const fitHeight = Math.max(1, this.scale.height - 72);
    this.fitZoom = Math.min(this.defaultViewportZoom(), Phaser.Math.Clamp(
      Math.min(fitWidth / (treeWidth + logoWidth + 420), fitHeight / (2.55 * TIER_PITCH)) * 0.94,
      0.018,
      0.95
    ));
    this.worldWidth = Math.max(contentWidth, this.scale.width / this.fitZoom);
    this.worldHeight = Math.max(contentHeight, this.scale.height / this.fitZoom);
    const centerX = this.worldWidth / 2;

    if(this.diagnosticMode==='empty'){
      this.positions.clear();
      this.positionsByY.length=0;
      this.renderWindowTop=0;
      this.renderWindowBottom=this.worldHeight;
      this.renderWindowLeft=0;
      this.renderWindowRight=this.worldWidth;
      camera.setBounds(0,0,this.worldWidth,this.worldHeight);
      if(resetCamera){camera.setZoom(this.defaultViewportZoom());camera.centerOn(centerX,Math.min(600,this.worldHeight/2))}
      else{camera.setZoom(Phaser.Math.Clamp(previousZoom,this.fitZoom,40));camera.centerOn(previousCenter.x,previousCenter.y)}
      this.lastTreeRootY=trunkRootY;
      this.lastTreeRootX=centerX;
      this.lastDrawMs=performance.now()-drawStarted;
      return;
    }

    type Point = { x: number; y: number };
    const cubicPoint = (p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point => {
      const u = 1 - t;
      return {
        x: u*u*u*p0.x + 3*u*u*t*p1.x + 3*u*t*t*p2.x + t*t*t*p3.x,
        y: u*u*u*p0.y + 3*u*u*t*p1.y + 3*u*t*t*p2.y + t*t*t*p3.y
      };
    };
    const sampleCurve = (p0: Point, p1: Point, p2: Point, p3: Point, steps = 56): Array<Point & { t: number }> =>
      Array.from({length: steps + 1}, (_, i) => ({...cubicPoint(p0,p1,p2,p3,i/steps), t:i/steps}));
    let rasterOriginX=0,rasterOriginY=0;
    const drawRibbon = (
      target: Phaser.GameObjects.Graphics,
      points: Array<Point & {t:number}>,
      halfWidth: (t:number) => number,
      color: number,
      offset = 0
    ) => {
      if(!bakeTree)return;
      const left: Phaser.Math.Vector2[] = [], right: Phaser.Math.Vector2[] = [];
      for (let i=0;i<points.length;i++) {
        const before=points[Math.max(0,i-1)], after=points[Math.min(points.length-1,i+1)];
        const dx=after.x-before.x, dy=after.y-before.y, length=Math.max(.001,Math.hypot(dx,dy));
        const nx=-dy/length, ny=dx/length, p=points[i], w=Math.max(.35,halfWidth(p.t)), shift=offset;
        left.push(new Phaser.Math.Vector2(p.x-rasterOriginX+nx*(shift+w),p.y-rasterOriginY+ny*(shift+w)));
        right.push(new Phaser.Math.Vector2(p.x-rasterOriginX+nx*(shift-w),p.y-rasterOriginY+ny*(shift-w)));
      }
      target.fillStyle(color,1).fillPoints([...left,...right.reverse()],true);
    };
    const trunkRoot: Point = {x:centerX+treeWidth*.018,y:trunkRootY};
    const trunkKnots: Point[] = Array.from({length:tierCount+1},(_,depth)=>{
      const bend=.19*Math.sin(depth*1.5)+.045*Math.sin(depth*2.3)+.025*Math.sin(depth*.5);
      return {x:centerX+treeWidth*Phaser.Math.Clamp(bend+(depth===0?.018:0),-.29,.29),y:trunkRoot.y-depth*TIER_PITCH};
    });
    const trunkSegments = trunkKnots.slice(0,-1).map((start,index) => {
      const end=trunkKnots[index+1], before=trunkKnots[Math.max(0,index-1)], after=trunkKnots[Math.min(trunkKnots.length-1,index+2)];
      const c1={x:start.x+(end.x-before.x)*.17,y:start.y+(end.y-before.y)*.17};
      const c2={x:end.x-(after.x-start.x)*.17,y:end.y-(after.y-start.y)*.17};
      return {start,c1,c2,end};
    });
    const trunkAtDepth=(depth:number):Point=>{
      const scaled=Phaser.Math.Clamp(depth/TIER_PITCH,0,Math.max(0,trunkSegments.length-.000001)),index=Math.floor(scaled),local=scaled-index;
      const segment=trunkSegments[index];return cubicPoint(segment.start,segment.c1,segment.c2,segment.end,local);
    };
    this.positions.clear();
    this.positionsByY.length = 0;
    this.worldHeight = Math.max(contentHeight, this.scale.height / this.fitZoom);
    camera.setBounds(0,0,this.worldWidth,this.worldHeight);
    if(resetCamera){
      camera.setZoom(this.defaultViewportZoom());
      const topTier=Math.max(0,tierCount-1),topIndex=Math.max(0,this.logos.length-1);
      const slotOffsets=[-92,34,154];
      const topLogoY=trunkRoot.y-430-topTier*TIER_PITCH+slotOffsets[topIndex%LOGOS_PER_TIER];
      camera.centerOn(centerX,topLogoY+TIER_PITCH*.48);
    }else{
      camera.setZoom(Phaser.Math.Clamp(previousZoom,this.fitZoom,40));
      const rootShift=this.lastTreeRootY===null?0:trunkRoot.y-this.lastTreeRootY;
      const rootShiftX=this.lastTreeRootX===null?0:trunkRoot.x-this.lastTreeRootX;
      camera.centerOn(previousCenter.x+rootShiftX,previousCenter.y+rootShift);
    }
    this.lastTreeRootY=trunkRoot.y;
    this.lastTreeRootX=trunkRoot.x;

    const viewTop=camera.getWorldPoint(0,0).y,viewBottom=camera.getWorldPoint(this.scale.width,this.scale.height).y;
    const viewportSpan=Math.max(1,viewBottom-viewTop);
    const vectorTree=!bakeOnly&&(this.treeRenderMode==='lines'||(this.treeRenderMode==='svg'&&this.usesFixedStressTreeSvg()));
    // Vector tree modes render fixed geometry in a world-space SVG layer, so
    // avoid rebuilding the same branches through Phaser on every viewport draw.
    const drawTreeGeometry=(bakeOnly||this.diagnosticMode==='full'||this.diagnosticMode==='tree')&&!vectorTree;
    const drawLogoImages=!bakeOnly&&(this.diagnosticMode==='full'||this.diagnosticMode==='logos'||this.diagnosticMode==='products');
    const density=tileDensityOverride||this.treeRasterDensity();
    const activeTiles=!bakeOnly&&drawTreeGeometry&&this.treeRenderMode==='tiles'?this.activeTreeRasterTiles(density):[];
    const rows=[...new Set(activeTiles.map(tile=>tile.y))].sort((a,b)=>Math.abs(a*TREE_RASTER_TILE_SIZE+TREE_RASTER_TILE_SIZE/2-(viewTop+viewBottom)/2)-Math.abs(b*TREE_RASTER_TILE_SIZE+TREE_RASTER_TILE_SIZE/2-(viewTop+viewBottom)/2));
    if(!bakeOnly&&drawTreeGeometry)for(const tile of activeTiles){
      const preferred=this.treeRasterTileKey(this.treeRasterLayoutKey,density,tile.x,tile.y);
      const fallback=density===2?this.treeRasterTileKey(this.treeRasterLayoutKey,1,tile.x,tile.y):'';
      const record=this.treeRasterBlobs.get(preferred)||this.treeRasterBlobs.get(fallback);
      if(record&&!this.treeRasterCache.has(record.key))this.restoreTreeRasterTile(record);
    }
    let rowToBake:number|null=tileTopOverride===undefined?null:Math.floor(tileTopOverride/TREE_RASTER_TILE_SIZE);
    if(!bakeOnly&&drawTreeGeometry&&this.treeRenderMode==='tiles'&&this.treeRasterStorageReady){
      rowToBake=rows.find(y=>activeTiles.filter(tile=>tile.y===y).some(tile=>{
        const key=this.treeRasterTileKey(this.treeRasterLayoutKey,density,tile.x,tile.y);
        return !this.treeRasterCache.has(key)&&!this.treeRasterBlobs.has(key)&&!this.pendingTreeRasterWrites.has(key)&&!this.pendingTreeRasterRestores.has(key);
      }))??null;
    }
    if(bakeOnly&&tileTopOverride===undefined)return;
    const renderTop=tileTopOverride===undefined
      ?(rowToBake===null?(rows[0]??Math.floor(((viewTop+viewBottom)/2)/TREE_RASTER_TILE_SIZE))*TREE_RASTER_TILE_SIZE:rowToBake*TREE_RASTER_TILE_SIZE)
      :Math.max(0,Math.floor(tileTopOverride/TREE_RASTER_TILE_SIZE)*TREE_RASTER_TILE_SIZE);
    const renderBottom=Math.min(this.worldHeight,renderTop+TREE_RASTER_TILE_SIZE);
    const displayTopLeft=camera.getWorldPoint(0,0),displayBottomRight=camera.getWorldPoint(this.scale.width,this.scale.height);
    const displaySpanX=displayBottomRight.x-displayTopLeft.x,overlayPadX=displaySpanX*.5,overlayPadY=viewportSpan*.5;
    if(!bakeOnly){
      this.renderWindowTop=this.treeRenderMode!=='tiles'
        ?Math.max(0,viewTop-overlayPadY)
        :activeTiles.length?Math.max(0,Math.min(...activeTiles.map(tile=>tile.top))):0;
      this.renderWindowBottom=this.treeRenderMode!=='tiles'
        ?Math.min(this.worldHeight,viewBottom+overlayPadY)
        :activeTiles.length?Math.min(this.worldHeight,Math.max(...activeTiles.map(tile=>tile.top+tile.height))):this.worldHeight;
      this.renderWindowLeft=this.treeRenderMode!=='tiles'
        ?Math.max(0,displayTopLeft.x-overlayPadX)
        :activeTiles.length?Math.max(0,Math.min(...activeTiles.map(tile=>tile.left))):0;
      this.renderWindowRight=this.treeRenderMode!=='tiles'
        ?Math.min(this.worldWidth,displayBottomRight.x+overlayPadX)
        :activeTiles.length?Math.min(this.worldWidth,Math.max(...activeTiles.map(tile=>tile.left+tile.width))):this.worldWidth;
      this.renderedDetailBand=this.detailBand();
      this.renderedMosaicBand=this.mosaicBand();
      this.renderedTreeRasterDensity=density;
    }
    const rasterWidth=Math.ceil(this.worldWidth),rasterHeight=Math.max(1,Math.ceil(renderBottom-renderTop));
    const textureKey=`tree-strip-${this.treeRasterLayoutKey}-${density}-${Math.floor(renderTop/TREE_RASTER_TILE_SIZE)}-${this.treeRasterClock+1}`;
    const bakeTree=drawTreeGeometry&&(bakeOnly||rowToBake!==null);
    rasterOriginX=0;rasterOriginY=renderTop;
    const inRenderWindow=(y:number,pad=0)=>y+pad>=renderTop&&y-pad<=renderBottom;
    const displayTop=camera.getWorldPoint(0,0).y,displayBottom=camera.getWorldPoint(this.scale.width,this.scale.height).y;
    const displayPadX=this.treeRenderMode!=='tiles'?overlayPadX:displaySpanX*.2;
    const displayPadY=this.treeRenderMode!=='tiles'?overlayPadY:viewportSpan*.2;
    const inDisplayWindow=(y:number,pad=0,x?:number,padX=0)=>y+pad>=displayTop-displayPadY&&y-pad<=displayBottom+displayPadY
      &&(x===undefined||(x+padX>=displayTopLeft.x-displayPadX&&x-padX<=displayBottomRight.x+displayPadX));
    const firstTrunkSegment=Math.max(0,Math.floor((trunkRoot.y-renderBottom-150)/TIER_PITCH)-1);
    const lastTrunkSegment=Math.min(trunkSegments.length-1,Math.ceil((trunkRoot.y-renderTop+150)/TIER_PITCH));
    const visibleTrunkPoints:Array<Point & {t:number}>=[];
    if(bakeTree)for(let index=firstTrunkSegment;index<=lastTrunkSegment;index++){
      const segment=trunkSegments[index];
      for(let step=0;step<=24;step++){
        if(index>firstTrunkSegment&&step===0)continue;
        const local=step/24;
        visibleTrunkPoints.push({...cubicPoint(segment.start,segment.c1,segment.c2,segment.end,local),t:(index+local)/tierCount});
      }
    }

    type LogoLayout={logo:TreeLogo;index:number;side:number;attach:Point;width:number;height:number;x:number;y:number};
    const logoLayouts:LogoLayout[]=this.logos.map((logo,index)=>{
      const tier=Math.floor(index/LOGOS_PER_TIER),slot=index%LOGOS_PER_TIER;
      const tierSide=Math.sin((tier+1)*2.399963229728653)>0?1:-1;
      const side=slot===1?-tierSide:tierSide;
      const slotOffsets=[-92,34,154],reachScales=[.44,.45,.29];
      const rowJitter=Math.sin(index*1.71)*13+Math.sin(index*.43)*7;
      const depth=430+tier*TIER_PITCH-slotOffsets[slot]-rowJitter;
      const attach=trunkAtDepth(depth);
      const width=logoWidth,height=width*(logo.height/logo.width);
      const reachScale=reachScales[slot]*(.9+.1*(.5+.5*Math.sin(tier*1.37+slot)));
      const x=attach.x+side*treeWidth*reachScale;
      const y=attach.y-44+Math.sin(index*1.29)*13;
      const focusWidth=Math.abs(x-attach.x)+width+190,focusHeight=Math.abs(attach.y-y)+height+170;
      this.positions.set(logo.id,{x,y,width,height,focusX:(x+attach.x)/2,focusY:(y+attach.y)/2,focusWidth,focusHeight});
      this.positionsByY.push({id:logo.id,y,top:y-height/2-170,bottom:y+height/2+170});
      return {logo,index,side,attach,width,height,x,y};
    });
    this.positionsByY.sort((a,b)=>a.top-b.top);
    this.ensureTreeSvg(logoLayouts,tierCount,treeWidth);
    if(this.treeLabelsEnabled&&this.treeRenderMode==='svg')this.updateTreeLabelSvg(logoLayouts,this.worldWidth,this.worldHeight);
    const visibleIds=new Set(this.treeRenderMode!=='tiles'?this.displayedLogoIds():this.visibleLogoIds());
    const usedLogoTextureSources=new Set<string>();
    const tree=bakeOnly?this.make.graphics({x:0,y:0},false):this.add.graphics().setDepth(1);

    const drawOrganicCurve = (
      target: Phaser.GameObjects.Graphics,
      p0: Point,p1: Point,p2: Point,p3: Point,
      base: number,tip: number
    ) => {
      if(!bakeTree)return;
      const points=sampleCurve(p0,p1,p2,p3,48);
      drawRibbon(target,points,t=>tip+(base-tip)*Math.pow(1-t,1.2),0x70432f);
      drawRibbon(target,points,t=>Math.max(.3,(tip+(base-tip)*Math.pow(1-t,1.2))*.64),0xa26742);
      drawRibbon(target,points,t=>Math.max(.2,(tip+(base-tip)*Math.pow(1-t,1.2))*.13),0xd39a60,-base*.16);
    };
    const drawLeaf=(x:number,y:number,angle:number,size:number)=>{
      if(!bakeTree)return;
      x-=rasterOriginX;y-=rasterOriginY;
      const origin={x:0,y:0},tip={x:-22,y:-4};
      const upper=sampleCurve(origin,{x:-5,y:-10},{x:-17,y:-14},tip,8);
      const lower=sampleCurve(tip,{x:-18,y:4},{x:-7,y:7},origin,8);
      const points=[...upper,...lower].map(point=>new Phaser.Math.Vector2(
        x+(point.x*Math.cos(angle)-point.y*Math.sin(angle))*size,
        y+(point.x*Math.sin(angle)+point.y*Math.cos(angle))*size
      ));
      const leaf=tree;
      leaf.fillStyle(0x82935f,.9).fillPoints(points,true);
      leaf.lineStyle(1,0x64784c,.82).lineBetween(x,y,x+(-18*Math.cos(angle)+4*Math.sin(angle))*size,y+(-18*Math.sin(angle)-4*Math.cos(angle))*size);
    };
    const drawBird=(x:number,branchY:number,direction:number,index:number)=>{
      if(this.birdSprites.length){
        if(bakeOnly||!inDisplayWindow(branchY,160,x,100))return;
        const spriteIndex=(index*7)%this.birdSprites.length,sprite=this.birdSprites[spriteIndex];
        const scale=116/Math.max(sprite.width,sprite.height);
        this.add.image(x,branchY,sprite.key).setOrigin(.5,1).setDisplaySize(sprite.width*scale,sprite.height*scale)
          .setFlipX(sprite.facesRight!==(direction>0)).setDepth(2.2);
        return;
      }
      if(!bakeTree)return;
      const plumage=[0xf2b705,0xe889b1,0x52a9c2,0x4b4a54,0x70a84a,0x80658d,0xf08a22,0x8d735f][index%8];
      const wing=[0xe48b16,0xd86691,0x3789aa,0x303039,0x438a3b,0x684f7b,0xd85b19,0x685444][index%8];
      const beak=[0xed7b18,0xc84f3c,0xe14a32,0xe0a72d,0xe95e25,0xe58b23,0xd94429,0xd48b32][index%8];
      x-=rasterOriginX;branchY-=rasterOriginY;
      const bird=tree,scale=index%3===0?1.38:index%3===1?1.28:1.32;
      const by=branchY-21*scale,headX=x+direction*12*scale,headY=by-7*scale;
      const pt=(px:number,py:number)=>({x:x+px*scale,y:by+py*scale});
      bird.fillStyle(wing,1).fillTriangle(pt(-13,-4).x,pt(-13,-4).y,pt(-31,-12).x,pt(-31,-12).y,pt(-27,5).x,pt(-27,5).y);
      bird.fillStyle(plumage,1).fillEllipse(x,by,38*scale,27*scale);
      bird.fillStyle(wing,.96).fillEllipse(x-direction*3*scale,by-2*scale,22*scale,12*scale);
      bird.lineStyle(1.4*scale,0xffffff,.45).lineBetween(x-direction*9*scale,by-1*scale,x-direction*1*scale,by+2*scale);
      bird.fillStyle(plumage,1).fillCircle(headX,headY,10.5*scale);
      bird.fillStyle(0xffd02f,1).fillTriangle(headX+direction*8*scale,headY-2*scale,headX+direction*23*scale,headY+1*scale,headX+direction*8*scale,headY+3*scale);
      bird.fillStyle(0xffffff,1).fillCircle(headX+direction*3*scale,headY-3*scale,3.4*scale);
      bird.fillStyle(0x25312d,1).fillCircle(headX+direction*4*scale,headY-3*scale,1.65*scale);
      bird.fillStyle(0xffffff,1).fillCircle(headX+direction*4.5*scale,headY-3.7*scale,.55*scale);
      bird.lineStyle(2*scale,0x49382b,.95);
      bird.lineBetween(x-6*scale,by+10*scale,x-8*scale,branchY-1);
      bird.lineBetween(x+5*scale,by+10*scale,x+7*scale,branchY-1);
      bird.lineStyle(2*scale,0x49382b,.95);
      bird.lineBetween(x-12*scale,branchY-1,x-3*scale,branchY-1);
      bird.lineBetween(x+3*scale,branchY-1,x+12*scale,branchY-1);
    };

    const rootY=trunkRoot.y;
    const roots:[number,number,number,number,number,number,number,number,number,number][]=[
      [0,-4,-.045,.035,-.13,.055,-.29,.04,24,1.1],
      [0,0,-.055,.04,-.105,.07,-.17,.05,13,.7],
      [0,-2,.055,.04,.125,.075,.29,.05,21,1],
      [0,2,.07,.025,.11,.065,.18,.07,9,.55],
      [0,4,-.065,.02,-.15,.035,-.21,.06,7,.45]
    ];
    if(bakeTree&&inRenderWindow(rootY,260))for(const [sx,sy,c1x,c1y,c2x,c2y,ex,ey,base,tip] of roots){
      drawOrganicCurve(tree,
        {x:centerX+sx,y:rootY+sy},
        {x:centerX+treeWidth*c1x,y:rootY+treeWidth*c1y},
        {x:centerX+treeWidth*c2x,y:rootY+treeWidth*c2y},
        {x:centerX+treeWidth*ex,y:rootY+treeWidth*ey},base,tip);
    }

    const firstVisibleTier=Math.max(0,Math.floor((trunkRoot.y-renderBottom-260)/TIER_PITCH)-1);
    const lastVisibleTier=Math.min(tierCount-1,Math.ceil((trunkRoot.y-renderTop+260)/TIER_PITCH)+1);
    if(bakeTree)for(let tier=firstVisibleTier;tier<=lastVisibleTier;tier++){
      const depth=tier*TIER_PITCH+TIER_PITCH*.5,p=trunkAtDepth(depth);
      if(!inRenderWindow(p.y,260))continue;
      const wave=Math.sin(tier*1.71+.4),side=(tier%5===1||tier%7===4)?-1:Math.sign(Math.sin((tier+1)*2.399963229728653))||1;
      const reach=.16+.085*(.5+.5*Math.sin(tier*1.13)),lift=96+54*(.5+.5*Math.sin(tier*1.87));
      const end={x:p.x+side*treeWidth*reach,y:p.y-lift};
      const control1={x:p.x+side*treeWidth*reach*.31,y:p.y-lift*.08};
      const control2={x:end.x-side*treeWidth*.055,y:end.y+lift*.12};
      drawOrganicCurve(tree,p,
        control1,control2,end,11+Math.max(0,Math.sin(tier*.83))*2,.65);
      if(tier%3===1){
        const node=cubicPoint(p,control1,control2,end,.67);
        const splitSide=wave>.2?-side:side;
        const splitEnd={x:node.x+splitSide*treeWidth*(.038+.02*Math.abs(wave)),y:node.y-(68+28*Math.abs(wave))};
        drawOrganicCurve(tree,node,
          {x:node.x+splitSide*treeWidth*.014,y:node.y-12},
          {x:splitEnd.x-splitSide*treeWidth*.01,y:splitEnd.y+12},splitEnd,4.2,.3);
        if(tier%6===1)drawLeaf(splitEnd.x,splitEnd.y,splitSide<0?-0.55:Math.PI-0.55,.58);
      }
      if(tier%4===0){
        const opposite=-side,twig={x:p.x+opposite*treeWidth*(.075+.025*Math.sin(tier*1.4)),y:p.y-42-18*Math.cos(tier*1.2)};
        drawOrganicCurve(tree,p,
          {x:p.x+opposite*treeWidth*.025,y:p.y-7},
          {x:twig.x-opposite*treeWidth*.02,y:twig.y+16},twig,5.4,.4);
      }
    }

    drawRibbon(tree,visibleTrunkPoints,t=>9+34*Math.pow(1-t,.82)+7*Math.exp(-Math.pow(t/.085,2)),0x70432f);
    drawRibbon(tree,visibleTrunkPoints,t=>(9+34*Math.pow(1-t,.82)+7*Math.exp(-Math.pow(t/.085,2)))*.72,0xa56840);
    drawRibbon(tree,visibleTrunkPoints,t=>Math.max(.8,(9+34*Math.pow(1-t,.82))*.12),0xd79a5b,-12);

    const bark=tree;
    drawRibbon(bark,visibleTrunkPoints,t=>Math.max(.5,(9+34*Math.pow(1-t,.82))*.035),0xd79a5b,-18);
    drawRibbon(bark,visibleTrunkPoints,t=>Math.max(.5,(9+34*Math.pow(1-t,.82))*.027),0xe3b277,17);

    logoLayouts.forEach(({logo,index,side,attach,width,height,x,y}) => {
      const logoOnScreen=visibleIds.has(logo.id);
      const branchCenterX=(attach.x+x)/2,branchCenterY=(attach.y+y)/2;
      const branchPadX=Math.abs(x-attach.x)/2+width/2+260,branchPad=Math.abs(attach.y-y)/2+height/2+260;
      const branchInRenderWindow=this.treeRenderMode==='tiles'&&inRenderWindow(branchCenterY,branchPad);
      const branchInDisplayWindow=inDisplayWindow(branchCenterY,branchPad,branchCenterX,branchPadX);
      if(vectorTree&&this.birdSprites.length&&branchInDisplayWindow&&index%2===1){
        let minCellX=logo.width,minCellY=logo.height,maxCellX=-1,maxCellY=-1;
        if(logo.shapeCells){
          for(let cell=0;cell<logo.shapeCells.length;cell++)if(logo.shapeCells[cell]){
            const cellX=cell%logo.width,cellY=Math.floor(cell/logo.width);
            minCellX=Math.min(minCellX,cellX);minCellY=Math.min(minCellY,cellY);maxCellX=Math.max(maxCellX,cellX);maxCellY=Math.max(maxCellY,cellY);
          }
        }else for(const cell of logo.productsByCell.keys()){
          const cellX=cell%logo.width,cellY=Math.floor(cell/logo.width);
          minCellX=Math.min(minCellX,cellX);minCellY=Math.min(minCellY,cellY);maxCellX=Math.max(maxCellX,cellX);maxCellY=Math.max(maxCellY,cellY);
        }
        if(maxCellX>=0){
          const margin=logo.stress?5:9,stepX=width/logo.width,stepY=height/logo.height;
          const leafLeft=minCellX-margin,leafRight=maxCellX+1+margin,leafTop=minCellY-margin,leafBottom=maxCellY+1+margin;
          const leafCenterY=(leafTop+leafBottom)/2,left=x-width/2,top=y-height/2;
          const edge={x:left+((side<0?leafRight:leafLeft)+margin)*stepX,y:top+(leafCenterY+margin)*stepY};
          const span=Math.abs(edge.x-attach.x),p1={x:attach.x+side*span*.30,y:attach.y-20},p2={x:edge.x-side*span*.28,y:edge.y-22};
          const perch=cubicPoint(attach,p1,p2,edge,.31);
          drawBird(perch.x,perch.y,side,index);
        }
      }
      if(this.treeLabelsEnabled&&logoOnScreen)this.enableTreeLabelHitZone(logo,x,y,width,height);
      if(!drawTreeGeometry){
        if(!drawLogoImages||!logoOnScreen)return;
        const band=this.productDetailActive()?2:this.mosaicBand();
        const useDetail=band>=2&&!!logo.detailImage;
        const useIntermediate=band>=1&&!!logo.intermediateImage;
        if(this.isFocusedProductLogo(logo))this.callbacks.requestMosaicMapping(logo.id);
        const displaySource=useDetail?logo.detailImage!:useIntermediate?logo.intermediateImage!:logo.mosaicImage;
        const sourceId=`${logo.id}|${useDetail?'detail':useIntermediate?'intermediate':'overview'}`;
        usedLogoTextureSources.add(sourceId);
        const textureKey=`logo-mosaic-${sourceId}`;
        if(!this.textures.exists(textureKey)||this.logoTextureSources.get(sourceId)!==displaySource){
          if(this.textures.exists(textureKey))this.textures.remove(textureKey);
          const isImage=displaySource instanceof HTMLImageElement;
          const texture=isImage?this.textures.addImage(textureKey,displaySource):this.textures.addCanvas(textureKey,displaySource as HTMLCanvasElement);
          texture?.setFilter(this.mosaicFilterMode);
          if(!isImage)(texture as Phaser.Textures.CanvasTexture|null)?.refresh();
          this.logoTextureSources.set(sourceId,displaySource);
        }
        const image=this.add.image(x,y,textureKey).setDisplaySize(width,height).setDepth(3);
        if(this.isFocusedProductLogo(logo)){
          this.enableProductInteractions(image,logo,x,y,width,height,displaySource);
          if(!this.treeLabelsEnabled)this.enableBrandGalleryHitZone(logo,x,y,width,height,false);
        }else if(!this.treeLabelsEnabled){
          this.enableBrandGalleryHitZone(logo,x,y,width,height,true);
        }
        return;
      }
      if(!logoOnScreen&&!branchInRenderWindow&&!branchInDisplayWindow)return;
      if(this.treeRenderMode!=='tiles'&&!logoOnScreen){
        if(branchInDisplayWindow&&index%2===1){
          let minCellX=logo.width,minCellY=logo.height,maxCellX=-1,maxCellY=-1;
          if(logo.shapeCells){
            for(let cell=0;cell<logo.shapeCells.length;cell++)if(logo.shapeCells[cell]){
              const cellX=cell%logo.width,cellY=Math.floor(cell/logo.width);
              minCellX=Math.min(minCellX,cellX);minCellY=Math.min(minCellY,cellY);maxCellX=Math.max(maxCellX,cellX);maxCellY=Math.max(maxCellY,cellY);
            }
          }else for(const cell of logo.productsByCell.keys()){
            const cellX=cell%logo.width,cellY=Math.floor(cell/logo.width);
            minCellX=Math.min(minCellX,cellX);minCellY=Math.min(minCellY,cellY);maxCellX=Math.max(maxCellX,cellX);maxCellY=Math.max(maxCellY,cellY);
          }
          if(maxCellX>=0){
            const margin=logo.stress?5:9,stepX=width/logo.width,stepY=height/logo.height;
            const leafLeft=minCellX-margin,leafRight=maxCellX+1+margin,leafTop=minCellY-margin,leafBottom=maxCellY+1+margin;
            const leafCenterY=(leafTop+leafBottom)/2,left=x-width/2,top=y-height/2;
            const edge={x:left+((side<0?leafRight:leafLeft)+margin)*stepX,y:top+(leafCenterY+margin)*stepY};
            const span=Math.abs(edge.x-attach.x),p1={x:attach.x+side*span*.30,y:attach.y-20},p2={x:edge.x-side*span*.28,y:edge.y-22};
            const perch=cubicPoint(attach,p1,p2,edge,.31);
            drawBird(perch.x,perch.y,side,index);
          }
        }
        return;
      }
      const occupiedCells=logo.shapeCells
        ? new Set(Array.from(logo.shapeCells,(occupied,cell)=>occupied?cell:-1).filter(cell=>cell>=0))
        : new Set(logo.productsByCell.keys());
      if(!occupiedCells.size)return;
      // Branch slots are measured upward from the root, so adding a logo
      // extends the crown while the existing logo branches keep their order.
      const attachY = attach.y;
      const stepX = width / logo.width, stepY = height / logo.height, marginCells = logo.stress ? 5 : 9;
      const key = (cx: number, cy: number) => cx + ':' + cy;
      const occupied = new Set<string>(), distance = new Map<string, number>();
      for (const cell of occupiedCells) {
        const cx = cell % logo.width, cy = Math.floor(cell / logo.width);
        occupied.add(key(cx, cy));
        for (let oy=-marginCells; oy<=marginCells; oy++) for (let ox=-marginCells; ox<=marginCells; ox++) {
          const d = Math.hypot(ox, oy);
          if (d > marginCells + 0.5) continue;
          const k = key(cx+ox, cy+oy), prev = distance.get(k);
          if (prev === undefined || d < prev) distance.set(k, d);
        }
      }
      const has=(cx:number,cy:number)=>distance.has(key(cx,cy));
      const haloWidth=width+2*marginCells*stepX, haloHeight=height+2*marginCells*stepY;
      const left=x-haloWidth/2, top=y-haloHeight/2;
      const cellBounds = [...occupiedCells].map(cell => ({
        x: cell % logo.width,
        y: Math.floor(cell / logo.width)
      }));
      const minCellX = Math.min(...cellBounds.map(point => point.x));
      const maxCellX = Math.max(...cellBounds.map(point => point.x)) + 1;
      const minCellY = Math.min(...cellBounds.map(point => point.y));
      const maxCellY = Math.max(...cellBounds.map(point => point.y)) + 1;
      const leafLeft = minCellX - marginCells;
      const leafRight = maxCellX + marginCells;
      const leafTop = minCellY - marginCells;
      const leafBottom = maxCellY + marginCells;
      const leafCx = (leafLeft + leafRight) / 2, leafCy = (leafTop + leafBottom) / 2;
      const leafW = leafRight - leafLeft, leafH = leafBottom - leafTop;
      const leafPoints: Array<{ x: number; y: number }> = [];
      const ellipseSteps = 120;
      for (let i = 0; i < ellipseSteps; i++) {
        const angle = Math.PI * 2 * i / ellipseSteps;
        leafPoints.push({
          x: leafCx + Math.cos(angle) * leafW / 2,
          y: leafCy + Math.sin(angle) * leafH / 2
        });
      }
      const leafPolygon = new Phaser.Geom.Polygon(leafPoints);
      const toWorld=(point:{x:number;y:number})=>({x:left+(point.x+marginCells)*stepX,y:top+(point.y+marginCells)*stepY});
      // The branch reaches the inward edge of the white logo socket.
      const branchEdge = toWorld({x:side < 0 ? leafRight : leafLeft,y:leafCy});
      const branchSpan=Math.abs(branchEdge.x-attach.x);
      const branchP1={x:attach.x+side*branchSpan*.30,y:attachY-20};
      const branchP2={x:branchEdge.x-side*branchSpan*.28,y:branchEdge.y-22};
      drawOrganicCurve(tree,attach,branchP1,branchP2,branchEdge,14,1);
      if(index%2===1){
        const perch=cubicPoint(attach,branchP1,branchP2,branchEdge,.31);
        drawBird(perch.x,perch.y,side,index);
      }
      const forkStart=cubicPoint(attach,branchP1,branchP2,branchEdge,.55);
      const forkLift=74+22*(.5+.5*Math.sin(index*1.93));
      const forkTip={x:forkStart.x+side*treeWidth*.075,y:forkStart.y-forkLift};
      const forkP1={x:forkStart.x+side*treeWidth*.035,y:forkStart.y-30};
      const forkP2={x:forkTip.x-side*treeWidth*.018,y:forkTip.y+19};
      drawOrganicCurve(tree,forkStart,forkP1,forkP2,forkTip,7.8,.55);
      const forkNode=cubicPoint(forkStart,forkP1,forkP2,forkTip,.64);
      const splitTip={x:forkNode.x+side*treeWidth*.045,y:forkNode.y-(44+18*(.5+.5*Math.sin(index*1.23)))};
      if(index%2===0){
        drawOrganicCurve(tree,forkNode,
          {x:forkNode.x+side*treeWidth*.025,y:forkNode.y-17},
          {x:splitTip.x-side*treeWidth*.012,y:splitTip.y+12},splitTip,4.4,.3);
      }
      const lowerStart=cubicPoint(attach,branchP1,branchP2,branchEdge,.24);
      const lowerTip={x:lowerStart.x-side*treeWidth*.05,y:lowerStart.y-(42+12*(.5+.5*Math.sin(index*2.31)))};
      drawOrganicCurve(tree,lowerStart,
        {x:lowerStart.x-side*treeWidth*.022,y:lowerStart.y-10},
        {x:lowerTip.x+side*treeWidth*.016,y:lowerTip.y+12},lowerTip,4.8,.35);
      if(index%3===0)drawLeaf(forkTip.x,forkTip.y,side<0?-0.45:Math.PI-0.45,.95);
      if(index%4===2)drawLeaf(lowerTip.x,lowerTip.y,side<0?-0.38:Math.PI-0.38,.72);
      if(!drawLogoImages||!logoOnScreen)return;
      const band=this.productDetailActive()?2:this.mosaicBand();
      const useDetail=band>=2&&!!logo.detailImage;
      const useIntermediate=band>=1&&!!logo.intermediateImage;
      const displaySource=useDetail?logo.detailImage!:useIntermediate?logo.intermediateImage!:logo.mosaicImage;
      const sourceId=`${logo.id}|${useDetail?'detail':useIntermediate?'intermediate':'overview'}`;
      usedLogoTextureSources.add(sourceId);
      const textureKey = `logo-mosaic-${sourceId}`;
      if(!this.textures.exists(textureKey)||this.logoTextureSources.get(sourceId)!==displaySource){
        if(this.textures.exists(textureKey))this.textures.remove(textureKey);
        const isImage=displaySource instanceof HTMLImageElement;
        const texture=isImage
          ? this.textures.addImage(textureKey,displaySource)
          : this.textures.addCanvas(textureKey,displaySource as HTMLCanvasElement);
        texture?.setFilter(this.mosaicFilterMode);
        if(!isImage)(texture as Phaser.Textures.CanvasTexture|null)?.refresh();
        this.logoTextureSources.set(sourceId,displaySource);
      }
      if(this.focusedLogoId===logo.id&&!this.isFocusedProductLogo(logo)){
        const focusWidth=width+42,focusHeight=height+34,focusX=x-focusWidth/2,focusY=y-focusHeight/2;
        const frame=this.add.graphics().setDepth(4);
        drawDashedCornerMarks(frame,focusX,focusY,focusWidth,focusHeight);
        const focusZone=this.add.zone(x,y,focusWidth,focusHeight).setDepth(4.1).setInteractive();
        focusZone.on('pointerup',()=>{if(!this.dragMoved)this.clearFocusForClick(logo.id)});
      }
      const focusWidth=Math.abs(branchEdge.x-attach.x)+width+2*marginCells*stepX;
      const focusHeight=Math.abs(branchEdge.y-attachY)+height+2*marginCells*stepY;
      this.positions.set(logo.id,{
        x,y,width,height,
        focusX:(attach.x+branchEdge.x)/2,
        focusY:(attachY+branchEdge.y)/2,
        focusWidth,
        focusHeight
      });
      const minX=-marginCells-1,minY=-marginCells-1,maxX=logo.width+marginCells,maxY=logo.height+marginCells;
      const exterior=new Set<string>(),queue:Array<[number,number]>=[];
      const enqueue=(cx:number,cy:number)=>{const k=key(cx,cy);if(cx<minX||cx>maxX||cy<minY||cy>maxY||occupied.has(k)||exterior.has(k))return;exterior.add(k);queue.push([cx,cy])};
      for(let cx=minX;cx<=maxX;cx++){enqueue(cx,minY);enqueue(cx,maxY)}
      for(let cy=minY;cy<=maxY;cy++){enqueue(minX,cy);enqueue(maxX,cy)}
      for(let q=0;q<queue.length;q++){const [cx,cy]=queue[q];enqueue(cx-1,cy);enqueue(cx+1,cy);enqueue(cx,cy-1);enqueue(cx,cy+1)}
      const ring=this.add.zone(x,y,haloWidth,haloHeight), area=new Phaser.Geom.Rectangle(0,0,haloWidth,haloHeight);
      const isInRing=(shape:Phaser.Geom.Rectangle,lx:number,ly:number)=>{if(!Phaser.Geom.Rectangle.Contains(shape,lx,ly))return false;
        const cx=Math.floor(lx/stepX)-marginCells,cy=Math.floor(ly/stepY)-marginCells,k=key(cx,cy),d=distance.get(k);
        return d!==undefined&&d>1.5&&exterior.has(k)&&!occupied.has(k)&&Phaser.Geom.Polygon.Contains(leafPolygon,lx/stepX-marginCells,ly/stepY-marginCells)};
      if(!this.treeLabelsEnabled){
        ring.setInteractive(area,isInRing);
        ring.on('pointerover',(pointer:Phaser.Input.Pointer)=>{const w=this.cameras.main.getWorldPoint(pointer.x,pointer.y);this.callbacks.hover(logo,w.x,w.y,this.cameras.main.zoom,pointer,'ring')});
        ring.on('pointermove',(pointer:Phaser.Input.Pointer)=>{const w=this.cameras.main.getWorldPoint(pointer.x,pointer.y);this.callbacks.hover(logo,w.x,w.y,this.cameras.main.zoom,pointer,'ring')});
        ring.on('pointerout',()=>this.callbacks.leave());
        ring.on('pointerup',(pointer:Phaser.Input.Pointer)=>{if(this.dragMoved)return;this.clearFocusForClick(logo.id);const w=this.cameras.main.getWorldPoint(pointer.x,pointer.y);this.callbacks.activate(logo,w.x,w.y,this.cameras.main.zoom,'ring')});
      }
      const image=this.add.image(x,y,textureKey).setDisplaySize(width,height).setDepth(3);
      if(this.isFocusedProductLogo(logo)){
        this.enableProductInteractions(image,logo,x,y,width,height,displaySource);
        if(!this.treeLabelsEnabled)this.enableBrandGalleryHitZone(logo,x,y,width,height,false);
      }else if(!this.treeLabelsEnabled){
        this.enableBrandGalleryHitZone(logo,x,y,width,height,true);
      }

    });

    if(!bakeOnly)for(const [sourceId] of this.logoTextureSources){
      if(!usedLogoTextureSources.has(sourceId)){
        const key=`logo-mosaic-${sourceId}`;
        if(this.textures.exists(key))this.textures.remove(key);
        this.logoTextureSources.delete(sourceId);
      }
    }
    // Tree geometry is baked once into fixed world-space strips, then saved as
    // individually addressable WebP tiles. Logo layers remain separate images.
    if(bakeTree){
      const bakeStarted=performance.now();
      tree.setScale(density).generateTexture(textureKey,rasterWidth*density,rasterHeight*density);
      this.treeRasterBakeCount++;
      this.lastRasterBakeMs=performance.now()-bakeStarted;
      const strip=this.textures.get(textureKey).getSourceImage();
      const source=strip instanceof HTMLCanvasElement?strip:null;
      const tileY=Math.floor(renderTop/TREE_RASTER_TILE_SIZE);
      const activeTileXs=new Set(activeTiles.filter(tile=>tile.y===tileY).map(tile=>tile.x));
      if(source)for(let x=0;x<Math.ceil(this.worldWidth/TREE_RASTER_TILE_SIZE);x++){
        const worldX=x*TREE_RASTER_TILE_SIZE,worldTileWidth=Math.min(TREE_RASTER_TILE_SIZE,this.worldWidth-worldX);
        const canvas=document.createElement('canvas');
        canvas.width=Math.max(1,Math.ceil(worldTileWidth*density));
        canvas.height=Math.max(1,Math.ceil(rasterHeight*density));
        const context=canvas.getContext('2d');
        if(!context)continue;
        context.drawImage(source,worldX*density,0,canvas.width,canvas.height,0,0,canvas.width,canvas.height);
        if(!bakeOnly&&activeTileXs.has(x))this.cacheTreeRasterCanvas(this.treeRasterLayoutKey,density,x,tileY,canvas,true);
        else this.persistTreeRasterCanvas(this.treeRasterLayoutKey,density,x,tileY,canvas);
      }
      if(this.textures.exists(textureKey))this.textures.remove(textureKey);
    }
    tree.destroy();
    if(bakeOnly){this.lastDrawMs=performance.now()-drawStarted;return}
    const keepTreeKeys=new Set<string>();
    if(drawTreeGeometry)for(const tile of activeTiles){
      let entry=this.treeRasterCache.get(this.treeRasterTileKey(this.treeRasterLayoutKey,density,tile.x,tile.y));
      if(!entry&&density===2)entry=this.treeRasterCache.get(this.treeRasterTileKey(this.treeRasterLayoutKey,1,tile.x,tile.y));
      if(!entry||!this.textures.exists(entry.textureKey))continue;
      entry.usedAt=++this.treeRasterClock;
      if(!(bakeTree&&rowToBake===tile.y&&entry.density===density))this.treeRasterCacheHitCount++;
      keepTreeKeys.add(this.treeRasterTileKey(this.treeRasterLayoutKey,entry.density,tile.x,tile.y));
      this.activeTreeRasterTextureKeys.add(entry.textureKey);
      this.add.image(tile.left+tile.width/2,tile.top+tile.height/2,entry.textureKey)
        .setDisplaySize(tile.width,tile.height).setDepth(1);
    }
    this.pruneTreeRasterCache(keepTreeKeys);
    this.scheduleTreeRasterPrebuild();
    this.evictDetailTextures();
    this.lastVisibleLogoSignature=`${this.visibleLogoSignature()}#${this.visibleChunkSignature()}#${this.visibleDetailSignature()}`;
    this.lastDrawMs=performance.now()-drawStarted;
  }
}
