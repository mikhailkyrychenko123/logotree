import Phaser from 'phaser';
import { TreeScene, type ThirdLayerMode, type TreeDiagnosticMode, type TreeLogo, type TreeProduct, type TreeRenderMode } from './game';
import { createStressLogoCanvases, STRESS_LOGO_TOTAL } from './stress-logos';
import './style.css';

type Palette = { key: string; colors: number[][] };
type Candidate = { key: string; rgb: [number,number,number]; lab: [number,number,number]; swatches?:Array<{rgb:[number,number,number];lab:[number,number,number];weight:number}>; product?: TreeProduct; bitmap?: ImageBitmap; failed?: boolean };
type LogoRecord = { id:string; name:string; canvas:HTMLCanvasElement; stress?:boolean; galleryPreview?:string; tree?:TreeLogo; candidates?:Candidate[]; stats?:{candidate:number;tiles:number;delta:number;repeat:number;ms:number} };
type EncodedMosaic = { image?:HTMLImageElement; blob?:Blob };
type MosaicBuild = { tree:TreeLogo; stats:NonNullable<LogoRecord['stats']>; saved:Promise<boolean> };
type StoredProduct = Omit<TreeProduct,'bitmap'>;
type MosaicMapping = {version:number;width:number;height:number;cellSize:number;tileGapRatio:number;tileRotationSeed:number;randomTileRotation:boolean;tileTintColors:string;tileTintAlpha:string;products:StoredProduct[];cells:Array<[number,number]>;stats:NonNullable<LogoRecord['stats']>};
type ServerMosaicItem = {id:string;layers:Record<'overview'|'intermediate'|'detail',{url:string;bytes:number}>;mappingUrl?:string};
type ServerMosaicLayer = 'overview'|'intermediate'|'detail';
type ServerMosaicState = {wantedLayer?:ServerMosaicLayer;currentLayer?:ServerMosaicLayer;currentImage?:HTMLImageElement;loadingLayer?:ServerMosaicLayer;retained:boolean;wantsProducts:boolean;mapping?:MosaicMapping;mappingPromise?:Promise<void>};
const $ = <T extends HTMLElement>(id:string) => document.getElementById(id) as T;
const diagnosticParams=new URLSearchParams(location.search);
const diagnosticEnabled=diagnosticParams.has('diag');
const diagnosticValue=diagnosticParams.get('diag');
const diagnosticMode:TreeDiagnosticMode=diagnosticValue==='empty'||diagnosticValue==='tree'||diagnosticValue==='logos'||diagnosticValue==='products'?diagnosticValue:'full';
const thirdLayerMode:ThirdLayerMode=diagnosticParams.get('layer3')==='products'?'products':'webp';
const requestedTreeMode=diagnosticParams.get('tree');
const treeRenderMode:TreeRenderMode=requestedTreeMode==='svg'||requestedTreeMode==='lines'?requestedTreeMode:'tiles';
const treeLabelsEnabled=treeRenderMode==='lines'||(treeRenderMode==='svg'&&diagnosticParams.get('labels')==='1');
const disableTreeBirdSprites=diagnosticParams.get('birds')==='off';
const localMosaicBuild=diagnosticParams.get('mosaics')==='local';
function numericParam(name:string,min:number,max:number,step:number){const raw=diagnosticParams.get(name);if(raw===null)return;const value=Number(raw);if(!Number.isFinite(value))return;return min+Math.round((Math.max(min,Math.min(max,value))-min)/step)*step}
const initialCandidateLimit=numericParam('candidateLimit',100,1000,50);
const initialTileSize=numericParam('tileSize',8,24,1);
const requestedHoverMode=diagnosticParams.get('hover');
const initialHoverMode: 'default'|'threshold'|'off'=requestedHoverMode==='default'||requestedHoverMode==='off'||requestedHoverMode==='threshold'?requestedHoverMode:'threshold';
const productZoomParam=diagnosticParams.get('productsFromZoom');
const requestedProductZoom=productZoomParam===null?undefined:Number(productZoomParam);
const productZoomStart=diagnosticMode!=='empty'&&diagnosticMode!=='tree'&&thirdLayerMode==='products'&&requestedProductZoom!==undefined&&Number.isFinite(requestedProductZoom)?Math.max(.1,Math.min(40,requestedProductZoom)):undefined;
const focusedProductMode=productZoomStart!==undefined;
const directLocalStressStartup=localMosaicBuild&&diagnosticParams.get('stress')==='1';
const directServerStressStartup=diagnosticParams.get('mosaics')==='server'&&diagnosticParams.get('stress')==='1'&&location.hostname==='logotree.basturma.kiev.ua';
const state:{palettes:Palette[];logos:LogoRecord[];candidates:Candidate[];all:Candidate[];loaded:number;started:number;busy:boolean;scene?:TreeScene;game?:Phaser.Game;tooltipTimer:number;tooltipProduct?:{logoId:string;product:TreeProduct}}={palettes:[],logos:[],candidates:[],all:[],loaded:0,started:performance.now(),busy:false,tooltipTimer:0};
const colorCache=new Map<string,[number,number,number]>();
const assetCache=new Map<string,{product:TreeProduct;bitmap?:ImageBitmap;failed?:boolean;retryAt?:number}>();
const ASSET_CACHE_MAX_BYTES=96*1024*1024;
const ASSET_CACHE_MAX_ENTRIES=1200;
const PRODUCT_TILE_BITMAP_SIZE=80;
let retuneTimer=0;
let rebuildQueued=false;
let rebuildNeedsNewCandidates=false;
let backgroundUpdating=false;
const lazyLogoQueue:string[]=[];
const lazyLogoQueued=new Set<string>();
const lazyLogoFailed=new Set<string>();
const pendingBrandGalleryIds=new Set<string>();
let lazyLogoWorker=false;
let lazyLogoStage=0;
let retainedLogoIds=new Set<string>();
let searchResultLimit=10;
let galleryLimit=10;
let productTileHoverMode:'default'|'threshold'|'off'=initialHoverMode;
const fmt=(n:number)=>new Intl.NumberFormat('en-US').format(n);
const exportStressMosaics=new URLSearchParams(location.search).get('exportMosaics')==='1';
const testMosaicServer=location.hostname==='logotree.basturma.kiev.ua';
const mapMissingProductMappings=testMosaicServer&&!localMosaicBuild&&new URLSearchParams(location.search).get('mapMissing')==='1';
const useProgressiveServerMosaics=testMosaicServer&&!exportStressMosaics&&!localMosaicBuild;
const pendingMosaicSaves=new Set<Promise<boolean>>();
let serverMosaicManifestPromise:Promise<Map<string,ServerMosaicItem>>|undefined;
const serverMosaicStates=new Map<string,ServerMosaicState>();
const serverLayerQueue=new Map<string,ServerMosaicLayer>();
let serverLayerWorker=false;
let serverSceneRefreshTimer=0;
let pendingServerReleaseTimer=0;
const pendingServerReleases=new Set<string>();
let serverLayerBand=0;
let serverProductDetailDemand=false;
const serverProductDetailKeys=new Set<string>();
const localProductAssetKeys=new Set<string>();
const productBitmapQueue=new Map<string,TreeProduct>();
const productBitmapWarming=new Set<string>();
const productThumbnailResolved=new Set<string>();
const productBitmapRetryCounts=new Map<string,number>();
const productBitmapRetryTimers=new Map<string,number>();
const MAX_PRODUCT_BITMAP_ATTEMPTS=4;
let productThumbnailLookupQueue:Promise<void>=Promise.resolve();
let productBitmapWorker=false;
let productLoadLogoId:string|undefined;
const productLoadProducts=new Map<string,TreeProduct>();
let productLoadDismissTimer=0;
let productLoadError:string|undefined;
function refreshDiagnosticStats(){
  if(!diagnosticEnabled)return;
  const panel=$<HTMLDivElement>('diagStats');
  const images=new Set<HTMLImageElement>();
  for(const saved of serverMosaicStates.values())if(saved.currentImage?.complete&&saved.currentImage.naturalWidth>0)images.add(saved.currentImage);
  const serverImageBytes=[...images].reduce((sum,image)=>sum+image.naturalWidth*image.naturalHeight*4,0);
  const bitmapEntries=[...assetCache.values()].filter(entry=>entry.bitmap);
  const productBitmapBytes=bitmapEntries.reduce((sum,entry)=>sum+(entry.bitmap?.width||0)*(entry.bitmap?.height||0)*4,0);
  const mappings=[...serverMosaicStates.values()].filter(saved=>saved.mapping);
  const mappedProducts=mappings.reduce((sum,saved)=>sum+(saved.mapping?.products.length||0),0);
  const mappedCells=mappings.reduce((sum,saved)=>sum+(saved.mapping?.cells.length||0),0);
  const retained=[...serverMosaicStates.values()].filter(saved=>saved.retained).length;
  const loading=[...serverMosaicStates.values()].filter(saved=>saved.loadingLayer).length;
  const focusedProductLoaded=[...productLoadProducts.values()].filter(product=>product.bitmap||assetCache.get(product.key)?.bitmap).length;
  const focusedProductFailed=[...productLoadProducts.values()].filter(product=>assetCache.get(product.key)?.retryAt===Number.POSITIVE_INFINITY).length;
  const residentCells=state.logos.reduce((sum,logo)=>sum+(logo.tree?.productsByCell.size||0),0);
  const scene=state.scene?.getDiagnosticStats();
  const mb=(bytes:number)=>(bytes/1024/1024).toFixed(1);
  const heap=(performance as Performance&{memory?:{usedJSHeapSize:number;jsHeapSizeLimit:number}}).memory;
  panel.textContent=[
    `mode ${scene?.mode||diagnosticMode} · tree ${scene?.treeRenderer||treeRenderMode} · layer3 ${scene?.thirdLayer||thirdLayerMode}`,
    `fine tune ${($('candidateLimit') as HTMLInputElement).value} photo candidates · ${($('tileSize') as HTMLInputElement).value} px cells · product tiles ${PRODUCT_TILE_BITMAP_SIZE} px · mosaics ${localMosaicBuild?'generated in browser':'server cache'}`,
    `server WebP ${images.size} / ${retained} retained · ~${mb(serverImageBytes)} MiB decoded · ${pendingServerReleases.size} pending release · ${loading} loading · ${serverLayerQueue.size} queued · states ${serverMosaicStates.size}`,
    `product bitmaps ${bitmapEntries.filter(entry=>entry.bitmap).length} · ~${mb(productBitmapBytes)} MiB · ${productBitmapQueue.size} queued · ${bitmapEntries.filter(entry=>entry.failed).length} failed · focused ${focusedProductLoaded}/${productLoadProducts.size} (${focusedProductFailed} unavailable) | local mosaics ${lazyLogoQueue.length} queued · ${lazyLogoWorker?'working':'idle'} · ${retainedLogoIds.size} retained · ${lazyLogoFailed.size} failed`,
    `mappings ${mappings.length} retained · ${fmt(mappedProducts)} products / ${fmt(mappedCells)} cells · scene cells ${fmt(residentCells)}`,
    `tree draw ${scene?.treeDrawCount??0} · raster bake ${scene?.treeRasterBakeCount??0} · last ${scene?.lastDrawMs?.toFixed(1)??'0.0'} ms / bake ${scene?.lastRasterBakeMs?.toFixed(1)??'0.0'} ms`,
    `tree SVG ${scene?.treeSvgReady?'ready':'building'} · ${(scene?.treeSvgBytes??0).toLocaleString()} bytes · worker ${(scene?.treeSvgBuildMs??0).toFixed(1)} ms`,
    `JS heap ${heap?`${mb(heap.usedJSHeapSize)} / ${mb(heap.jsHeapSizeLimit)} MiB`:'unavailable'}`,
    `Phaser textures ${scene?.phaserTextures??'—'} · tree tiles ${scene?.activeRasterCount??0} active / ${scene?.rasterCount??0} cached · ~${mb(scene?.rasterBytes||0)} MiB GPU · ${scene?.rasterPersistentCount??0} WebP / ~${mb(scene?.rasterPersistentBytes||0)} MiB saved · hits ${scene?.rasterCacheHitCount??0} · restores ${scene?.rasterRestoreCount??0} · logos ${scene?.logoImageCount??0} / ~${mb(scene?.logoImageBytes||0)} MiB · detail ${scene?.detailTextureCount??0} / ~${mb(scene?.detailBytes||0)} MiB`
  ].join(' | ');
}
function isProductAssetWanted(key:string){
  return !useProgressiveServerMosaics||serverProductDetailKeys.has(key)||localProductAssetKeys.has(key)
    ||state.candidates.some(candidate=>candidate.key===key)
    ||state.logos.some(record=>record.candidates?.some(candidate=>candidate.key===key));
}
function syncServerProductDemand(){
  if(!useProgressiveServerMosaics)return;
  serverProductDetailKeys.clear();
  localProductAssetKeys.clear();
  for(const candidate of state.candidates)localProductAssetKeys.add(candidate.key);
  for(const record of state.logos)for(const candidate of record.candidates||[])localProductAssetKeys.add(candidate.key);
  for(const [id,saved] of serverMosaicStates){
    if(!saved.retained||!saved.wantsProducts||!saved.mapping)continue;
    for(const product of saved.mapping.products)serverProductDetailKeys.add(product.key);
  }
  for(const key of productBitmapQueue.keys())if(!isProductAssetWanted(key))productBitmapQueue.delete(key);
  // Keep successful bitmaps warm while the user zooms away and back. The LRU
  // cache still enforces the memory limit; only detach them from inactive logos.
  for(const record of state.logos)for(const product of record.tree?.productsByCell.values()||[]){
    if(!isProductAssetWanted(product.key))product.bitmap=undefined;
  }
}
function trimAssetCache(extraProtected:Iterable<string>=[],retainedIds:ReadonlySet<string>=retainedLogoIds){
  const protectedKeys=new Set(extraProtected);
  for(const candidate of state.candidates)if(candidate.bitmap)protectedKeys.add(candidate.key);
  for(const record of state.logos){
    if(!retainedIds.has(record.id))continue;
    for(const candidate of record.candidates||[])if(candidate.bitmap)protectedKeys.add(candidate.key);
    if(record.tree&&!record.tree.placeholder)for(const product of record.tree.productsByCell.values())if(product.bitmap)protectedKeys.add(product.key);
  }
  let bytes=0;for(const entry of assetCache.values())if(entry.bitmap)bytes+=entry.bitmap.width*entry.bitmap.height*4;
  if(bytes<=ASSET_CACHE_MAX_BYTES&&assetCache.size<=ASSET_CACHE_MAX_ENTRIES)return;
  for(const [key,entry] of assetCache){
    if(bytes<=ASSET_CACHE_MAX_BYTES&&assetCache.size<=ASSET_CACHE_MAX_ENTRIES)break;
    if(protectedKeys.has(key))continue;
    assetCache.delete(key);
    if(entry.bitmap){bytes-=entry.bitmap.width*entry.bitmap.height*4;entry.product.bitmap=undefined;entry.bitmap.close()}
  }
}
async function requestServerProductThumbnails(products:TreeProduct[]){
  const task=productThumbnailLookupQueue.then(async()=>{
    const pending=[...new Map(products.filter(product=>!productThumbnailResolved.has(product.key)).map(product=>[product.key,product])).values()];
    for(let start=0;start<pending.length;start+=1000){
      const batch=pending.slice(start,start+1000);
      try{
        const response=await fetch('/api/products/thumbnails',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({keys:batch.map(product=>product.key)})});
        if(!response.ok)throw new Error(`Product thumbnail lookup failed (${response.status})`);
        const payload=await response.json() as {items?:Array<{key:string;url?:string}>};
        const urls=new Map((payload.items||[]).filter(item=>item.url).map(item=>[item.key,item.url!]));
        for(const product of batch){
          const localUrl=urls.get(product.key);
          if(localUrl){if(!product.sourceImageUrl)product.sourceImageUrl=product.imageUrl;product.imageUrl=localUrl;productThumbnailResolved.add(product.key)}
        }
      }catch(error){
        console.warn('Could not resolve cached product thumbnails; trying feed images',error);
      }
    }
  });
  productThumbnailLookupQueue=task.catch(()=>{});
  await task;
}
function refreshProductLoadStatus(){
  const row=$<HTMLDivElement>('productLoadStatus'),spinner=$<HTMLSpanElement>('productLoadSpinner'),label=$('productLoadLabel'),count=$('productLoadCount'),bar=$<HTMLProgressElement>('productLoadProgress');
  if(!productLoadLogoId){row.hidden=true;return}
  row.hidden=false;
  if(productLoadError){spinner.hidden=true;label.textContent=productLoadError;count.textContent='Could not load the product map';bar.removeAttribute('value');return}
  const products=[...productLoadProducts.values()],total=products.length;
  if(!total){spinner.hidden=false;label.textContent='Loading product images';count.textContent='Waiting for the product map…';bar.removeAttribute('value');return}
  let loaded=0,failed=0,retrying=0;
  for(const product of products){
    const entry=assetCache.get(product.key);
    if(product.bitmap||entry?.bitmap)loaded++;
    else if(entry?.failed&&(entry.retryAt||0)===Number.POSITIVE_INFINITY)failed++;
    else if(entry?.failed)retrying++;
  }
  const percent=Math.floor(loaded/total*100),pending=total-loaded-failed;
  bar.value=percent;
  spinner.hidden=pending===0;
  if(pending>0){label.textContent=`Loading product images · ${percent}%`;count.textContent=`${loaded}/${total} loaded · ${retrying} retrying`}
  else if(failed>0){label.textContent=`Product images · ${percent}% · ${failed} unavailable`;count.textContent=`${loaded}/${total} loaded · retries exhausted`}
  else{label.textContent='Product images loaded · 100%';count.textContent=`${loaded}/${total} loaded`}
}
function setProductLoadTarget(logoId:string,products?:TreeProduct[]){
  window.clearTimeout(productLoadDismissTimer);productLoadDismissTimer=0;
  if(productLoadLogoId!==logoId){productLoadLogoId=logoId;productLoadProducts.clear();productLoadError=undefined}
  if(products?.length)productLoadError=undefined;
  if(products)for(const product of products)productLoadProducts.set(product.key,product);
  if(products&&!products.length)productLoadError='No products in this logo map';
  refreshProductLoadStatus();
}
function scheduleProductLoadStatusDismiss(){
  window.clearTimeout(productLoadDismissTimer);
  productLoadDismissTimer=window.setTimeout(()=>{
    productLoadDismissTimer=0;
    if(serverProductDetailDemand)return;
    productLoadLogoId=undefined;productLoadProducts.clear();productLoadError=undefined;refreshProductLoadStatus();
  },260);
}
function noteProductBitmapsChanged(products:TreeProduct[]){
  const keys=new Set(products.filter(product=>product.bitmap).map(product=>product.key));
  if(!keys.size)return;
  for(const record of state.logos){
    const tree=record.tree;if(!tree?.productsByCell.size)continue;
    for(const product of tree.productsByCell.values())if(keys.has(product.key)){tree.productBitmapRevision=(tree.productBitmapRevision||0)+1;break}
  }
}
async function loadProductBitmap(product:TreeProduct){
  let lastError:unknown;
  for(let attempt=0;attempt<3;attempt++){
    const urls=[...new Set([product.imageUrl,product.sourceImageUrl].filter((url):url is string=>!!url))];
    for(const url of urls){
      try{
        const response=await fetch(url,{...(url.startsWith('/')?{credentials:'same-origin'}:{mode:'cors' as RequestMode,credentials:'omit' as RequestCredentials})});
        if(!response.ok){lastError=new Error(`Product image unavailable (${response.status})`);continue}
        const bitmap=await decodeProductBitmap(await response.blob());
        productThumbnailResolved.add(product.key);
        if(isProductAssetWanted(product.key))product.bitmap=bitmap;
        assetCache.set(product.key,{product,bitmap});return;
      }catch(error){lastError=error}
    }
    if(attempt<2)await new Promise(resolve=>window.setTimeout(resolve,150*(attempt+1)));
  }
  if(isProductAssetWanted(product.key)){console.warn(`Could not load product image ${product.id}`,lastError);assetCache.set(product.key,{product,failed:true,retryAt:performance.now()+3000})}
}
async function decodeProductBitmap(blob:Blob):Promise<ImageBitmap>{
  try{
    return await createImageBitmap(blob,{resizeWidth:PRODUCT_TILE_BITMAP_SIZE,resizeHeight:PRODUCT_TILE_BITMAP_SIZE,resizeQuality:'high'});
  }catch{
    const original=await createImageBitmap(blob);
    const canvas=document.createElement('canvas');canvas.width=PRODUCT_TILE_BITMAP_SIZE;canvas.height=PRODUCT_TILE_BITMAP_SIZE;
    const context=canvas.getContext('2d');if(!context){original.close();throw new Error('2D canvas is unavailable')}
    context.imageSmoothingEnabled=true;context.imageSmoothingQuality='high';context.drawImage(original,0,0,PRODUCT_TILE_BITMAP_SIZE,PRODUCT_TILE_BITMAP_SIZE);
    original.close();return createImageBitmap(canvas);
  }
}
function requestProductBitmaps(products:TreeProduct[]){
  const pending:TreeProduct[]=[],restored:TreeProduct[]=[];
  for(const product of products){
    if(!isProductAssetWanted(product.key))continue;
    if(product.bitmap)continue;
    const cached=assetCache.get(product.key);
    if(cached?.bitmap){assetCache.delete(product.key);assetCache.set(product.key,cached);product.bitmap=cached.bitmap;restored.push(product);continue}
    if(cached?.failed&&(cached.retryAt||0)>performance.now())continue;
    if(cached?.failed)assetCache.delete(product.key);
    if(productBitmapQueue.has(product.key)||productBitmapWarming.has(product.key))continue;
    productBitmapWarming.add(product.key);pending.push(product);
  }
  if(restored.length){noteProductBitmapsChanged(restored);scheduleServerSceneRefresh()}
  refreshProductLoadStatus();
  if(!pending.length)return;
  void requestServerProductThumbnails(pending).finally(()=>{
    for(const product of pending){
      productBitmapWarming.delete(product.key);
      if(isProductAssetWanted(product.key)&&!product.bitmap&&!assetCache.get(product.key)?.bitmap)productBitmapQueue.set(product.key,product);
    }
    if(!productBitmapWorker&&productBitmapQueue.size)void processProductBitmapQueue();
    refreshProductLoadStatus();
  });
}
function scheduleProductBitmapRetry(product:TreeProduct,entry:{product:TreeProduct;bitmap?:ImageBitmap;failed?:boolean;retryAt?:number}){
  const attempts=(productBitmapRetryCounts.get(product.key)||0)+1;
  productBitmapRetryCounts.set(product.key,attempts);
  if(attempts>=MAX_PRODUCT_BITMAP_ATTEMPTS){entry.retryAt=Number.POSITIVE_INFINITY;console.warn(`Product image retries exhausted for ${product.id}`);return}
  const delay=600*2**(attempts-1);
  entry.retryAt=performance.now()+delay;
  productThumbnailResolved.delete(product.key);
  const oldTimer=productBitmapRetryTimers.get(product.key);if(oldTimer)window.clearTimeout(oldTimer);
  productBitmapRetryTimers.set(product.key,window.setTimeout(()=>{
    productBitmapRetryTimers.delete(product.key);
    if(isProductAssetWanted(product.key))requestProductBitmaps([product]);
    else refreshProductLoadStatus();
  },delay+40));
}
async function processProductBitmapQueue(){
  if(productBitmapWorker)return;
  productBitmapWorker=true;
  try{
    while(productBitmapQueue.size){
      const batch=[...productBitmapQueue.values()].slice(0,6);
      for(const product of batch)productBitmapQueue.delete(product.key);
      await Promise.all(batch.map(loadProductBitmap));
      const loaded=batch.filter(product=>product.bitmap);
      if(loaded.length){
        for(const product of loaded){productBitmapRetryCounts.delete(product.key);const timer=productBitmapRetryTimers.get(product.key);if(timer)window.clearTimeout(timer);productBitmapRetryTimers.delete(product.key)}
        noteProductBitmapsChanged(loaded);
      }
      for(const product of batch){const entry=assetCache.get(product.key);if(entry?.failed&&isProductAssetWanted(product.key))scheduleProductBitmapRetry(product,entry)}
      scheduleServerSceneRefresh();
      refreshProductLoadStatus();
      trimAssetCache();
    }
  }finally{productBitmapWorker=false;if(productBitmapQueue.size)void processProductBitmapQueue()}
}
function rgbLab(rgb:[number,number,number]):[number,number,number]{const k=rgb.join(',');const old=colorCache.get(k);if(old)return old;const lin=rgb.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});let x=(lin[0]*.4124+lin[1]*.3576+lin[2]*.1805)/.95047,y=lin[0]*.2126+lin[1]*.7152+lin[2]*.0722,z=(lin[0]*.0193+lin[1]*.1192+lin[2]*.9505)/1.08883;const f=(v:number)=>v>.008856?Math.cbrt(v):7.787*v+16/116;const L=116*f(y)-16,a=500*(f(x)-f(y)),b=200*(f(y)-f(z));const out:[number,number,number]=[L,a,b];colorCache.set(k,out);return out}
const dist=(a:[number,number,number],b:[number,number,number])=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
function setStatus(msg:string,ok=true){$('statusText').textContent=msg;$('statusDot').style.background=ok?'#79a977':'#d88b62'}
function canvasPreviewData(canvas:HTMLCanvasElement,maxSize:number,quality=.92){const scale=Math.min(1,maxSize/Math.max(canvas.width,canvas.height));const out=document.createElement('canvas');out.width=Math.max(1,Math.round(canvas.width*scale));out.height=Math.max(1,Math.round(canvas.height*scale));out.getContext('2d')!.drawImage(canvas,0,0,out.width,out.height);return out.toDataURL('image/webp',quality)}
const OVERVIEW_PIXELS_PER_CELL=6;
const INTERMEDIATE_PIXELS_PER_CELL=10;
const DETAIL_PIXELS_PER_CELL=24;
function makeMosaicLayer(source:HTMLCanvasElement,cols:number,rows:number,cell:number){
  const canvas=document.createElement('canvas');canvas.width=cols*cell;canvas.height=rows*cell;
  const context=canvas.getContext('2d')!;context.imageSmoothingEnabled=true;context.imageSmoothingQuality='high';
  context.drawImage(source,0,0,canvas.width,canvas.height);
  // Keep the product-photo mosaic recognizable at both overview scales.
  context.globalCompositeOperation='source-atop';context.fillStyle='rgba(255,255,255,.2)';
  const line=Math.max(.6,cell*.12);
  for(let x=1;x<cols;x++)context.fillRect(x*cell-line/2,0,line,canvas.height);
  for(let y=1;y<rows;y++)context.fillRect(0,y*cell-line/2,canvas.width,line);
  context.globalCompositeOperation='source-over';
  return canvas;
}
async function encodeMosaicWebp(canvas:HTMLCanvasElement,quality=.9,decodeImage=true):Promise<EncodedMosaic>{
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',quality));
  if(!blob||blob.type!=='image/webp')return{};
  if(!decodeImage)return{blob};
  const url=URL.createObjectURL(blob),image=new Image();image.decoding='async';image.src=url;
  try{await image.decode();return{image,blob}}catch{return{blob}}finally{URL.revokeObjectURL(url)}
}
function bytesToBase64(bytes:Uint8Array){let binary='';for(let start=0;start<bytes.length;start+=0x8000)binary+=String.fromCharCode(...bytes.subarray(start,start+0x8000));return btoa(binary)}
function base64ToBytes(value:string){const binary=atob(value);const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return bytes}
function makeMosaicMapping(tree:TreeLogo,stats:NonNullable<LogoRecord['stats']>):MosaicMapping{
  const productIndex=new Map<string,number>(),products:StoredProduct[]=[],cells:Array<[number,number]>=[];
  for(const [cell,product] of tree.productsByCell){let index=productIndex.get(product.key);if(index===undefined){index=products.length;productIndex.set(product.key,index);const {bitmap:_bitmap,...stored}=product;products.push(stored)}cells.push([cell,index])}
  return{version:1,width:tree.width,height:tree.height,cellSize:tree.cellSize,tileGapRatio:tree.tileGapRatio||0,tileRotationSeed:tree.tileRotationSeed||0,randomTileRotation:!!tree.randomTileRotation,tileTintColors:bytesToBase64(tree.tileTintColors||new Uint8Array()),tileTintAlpha:bytesToBase64(tree.tileTintAlpha||new Uint8Array()),products,cells,stats};
}
async function saveMosaicWebps(id:string,images:{overview?:Blob;intermediate?:Blob;detail?:Blob},tree:TreeLogo,stats:NonNullable<LogoRecord['stats']>):Promise<boolean>{
  if(!testMosaicServer||localMosaicBuild)return true;
  if(!images.overview||!images.intermediate||!images.detail||!/^[A-Za-z0-9_-]{1,100}$/.test(id))return false;
  try{
    await Promise.all((['overview','intermediate','detail'] as const).map(async layer=>{
      const response=await fetch(`/api/test-mosaics/${encodeURIComponent(id)}/${layer}.webp`,{method:'POST',headers:{'Content-Type':'image/webp'},body:images[layer]});
      if(!response.ok)throw new Error(`${layer} WebP save failed (${response.status})`);
      await response.json();
    }));
    return await saveMosaicMapping(id,tree,stats);
  }catch(error){console.warn(`Could not save WebP mosaics for ${id}`,error);return false}
}
async function saveMosaicMapping(id:string,tree:TreeLogo,stats:NonNullable<LogoRecord['stats']>):Promise<boolean>{
  if(!testMosaicServer||localMosaicBuild)return true;
  if(!/^[A-Za-z0-9_-]{1,100}$/.test(id))return false;
  try{
    const response=await fetch(`/api/test-mosaics/${encodeURIComponent(id)}/mapping.json`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(makeMosaicMapping(tree,stats))});
    if(!response.ok)throw new Error(`Mosaic mapping save failed (${response.status})`);
    return true;
  }catch(error){console.warn(`Could not save product mapping for ${id}`,error);return false}
}
async function getServerMosaicManifest(){
  if(!testMosaicServer)return new Map<string,ServerMosaicItem>();
  if(!serverMosaicManifestPromise)serverMosaicManifestPromise=fetch('/api/test-mosaics/manifest',{cache:'no-store'}).then(async response=>{if(!response.ok)throw new Error(`Mosaic manifest unavailable (${response.status})`);const payload=await response.json() as {items?:ServerMosaicItem[]};return new Map((payload.items||[]).map(item=>[item.id,item]))});
  return serverMosaicManifestPromise;
}
function loadServerImage(url:string){return new Promise<HTMLImageElement>((resolve,reject)=>{const image=new Image();image.decoding='async';image.onload=()=>resolve(image);image.onerror=()=>reject(new Error('Saved mosaic image failed to load'));image.src=url+(url.includes('?')?'&':'?')+'v=1'})}
function getServerMosaicState(id:string){let saved=serverMosaicStates.get(id);if(!saved){saved={retained:false,wantsProducts:false};serverMosaicStates.set(id,saved)}return saved}
function scheduleServerSceneRefresh(){if(serverSceneRefreshTimer)return;serverSceneRefreshTimer=window.setTimeout(()=>{serverSceneRefreshTimer=0;state.scene?.setLogos(sceneLogos())},60)}
function applyServerMosaicMapping(record:LogoRecord,mapping:MosaicMapping){
  if(!record.tree)return;
  const bitmaps=new Map<string,ImageBitmap>();
  for(const candidate of state.candidates)if(candidate.bitmap)bitmaps.set(candidate.key,candidate.bitmap);
  for(const [key,entry] of assetCache)if(entry.bitmap)bitmaps.set(key,entry.bitmap);
  const products=mapping.products.map(product=>{
    const treeProduct=product as TreeProduct;
    treeProduct.bitmap=bitmaps.get(product.key);
    return treeProduct;
  });
  const productsByCell=new Map<number,TreeProduct>();
  for(const [cell,index] of mapping.cells){const product=products[index];if(product&&cell>=0&&cell<mapping.width*mapping.height)productsByCell.set(cell,product)}
  record.tree={...record.tree,cellSize:mapping.cellSize,productsByCell,width:mapping.width,height:mapping.height,shapeCells:undefined,tileGapRatio:mapping.tileGapRatio,tileRotationSeed:mapping.tileRotationSeed,randomTileRotation:mapping.randomTileRotation,tileTintColors:base64ToBytes(mapping.tileTintColors),tileTintAlpha:base64ToBytes(mapping.tileTintAlpha)};
  record.stats=mapping.stats;
}
function requestServerMosaicMapping(id:string){
  if(!useProgressiveServerMosaics)return;
  const saved=getServerMosaicState(id);if(saved.mapping||saved.mappingPromise)return;
  saved.mappingPromise=(async()=>{
    const item=(await getServerMosaicManifest()).get(id);if(!item?.mappingUrl)throw new Error('Product map URL is missing');
    const response=await fetch(item.mappingUrl,{cache:'force-cache'});if(!response.ok)throw new Error(`Saved mosaic mapping unavailable (${response.status})`);
    const mapping=await response.json() as MosaicMapping;
    if(mapping.version!==1||mapping.width<1||mapping.height<1||!Array.isArray(mapping.products)||!Array.isArray(mapping.cells)||mapping.products.length>1000||mapping.cells.length>mapping.width*mapping.height)throw new Error('Product map format is invalid');
    if(!saved.retained)return;
    saved.mapping=mapping;
    syncServerProductDemand();
    // A focused product logo is small enough to load as one bounded batch on
    // desktop and mobile. This keeps every detail chunk available after a pan.
    if(focusedProductMode&&saved.wantsProducts){
      const products=mapping.products as TreeProduct[];
      setProductLoadTarget(id,products);
      requestProductBitmaps(products);
    }
    const record=state.logos.find(logo=>logo.id===id);if(record){applyServerMosaicMapping(record,mapping);scheduleServerSceneRefresh();showPendingBrandGallery(id)}
  })().catch(error=>{console.warn(`Saved mosaic mapping unavailable for ${id}`,error);if(focusedProductMode&&saved.wantsProducts&&productLoadLogoId===id){productLoadError='Product map unavailable';refreshProductLoadStatus()}}).finally(()=>{saved.mappingPromise=undefined});
}
function requestServerMosaicAssets(ids:string[],band:number,requestProducts:boolean){
  if(!useProgressiveServerMosaics)return;
  serverLayerBand=band;serverProductDetailDemand=requestProducts;
  if(focusedProductMode&&requestProducts){
    window.clearTimeout(productLoadDismissTimer);productLoadDismissTimer=0;
    const id=ids[0],saved=id?getServerMosaicState(id):undefined;
    if(id){setProductLoadTarget(id,saved?.mapping?.products as TreeProduct[]|undefined);if(saved?.mapping)requestProductBitmaps(saved.mapping.products as TreeProduct[])}
  }else scheduleProductLoadStatusDismiss();
  const layer:ServerMosaicLayer=band>=2?'detail':band>=1?'intermediate':'overview';
  for(const id of ids){
    const saved=getServerMosaicState(id);saved.retained=true;saved.wantedLayer=layer;saved.wantsProducts=requestProducts;pendingServerReleases.delete(id);
    if(saved.currentLayer!==layer&&!saved.loadingLayer)serverLayerQueue.set(id,layer);
    if(focusedProductMode&&requestProducts&&saved.mapping){setProductLoadTarget(id,saved.mapping.products as TreeProduct[]);requestProductBitmaps(saved.mapping.products as TreeProduct[])}
  }
  syncServerProductDemand();
  if(serverLayerQueue.size&&!serverLayerWorker)void processServerLayerQueue();
}
async function loadQueuedServerLayer(id:string,layer:ServerMosaicLayer){
  const saved=getServerMosaicState(id);if(!saved.retained||saved.wantedLayer!==layer||saved.currentLayer===layer||saved.loadingLayer)return;
  saved.loadingLayer=layer;let image:HTMLImageElement|undefined;
  try{
    const item=(await getServerMosaicManifest()).get(id);if(!item?.layers?.[layer])return;
    image=await loadServerImage(item.layers[layer].url);
    if(!saved.retained||saved.wantedLayer!==layer){image.removeAttribute('src');return}
    const record=state.logos.find(logo=>logo.id===id);if(!record?.tree){image.removeAttribute('src');return}
    const pixelsPerCell=layer==='overview'?OVERVIEW_PIXELS_PER_CELL:layer==='intermediate'?INTERMEDIATE_PIXELS_PER_CELL:DETAIL_PIXELS_PER_CELL;
    saved.currentImage=image;saved.currentLayer=layer;
    record.tree.mosaicImage=image;record.tree.intermediateImage=image;record.tree.detailImage=image;
    record.tree.width=Math.max(1,Math.round(image.naturalWidth/pixelsPerCell));record.tree.height=Math.max(1,Math.round(image.naturalHeight/pixelsPerCell));record.tree.placeholder=false;
    scheduleServerSceneRefresh();showPendingBrandGallery(id);
  }catch(error){if(image)image.removeAttribute('src');console.warn(`Saved ${layer} image unavailable for ${id}`,error)}
  finally{
    saved.loadingLayer=undefined;
    if(saved.retained&&saved.wantedLayer&&saved.wantedLayer!==layer&&saved.currentLayer!==saved.wantedLayer)serverLayerQueue.set(id,saved.wantedLayer);
  }
}
async function processServerLayerQueue(){
  if(serverLayerWorker)return;serverLayerWorker=true;
  try{
    while(serverLayerQueue.size){
      const batch=[...serverLayerQueue.entries()].slice(0,4);for(const [id] of batch)serverLayerQueue.delete(id);
      await Promise.all(batch.map(([id,layer])=>loadQueuedServerLayer(id,layer)));
    }
  }finally{serverLayerWorker=false;if(serverLayerQueue.size)void processServerLayerQueue()}
}
function showProcessing(title:string,detail:string,inline=false){const overlay=$('loadingOverlay');overlay.classList.toggle('inline',inline);overlay.classList.remove('hidden');overlay.querySelector('strong')!.textContent=title;$('loadingText').textContent=detail}
function hideProcessing(){const overlay=$('loadingOverlay');overlay.classList.add('hidden');overlay.classList.remove('inline')}
function toast(msg:string){const e=$('toast');e.textContent=msg;e.classList.add('show');window.setTimeout(()=>e.classList.remove('show'),2600)}
function showModal(id:string){const e=$(id);e.classList.add('open');e.setAttribute('aria-hidden','false')}
function hideModal(id:string){const e=$(id);e.classList.remove('open');e.setAttribute('aria-hidden','true')}
function focusLogoById(id:string,writeLink=true){
  if(!state.logos.some(logo=>logo.id===id))return false;
  state.scene?.focusLogo(id);
  if(writeLink){const url=new URL(location.href);url.searchParams.set('l',id);history.replaceState(null,'',url)}
  $('gameHost').scrollIntoView({block:'nearest',behavior:'smooth'});
  return true;
}
function focusLogoFromUrl(){
  const url=new URL(location.href),id=url.searchParams.get('l')||url.searchParams.get('logo');
  if(!id)return false;
  if(focusLogoById(id,false))return true;
  setStatus(`Logo ID “${id}” was not found in the current tree`,false);
  return false;
}
function renderSearchResults(){
  const input=$<HTMLInputElement>('searchInput'),wrap=$('searchResults'),query=input.value.trim().toLocaleLowerCase();
  wrap.replaceChildren();
  const found=state.logos.filter(logo=>!query||logo.name.toLocaleLowerCase().includes(query));
  const page=found.slice(0,searchResultLimit);
  for(const logo of page){
    const button=document.createElement('button');button.type='button';button.className='search-result';
    button.innerHTML='<img alt="" src="'+escapeHtml(logo.galleryPreview||(logo.galleryPreview=canvasPreviewData(logo.canvas,72)))+'"><span>'+escapeHtml(logo.name)+'</span>';
    button.setAttribute('aria-label','Focus logo '+logo.name);
    button.onpointerdown=event=>event.preventDefault();
    button.onclick=()=>{focusLogoById(logo.id);wrap.classList.remove('open');input.value=logo.name;input.setAttribute('aria-expanded','false')};
    wrap.append(button);
  }
  if(found.length>page.length){
    const more=document.createElement('button');more.type='button';more.className='search-more';more.textContent='Show more';
    more.onpointerdown=event=>event.preventDefault();more.onclick=()=>{searchResultLimit+=10;renderSearchResults()};wrap.append(more);
  }
  wrap.classList.toggle('open',document.activeElement===input||!!query);
  input.setAttribute('aria-expanded',String(wrap.classList.contains('open')));
}
function trimLogoCanvas(source:HTMLCanvasElement):HTMLCanvasElement{
  const scale=Math.min(1,1400/Math.max(source.width,source.height));
  const width=Math.max(1,Math.round(source.width*scale)),height=Math.max(1,Math.round(source.height*scale));
  const sample=document.createElement('canvas');sample.width=width;sample.height=height;
  const context=sample.getContext('2d',{willReadFrequently:true})!;context.drawImage(source,0,0,width,height);
  const pixels=context.getImageData(0,0,width,height).data,total=width*height;
  const cornerIndices=[0,width-1,(height-1)*width,total-1];
  const corners=cornerIndices.map(index=>{const p=index*4;return{r:pixels[p],g:pixels[p+1],b:pixels[p+2],a:pixels[p+3]}});
  const opaqueCorners=corners.filter(corner=>corner.a>=180);
  const colorDistance=(a:{r:number;g:number;b:number},b:{r:number;g:number;b:number})=>Math.hypot(a.r-b.r,a.g-b.g,a.b-b.b);
  const cornerGroups=opaqueCorners.map(seed=>opaqueCorners.filter(corner=>colorDistance(seed,corner)<=72)).sort((a,b)=>b.length-a.length);
  const dominantCorners=cornerGroups[0]?.length>=2?cornerGroups[0]:[];
  const backgroundColor=dominantCorners.length?{
    r:dominantCorners.reduce((sum,corner)=>sum+corner.r,0)/dominantCorners.length,
    g:dominantCorners.reduce((sum,corner)=>sum+corner.g,0)/dominantCorners.length,
    b:dominantCorners.reduce((sum,corner)=>sum+corner.b,0)/dominantCorners.length
  }:undefined;
  const hasLightBackground=corners.filter(corner=>corner.a>=180&&corner.r>=210&&corner.g>=210&&corner.b>=210).length>=2;
  const possibleBackground=new Uint8Array(total),background=new Uint8Array(total),queue=new Int32Array(total);
  for(let i=0;i<total;i++){
    const p=i*4,r=pixels[p],g=pixels[p+1],b=pixels[p+2];
    const nearCornerColor=backgroundColor&&Math.hypot(r-backgroundColor.r,g-backgroundColor.g,b-backgroundColor.b)<=58;
    const nearWhite=hasLightBackground&&r>=210&&g>=210&&b>=210;
    if(pixels[p+3]<=52||nearCornerColor||nearWhite)possibleBackground[i]=1;
  }
  let start=0,end=0;
  const addBackground=(index:number)=>{if(possibleBackground[index]&&!background[index]){background[index]=1;queue[end++]=index}};
  for(let x=0;x<width;x++){addBackground(x);addBackground((height-1)*width+x)}
  for(let y=0;y<height;y++){addBackground(y*width);addBackground(y*width+width-1)}
  while(start<end){const index=queue[start++],x=index%width,y=Math.floor(index/width);if(x>0)addBackground(index-1);if(x<width-1)addBackground(index+1);if(y>0)addBackground(index-width);if(y<height-1)addBackground(index+width)}
  let minX=width,minY=height,maxX=-1,maxY=-1;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(!background[y*width+x]){minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y)}
  if(maxX<minX||maxY<minY)return source;
  const padX=Math.max(2,Math.ceil((maxX-minX+1)*.025)),padY=Math.max(2,Math.ceil((maxY-minY+1)*.025));
  const left=Math.max(0,Math.floor((minX-padX)/scale)),top=Math.max(0,Math.floor((minY-padY)/scale));
  const right=Math.min(source.width,Math.ceil((maxX+padX+1)/scale)),bottom=Math.min(source.height,Math.ceil((maxY+padY+1)/scale));
  if(left===0&&top===0&&right===source.width&&bottom===source.height)return source;
  const cropped=document.createElement('canvas');cropped.width=right-left;cropped.height=bottom-top;
  cropped.getContext('2d')!.drawImage(source,left,top,cropped.width,cropped.height,0,0,cropped.width,cropped.height);
  return cropped;
}
const BIRD_SOURCE_RECTS=[
  {x:18,y:46,width:155,height:225},{x:190,y:35,width:140,height:230},{x:332,y:14,width:186,height:258},
  {x:532,y:45,width:214,height:230},{x:720,y:0,width:180,height:265},{x:36,y:304,width:155,height:248},
  {x:214,y:289,width:200,height:260},{x:396,y:264,width:245,height:290},{x:649,y:261,width:220,height:290}
];
function removeSheetBackground(source:HTMLCanvasElement):HTMLCanvasElement{
  const context=source.getContext('2d',{willReadFrequently:true})!,image=context.getImageData(0,0,source.width,source.height),pixels=image.data;
  const width=source.width,height=source.height,total=width*height,background=new Uint8Array(total),queue=new Int32Array(total);
  for(let i=0;i<total;i++){const p=i*4,r=pixels[p],g=pixels[p+1],b=pixels[p+2],spread=Math.max(r,g,b)-Math.min(r,g,b);if(pixels[p+3]<=32||(r>=190&&g>=190&&b>=190&&spread<48))background[i]=1}
  let start=0,end=0;const add=(i:number)=>{if(background[i]===1){background[i]=2;queue[end++]=i}};
  for(let x=0;x<width;x++){add(x);add((height-1)*width+x)}for(let y=0;y<height;y++){add(y*width);add(y*width+width-1)}
  while(start<end){const i=queue[start++],x=i%width,y=Math.floor(i/width);if(x>0)add(i-1);if(x<width-1)add(i+1);if(y>0)add(i-width);if(y<height-1)add(i+width)}
  for(let i=0;i<total;i++)if(background[i]===2)pixels[i*4+3]=0;
  context.putImageData(image,0,0);return trimLogoCanvas(source);
}
async function loadBirdSprites():Promise<HTMLCanvasElement[]>{
  const image=new Image();image.src='/phaser2/birds-reference.png?v=birds-opt-48';await image.decode();
  return BIRD_SOURCE_RECTS.map(rect=>{const canvas=document.createElement('canvas');canvas.width=rect.width;canvas.height=rect.height;canvas.getContext('2d')!.drawImage(image,rect.x,rect.y,rect.width,rect.height,0,0,rect.width,rect.height);return removeSheetBackground(canvas)});
}
document.querySelectorAll<HTMLElement>('[data-close]').forEach(b=>b.onclick=()=>hideModal(b.dataset.close!));document.querySelectorAll('.modal').forEach(m=>m.addEventListener('click',e=>{if(e.target===m)hideModal(m.id)}));window.addEventListener('keydown',e=>{if(e.key==='Escape')document.querySelectorAll('.modal.open').forEach(m=>hideModal(m.id))});
async function loadCatalogHealthOnly(){const response=await fetch('/api/health');if(!response.ok)throw Error('health');const health=await response.json() as {products:number;palettes:number};$('paletteCount').textContent=fmt(health.palettes);$('connectionDot').style.background='#79a977';$('connectionText').textContent=`Catalog connected · ${fmt(health.products)} products`;}
async function loadCatalog(){const t=performance.now();const [health,pal]=await Promise.all([fetch('/api/health').then(r=>{if(!r.ok)throw Error('health');return r.json()}),fetch('/api/palettes').then(r=>{if(!r.ok)throw Error('palettes');return r.json()})]);state.palettes=pal.items;$('paletteCount').textContent=fmt(pal.count);$('connectionDot').style.background='#79a977';$('connectionText').textContent=`Catalog connected · ${fmt(health.products)} products`;$('loadingOverlay').classList.add('hidden');setStatus(`${fmt(health.products)} products · ${fmt(pal.count)} palettes · catalog ${Math.round(performance.now()-t)} ms`);}
function svgCanvas(svg:string):Promise<HTMLCanvasElement>{return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>{const c=document.createElement('canvas');c.width=360;c.height=240;c.getContext('2d')!.drawImage(img,0,0,c.width,c.height);resolve(trimLogoCanvas(c))};img.onerror=reject;img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)})}
async function demoLogo(name:string,file:string,index:number):Promise<LogoRecord>{
  const image=new Image();image.src=`/phaser2/test-logos/${file}`;await image.decode();
  const canvas=document.createElement('canvas');canvas.width=360;canvas.height=240;
  const context=canvas.getContext('2d')!;context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
  const scale=Math.min(320/image.naturalWidth,190/image.naturalHeight),width=image.naturalWidth*scale,height=image.naturalHeight*scale;
  context.drawImage(image,(canvas.width-width)/2,(canvas.height-height)/2,width,height);
  return{id:`demo-${index}`,name,canvas:trimLogoCanvas(canvas)};
}
async function demoLogos(){
  const specs:[string,string][]=[['Samsung','samsung-oval.svg'],['Coca-Cola','coca-cola.svg'],['IBM','ibm.svg'],['Google','google.svg'],['Pepsi','pepsi.svg'],['Nike','nike.svg']];
  return Promise.all(specs.map(([name,file],index)=>demoLogo(name,file,index)));
}
async function addSamsungDebug(){const button=$('addSamsungButton') as HTMLButtonElement;if(state.busy)return;if(!state.palettes.length){toast('Wait for the catalog to connect');return}if(state.logos.filter(l=>!l.id.startsWith('demo-')).length>=120){toast('The 120-logo demo limit has been reached');return}const next=state.logos.filter(l=>l.id.startsWith('debug-samsung-')).length+1;const id=`debug-samsung-${crypto.randomUUID()}`;const name=`Samsung · debug ${next}`;state.busy=true;button.disabled=true;const addButton=$('addButton') as HTMLButtonElement;addButton.disabled=true;try{const canvas=await svgCanvas('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 240"><ellipse cx="180" cy="120" rx="158" ry="75" transform="rotate(-8 180 120)" fill="#034ea2"/><text x="180" y="140" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="49" font-weight="800" font-style="italic" letter-spacing="-1" fill="#fff">SAMSUNG</text></svg>');const rec:LogoRecord={id,name,canvas,tree:undefined};rec.tree=makePlaceholderTree(rec);state.logos.push(rec);state.scene?.setLogos(sceneLogos());updateUI();focusLogoById(id);await prepareMosaic(rec);updateUI();focusLogoById(id);toast('Samsung added to the tree')}catch(error){state.logos=state.logos.filter(l=>l.id!==id);state.scene?.setLogos(sceneLogos());updateUI();toast('Could not build the demo mosaic')}finally{state.busy=false;button.disabled=false;addButton.disabled=!(window as any).pendingLogoCanvas;if(lazyLogoQueue.length)void processLazyLogoQueue()}}
async function addStressTestSet(){
  const button=$<HTMLButtonElement>('stressTestButton');
  if(state.busy||backgroundUpdating)return;
  const committedBefore=state.logos.filter(logo=>logo.stress).length;
  if(committedBefore>=STRESS_LOGO_TOTAL){toast('The full stress set is already on the tree');return}
  const requested=Number(($('candidateLimit') as HTMLInputElement).value);
  const candidates=state.candidates.filter(candidate=>candidate.bitmap&&candidate.product).slice(0,requested);
  if(candidates.length<4&&!useProgressiveServerMosaics){toast('Wait for at least four catalog photos before running the test');return}
  window.clearTimeout(retuneTimer);rebuildQueued=false;state.busy=true;
  const controls=['addButton','addSamsungButton','candidateLimit','tileSize','uploadBox','logoFile'];
  for(const id of controls)($(id) as HTMLButtonElement|HTMLInputElement).disabled=true;
  button.disabled=true;button.textContent='⏳ Adding logos…';
  try{
    const logos=await createStressLogoCanvases();
    const existing=new Set(state.logos.filter(logo=>logo.stress).map(logo=>logo.id));
    const pending=logos.filter(logo=>!existing.has(logo.id));
    for(const logo of pending){
      const rec:LogoRecord={...logo,canvas:trimLogoCanvas(logo.canvas)};
      rec.tree=makePlaceholderTree(rec);state.logos.push(rec);
    }
    state.scene?.setLogos(sceneLogos(),false);
    focusLogoFromUrl();
    updateUI();button.textContent=`✓ Logos added · mosaics load as you explore`;button.disabled=true;
    setStatus(`On the tree: ${state.logos.filter(logo=>logo.stress).length} test logos · the crown loads first`);
    toast('Logos added. Remaining mosaics load as you scroll or search');
  }catch(error){
    console.error(error);const completed=state.logos.filter(logo=>logo.stress).length;
    button.textContent=completed?`↻ Add remaining · ${completed}/${STRESS_LOGO_TOTAL}`:'↻ Retry FPS test';
    button.disabled=completed>=STRESS_LOGO_TOTAL;setStatus(`Could not prepare the test set (${completed}/${STRESS_LOGO_TOTAL})`,false);toast('Could not prepare test logos');
  }finally{
    state.busy=false;
    for(const id of controls)($(id) as HTMLButtonElement|HTMLInputElement).disabled=false;
    ($('addButton') as HTMLButtonElement).disabled=!(window as any).pendingLogoCanvas;
    button.disabled=state.logos.filter(logo=>logo.stress).length>=STRESS_LOGO_TOTAL;
    if(!exportStressMosaics&&lazyLogoQueue.length&&!lazyLogoWorker)void processLazyLogoQueue();
  }
}
function targetSamples(canvas:HTMLCanvasElement,n=1800):Array<{rgb:[number,number,number];x:number;y:number}>{const c=document.createElement('canvas');c.width=96;c.height=64;const ctx=c.getContext('2d',{willReadFrequently:true})!;ctx.clearRect(0,0,96,64);const scale=Math.min(96/canvas.width,64/canvas.height);const w=canvas.width*scale,h=canvas.height*scale;ctx.drawImage(canvas,(96-w)/2,(64-h)/2,w,h);const im=ctx.getImageData(0,0,96,64);const corners=[[0,0],[95,0],[0,63],[95,63]].map(([x,y])=>{const i=(y*96+x)*4;return [im.data[i],im.data[i+1],im.data[i+2]] as [number,number,number]});const bg=[0,1,2].map(j=>corners.reduce((s,c)=>s+c[j],0)/4) as [number,number,number];const out:Array<{rgb:[number,number,number];x:number;y:number}>=[];for(let y=1;y<63;y+=2)for(let x=1;x<95;x+=2){const i=(y*96+x)*4,a=im.data[i+3];if(a<45)continue;const rgb:[number,number,number]=[im.data[i],im.data[i+1],im.data[i+2]];if(dist(rgbLab(rgb),rgbLab(bg))<9)continue;out.push({rgb,x,y})}if(!out.length){for(let y=0;y<64;y+=2)for(let x=0;x<96;x+=2){const i=(y*96+x)*4;if(im.data[i+3]>30)out.push({rgb:[im.data[i],im.data[i+1],im.data[i+2]],x,y})}}return out.slice(0,n)}
function paletteLab(p:Palette):Array<{lab:[number,number,number];rgb:[number,number,number];weight:number}>{return p.colors.map(c=>{const rgb:[number,number,number]=[c[0],c[1],c[2]];return{rgb,lab:rgbLab(rgb),weight:c[3]||1}})}
function rankPalette(palettes:Palette[], samples:Array<{rgb:[number,number,number]}>, cap:number):Candidate[]{const targets=samples.map(s=>rgbLab(s.rgb));const ranked=palettes.map(p=>{const colors=paletteLab(p);let score=0;for(let i=0;i<targets.length;i+=Math.max(1,Math.floor(targets.length/90))){const best=Math.min(...colors.map(c=>dist(c.lab,targets[i])));score+=best}return{key:p.key,colors,score}}).sort((a,b)=>a.score-b.score).slice(0,cap);return ranked.map(x=>{const avg=[0,1,2].map(i=>Math.round(x.colors.reduce((s,c)=>s+c.rgb[i]*c.weight,0)/x.colors.reduce((s,c)=>s+c.weight,0))) as [number,number,number];return{key:x.key,rgb:avg,lab:rgbLab(avg),swatches:x.colors}})}
async function enrichCandidates(cands:Candidate[],imageLimit=cands.length){
  const res=await fetch('/api/products/by-image-keys',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({keys:cands.map(c=>c.key)})});
  if(!res.ok)throw Error('product metadata');
  const data=await res.json();
  const by=new Map<string,TreeProduct>();for(const x of data.items)by.set(x.key,x);
  for(const c of cands){const cached=assetCache.get(c.key);if(cached){assetCache.delete(c.key);assetCache.set(c.key,cached);c.product=cached.product;c.bitmap=cached.bitmap;c.failed=cached.failed;if(c.bitmap&&c.product)c.product.bitmap=c.bitmap}else c.product=by.get(c.key)}
  const pending=cands.filter(c=>c.product?.imageUrl&&!c.bitmap&&!c.failed).slice(0,imageLimit);
  if(pending.length){
    const thumbResponse=await fetch('/api/products/thumbnails',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({keys:pending.map(c=>c.key)})});
    if(!thumbResponse.ok)throw Error('thumbnail processing');
    const thumbData=await thumbResponse.json();const thumbBy=new Map<string,string>();
    for(const item of thumbData.items||[])if(item.url)thumbBy.set(item.key,item.url);
    for(const c of pending){const local=thumbBy.get(c.key);if(local&&c.product){if(!c.product.sourceImageUrl)c.product.sourceImageUrl=c.product.imageUrl;c.product.imageUrl=local}}
    let cursor=0;const worker=async()=>{while(cursor<pending.length){const item=pending[cursor++];try{let response=await fetch(item.product!.imageUrl,{credentials:'same-origin'});if(!response.ok&&item.product!.sourceImageUrl){response=await fetch(item.product!.sourceImageUrl,{mode:'cors',credentials:'omit'});if(response.ok)item.product!.imageUrl=item.product!.sourceImageUrl}if(!response.ok)throw Error('image');const blob=await response.blob();item.bitmap=await decodeProductBitmap(blob);item.product!.bitmap=item.bitmap;assetCache.set(item.key,{product:item.product!,bitmap:item.bitmap})}catch{item.failed=true;assetCache.set(item.key,{product:item.product!,failed:true})}}};
    await Promise.all(Array.from({length:6},worker));
  }
  trimAssetCache(cands.filter(candidate=>candidate.bitmap).map(candidate=>candidate.key));
  return cands.filter(c=>c.product)
}
function tintColor(rgb:[number,number,number],target:[number,number,number],strength=.12):[number,number,number]{return rgb.map((x,i)=>Math.round(x*(1-strength)+target[i]*strength)) as [number,number,number]}
async function buildMosaic(rec:LogoRecord,candidates:Candidate[],cellSize:number,onProgress?:(row:number,total:number)=>void,tilePxOverride?:number,mappingOnly=false):Promise<MosaicBuild>{
  const t=performance.now();const cols=Math.max(1,Math.round(1200/cellSize)),rows=Math.max(1,Math.round(720/cellSize));
  const tileBudget=rec.stress?220_000:4_000_000,minTilePx=rec.stress?4:16,maxTilePx=rec.stress?10:52;
  const tilePx=tilePxOverride??Math.max(minTilePx,Math.min(maxTilePx,Math.floor(Math.sqrt(tileBudget/(cols*rows)))));
  const requestedGap=Number(($('tileGap') as HTMLInputElement).value)||0;
  const accent=Number(($('mosaicAccent') as HTMLInputElement).value)/100;
  const randomRotation=($('tileRotation') as HTMLSelectElement).value==='random';
  let rotationSeed=2166136261;
  for(let i=0;i<rec.id.length;i++)rotationSeed=Math.imul(rotationSeed^rec.id.charCodeAt(i),16777619);
  const grid=document.createElement('canvas');grid.width=mappingOnly?1:cols*tilePx;grid.height=mappingOnly?1:rows*tilePx;const ctx=grid.getContext('2d',{alpha:true})!;
  const detailGrid=document.createElement('canvas');detailGrid.width=mappingOnly?1:cols*DETAIL_PIXELS_PER_CELL;detailGrid.height=mappingOnly?1:rows*DETAIL_PIXELS_PER_CELL;const detailCtx=detailGrid.getContext('2d',{alpha:true})!;
  const input=document.createElement('canvas');input.width=cols;input.height=rows;const ictx=input.getContext('2d',{willReadFrequently:true})!;
  const scale=Math.min(cols/rec.canvas.width,rows/rec.canvas.height),w=rec.canvas.width*scale,h=rec.canvas.height*scale;ictx.drawImage(rec.canvas,(cols-w)/2,(rows-h)/2,w,h);
  const pixels=ictx.getImageData(0,0,cols,rows),productsByCell=new Map<number,TreeProduct>(),usage=new Map<string,number>();
  const total=cols*rows,cornerIndices=[0,cols-1,(rows-1)*cols,total-1];
  const tileTintColors=new Uint8Array(total*3),tileTintAlpha=new Uint8Array(total);
  const corners=cornerIndices.map(index=>{const p=index*4;return{r:pixels.data[p],g:pixels.data[p+1],b:pixels.data[p+2],a:pixels.data[p+3]}});
  const opaqueCorners=corners.filter(corner=>corner.a>=180);
  const colorDistance=(a:{r:number;g:number;b:number},b:{r:number;g:number;b:number})=>Math.hypot(a.r-b.r,a.g-b.g,a.b-b.b);
  const cornerGroups=opaqueCorners.map(seed=>opaqueCorners.filter(corner=>colorDistance(seed,corner)<=72)).sort((a,b)=>b.length-a.length);
  const dominantCorners=cornerGroups[0]?.length>=2?cornerGroups[0]:[];
  const backgroundColor=dominantCorners.length?{
    r:dominantCorners.reduce((sum,corner)=>sum+corner.r,0)/dominantCorners.length,
    g:dominantCorners.reduce((sum,corner)=>sum+corner.g,0)/dominantCorners.length,
    b:dominantCorners.reduce((sum,corner)=>sum+corner.b,0)/dominantCorners.length
  }:undefined;
  const hasLightBackground=corners.filter(corner=>corner.a>=180&&corner.r>=210&&corner.g>=210&&corner.b>=210).length>=2;
  const candidateBg=new Uint8Array(total),backgroundMap=new Uint8Array(total),queue=new Int32Array(total);
  for(let i=0;i<total;i++){
    const p=i*4,r=pixels.data[p],g=pixels.data[p+1],b=pixels.data[p+2];
    const nearCornerColor=backgroundColor&&Math.hypot(r-backgroundColor.r,g-backgroundColor.g,b-backgroundColor.b)<=58;
    const nearWhite=hasLightBackground&&r>=210&&g>=210&&b>=210;
    if(pixels.data[p+3]<=52||nearCornerColor||nearWhite)candidateBg[i]=1;
  }
  let start=0,end=0;
  const addBg=(i:number)=>{if(candidateBg[i]&&!backgroundMap[i]){backgroundMap[i]=1;queue[end++]=i}};
  for(let x=0;x<cols;x++){addBg(x);addBg((rows-1)*cols+x)}for(let y=0;y<rows;y++){addBg(y*cols);addBg(y*cols+cols-1)}
  while(start<end){const i=queue[start++],cx=i%cols,cy=Math.floor(i/cols);if(cx>0)addBg(i-1);if(cx<cols-1)addBg(i+1);if(cy>0)addBg(i-cols);if(cy<rows-1)addBg(i+cols)}
  type Match={item:Candidate;deltaSquared:number};const matchCache=new Map<string,Match[]>();let totalDelta=0,used=0,repeats=0,sliceStarted=performance.now();
  for(let y=0;y<rows;y++){
    for(let x=0;x<cols;x++){
      const idx=(y*cols+x)*4,cell=y*cols+x,r=pixels.data[idx],g=pixels.data[idx+1],b=pixels.data[idx+2];
      const whiteCell=r>=220&&g>=220&&b>=220;
      if(pixels.data[idx+3]<38||backgroundMap[cell]||whiteCell)continue;
      const target:[number,number,number]=[pixels.data[idx],pixels.data[idx+1],pixels.data[idx+2]],lab=rgbLab(target);
      const cacheKey=target.map(v=>Math.floor(v/8)).join(':');let shortlist=matchCache.get(cacheKey);
      if(!shortlist){
        let closestSquared=Infinity;const options:Match[]=[];
        for(const item of candidates){if(!item.product||!item.bitmap)continue;let deltaSquared=Infinity;
          if(item.swatches?.length){for(const swatch of item.swatches){const dl=lab[0]-swatch.lab[0],da=lab[1]-swatch.lab[1],db=lab[2]-swatch.lab[2],distance=dl*dl+da*da+db*db;if(distance<deltaSquared)deltaSquared=distance}}
          else{const dl=lab[0]-item.lab[0],da=lab[1]-item.lab[1],db=lab[2]-item.lab[2];deltaSquared=dl*dl+da*da+db*db}
          if(deltaSquared<closestSquared)closestSquared=deltaSquared;options.push({item,deltaSquared});
        }
        const shortlistLimit=(Math.sqrt(closestSquared)+9)**2;
        shortlist=options.filter(option=>option.deltaSquared<=shortlistLimit);matchCache.set(cacheKey,shortlist);
      }
      if(!shortlist.length)continue;
      let best=shortlist[0],bestUse=usage.get(best.item.key)||0;
      for(let i=1;i<shortlist.length;i++){const option=shortlist[i],count=usage.get(option.item.key)||0;if(count<bestUse||(count===bestUse&&option.deltaSquared<best.deltaSquared)){best=option;bestUse=count}}
      const times=usage.get(best.item.key)||0;usage.set(best.item.key,times+1);if(times)repeats++;
      totalDelta+=Math.sqrt(best.deltaSquared);used++;productsByCell.set(y*cols+x,best.item.product!);
      const alpha=Math.min(.76,(.16+Math.sqrt(best.deltaSquared)/150*.22)*accent),tintOffset=cell*3;
      tileTintColors[tintOffset]=target[0];tileTintColors[tintOffset+1]=target[1];tileTintColors[tintOffset+2]=target[2];tileTintAlpha[cell]=Math.round(alpha*255);
      if(!mappingOnly){
        const px=x*tilePx,py=y*tilePx,gap=Math.min(tilePx-1,requestedGap),inset=gap/2,inner=tilePx-gap;
        ctx.fillStyle='#fff';ctx.fillRect(px,py,tilePx,tilePx);
        if(randomRotation){
          let hash=(rotationSeed^Math.imul(cell+1,0x9e3779b1))>>>0;
          hash=Math.imul(hash^(hash>>>16),0x45d9f3b);hash=Math.imul(hash^(hash>>>16),0x45d9f3b);hash^=hash>>>16;
          const angle=((hash>>>0)/4294967296-.5)*Math.PI;
          ctx.save();ctx.beginPath();ctx.rect(px+inset,py+inset,inner,inner);ctx.clip();
          ctx.translate(px+tilePx/2,py+tilePx/2);ctx.rotate(angle);
          ctx.drawImage(best.item.bitmap!,-inner/2,-inner/2,inner,inner);ctx.restore();
        }else ctx.drawImage(best.item.bitmap!,px+inset,py+inset,inner,inner);
        ctx.fillStyle='rgba('+target.join(',')+','+alpha.toFixed(3)+')';ctx.fillRect(px+inset,py+inset,inner,inner);
        const detailPx=DETAIL_PIXELS_PER_CELL,detailGap=Math.min(detailPx-1,Math.round(requestedGap*detailPx/tilePx)),detailInset=detailGap/2,detailInner=detailPx-detailGap,detailX=x*detailPx,detailY=y*detailPx;
        detailCtx.fillStyle='#fff';detailCtx.fillRect(detailX,detailY,detailPx,detailPx);
        if(randomRotation){
          let hash=(rotationSeed^Math.imul(cell+1,0x9e3779b1))>>>0;
          hash=Math.imul(hash^(hash>>>16),0x45d9f3b);hash=Math.imul(hash^(hash>>>16),0x45d9f3b);hash^=hash>>>16;
          const angle=((hash>>>0)/4294967296-.5)*Math.PI;
          detailCtx.save();detailCtx.beginPath();detailCtx.rect(detailX+detailInset,detailY+detailInset,detailInner,detailInner);detailCtx.clip();
          detailCtx.translate(detailX+detailPx/2,detailY+detailPx/2);detailCtx.rotate(angle);
          detailCtx.drawImage(best.item.bitmap!,-detailInner/2,-detailInner/2,detailInner,detailInner);detailCtx.restore();
        }else detailCtx.drawImage(best.item.bitmap!,detailX+detailInset,detailY+detailInset,detailInner,detailInner);
        detailCtx.fillStyle='rgba('+target.join(',')+','+alpha.toFixed(3)+')';detailCtx.fillRect(detailX+detailInset,detailY+detailInset,detailInner,detailInner);
      }
      if((x&15)===15&&performance.now()-sliceStarted>=8){onProgress?.(y+1,rows);await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));sliceStarted=performance.now()}
    }
    if(y%4===0)onProgress?.(y+1,rows);
    if(performance.now()-sliceStarted>=8){await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));sliceStarted=performance.now()}
  }
  let overviewLayer:HTMLCanvasElement|undefined,overviewEncoded:EncodedMosaic={},intermediateEncoded:EncodedMosaic={},detailEncoded:EncodedMosaic={};
  if(!mappingOnly){
    overviewLayer=makeMosaicLayer(grid,cols,rows,OVERVIEW_PIXELS_PER_CELL);
    const intermediate=makeMosaicLayer(grid,cols,rows,INTERMEDIATE_PIXELS_PER_CELL);
    const detail=makeMosaicLayer(detailGrid,cols,rows,DETAIL_PIXELS_PER_CELL);
    [overviewEncoded,intermediateEncoded,detailEncoded]=await Promise.all([encodeMosaicWebp(overviewLayer,.9),encodeMosaicWebp(intermediate,.86),encodeMosaicWebp(detail,.82,false)]);
  }
  grid.width=0;grid.height=0;detailGrid.width=0;detailGrid.height=0;
  const stats={candidate:candidates.filter(c=>c.bitmap).length,tiles:used,delta:used?totalDelta/used:0,repeat:used?repeats/used*100:0,ms:performance.now()-t};
  const logo:TreeLogo={id:rec.id,name:rec.name,mosaicImage:mappingOnly?rec.canvas:overviewEncoded.image||overviewLayer!,intermediateImage:intermediateEncoded.image,cellSize,productsByCell,width:cols,height:rows,originalCanvas:rec.canvas,stress:rec.stress,tileGapRatio:Math.min(tilePx-1,requestedGap)/tilePx,tileRotationSeed:rotationSeed>>>0,randomTileRotation:randomRotation,tileTintColors,tileTintAlpha};
  const saved=mappingOnly?saveMosaicMapping(rec.id,logo,stats):saveMosaicWebps(rec.id,{overview:overviewEncoded.blob,intermediate:intermediateEncoded.blob,detail:detailEncoded.blob},logo,stats);
  pendingMosaicSaves.add(saved);void saved.then(()=>pendingMosaicSaves.delete(saved));
  return{tree:logo,stats,saved}
}
async function exportAllStressMosaics(){
  const records=state.logos.filter(logo=>logo.stress);
  if(records.length!==STRESS_LOGO_TOTAL){setStatus(`Expected ${STRESS_LOGO_TOTAL} test logos; found ${records.length}`,false);return}
  state.busy=true;
  const button=$<HTMLButtonElement>('stressTestButton');button.disabled=true;
  const controls=['addButton','addSamsungButton','candidateLimit','tileSize','uploadBox','logoFile'];
  for(const id of controls)($(id) as HTMLButtonElement|HTMLInputElement).disabled=true;
  showProcessing('Saving 130 test mosaics…','Preparing one shared set of catalog photos',true);
  try{
    await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
    const cap=Number(($('candidateLimit') as HTMLInputElement).value),cell=Number(($('tileSize') as HTMLInputElement).value);
    const targets=records.flatMap(record=>targetSamples(record.canvas,220));
    const candidates=rankPalette(state.palettes,targets,cap);
    const enriched=await enrichCandidates(candidates,cap);
    const usable=enriched.filter(candidate=>candidate.bitmap&&candidate.product);
    if(usable.length<4)throw new Error('Not enough product images are available');
    state.candidates=enriched;state.loaded=usable.length;
    for(const [index,record] of records.entries()){
      $('loadingText').textContent=`${index+1}/${records.length} · ${record.name} · matching product photos`;
      const built=await buildMosaic(record,usable,cell,(row,total)=>{
        if(row%8===1)$('loadingText').textContent=`${index+1}/${records.length} · ${record.name} · ${row}/${total} rows`;
      });
      if(!await built.saved)throw new Error(`Could not save WebP files for ${record.name}`);
      record.tree=built.tree;record.stats=built.stats;record.candidates=usable;
      $('loadingText').textContent=`Saved ${index+1}/${records.length} · ${record.name}`;
      if(index%2===1)await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
    }
    state.scene?.setLogos(sceneLogos());updateUI();recordStats(records[0]);
    setStatus(`Saved ${records.length} test logos · ${records.length*3} WebP images in /phaser2/test-mosaics`);
    $('loadingText').textContent=`${records.length} logos · ${records.length*3} WebP zoom layers saved`;
  }catch(error){
    console.error(error);setStatus(`WebP export stopped: ${error instanceof Error?error.message:'unknown error'}`,false);
    $('loadingText').textContent='Some completed WebP files remain saved; reload to retry the rest.';
  }finally{
    state.busy=false;
    for(const id of controls)($(id) as HTMLButtonElement|HTMLInputElement).disabled=false;
    button.disabled=state.logos.filter(logo=>logo.stress).length>=STRESS_LOGO_TOTAL;
    hideProcessing();trimAssetCache([],retainedLogoIds);
    if(!exportStressMosaics&&lazyLogoQueue.length&&!lazyLogoWorker)void processLazyLogoQueue();
  }
}
async function generateMissingProductMappings(){
  if(!testMosaicServer)return;
  const manifest=await getServerMosaicManifest();
  const allStress=state.logos.filter(logo=>logo.stress);
  const allDemo=state.logos.filter(logo=>!logo.stress);
  const groups=[allDemo,allStress].filter(group=>group.length);
  const missing=state.logos.filter(record=>!manifest.get(record.id)?.mappingUrl);
  if(!missing.length){setStatus('All product maps are already present');$('loadingText').textContent='No maps needed';return}
  state.busy=true;
  showProcessing('Building product maps…',`${missing.length} logos · the existing WebP layers will remain unchanged`,true);
  const cap=Number(($('candidateLimit') as HTMLInputElement).value),cell=Number(($('tileSize') as HTMLInputElement).value);
  let completed=0;
  try{
    for(const group of groups){
      const pending=group.filter(record=>!manifest.get(record.id)?.mappingUrl);
      if(!pending.length)continue;
      const candidates=rankPalette(state.palettes,group.flatMap(record=>targetSamples(record.canvas,record.stress?220:400)),cap);
      const enriched=await enrichCandidates(candidates,cap),usable=enriched.filter(candidate=>candidate.bitmap&&candidate.product);
      if(usable.length<4)throw new Error('Not enough product images are available');
      state.candidates=enriched;
      for(const record of group)record.candidates=enriched;
      for(const record of pending){
        $('loadingText').textContent=`${completed+1}/${missing.length} · ${record.name} · building clickable product map`;
        const built=await buildMosaic(record,usable,cell,(row,total)=>{
          if(row%8===1)$('loadingText').textContent=`${completed+1}/${missing.length} · ${record.name} · ${row}/${total} rows`;
        },undefined,true);
        if(!await built.saved)throw new Error(`Could not save product map for ${record.name}`);
        built.tree.productsByCell.clear();built.tree.tileTintColors=undefined;built.tree.tileTintAlpha=undefined;
        record.candidates=undefined;completed++;
        $('loadingText').textContent=`Saved product maps ${completed}/${missing.length}`;
        if(completed%3===0)await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
      }
      for(const record of group)record.candidates=undefined;
      state.candidates=[];state.loaded=0;syncServerProductDemand();
      trimAssetCache([],new Set());
    }
    setStatus(`Product maps saved for ${completed} logos · existing WebP layers unchanged`);
    $('loadingText').textContent=`Completed ${completed} missing product maps`;
  }catch(error){
    console.error(error);setStatus(`Product map generation stopped: ${error instanceof Error?error.message:'unknown error'}`,false);
    $('loadingText').textContent=`Saved ${completed}/${missing.length} maps; reload mapMissing=1 to retry remaining logos`;
  }finally{
    state.busy=false;hideProcessing();trimAssetCache([],retainedLogoIds);
    if(!mapMissingProductMappings&&lazyLogoQueue.length&&!lazyLogoWorker)void processLazyLogoQueue();
  }
}
function makePlaceholderTree(rec:LogoRecord,width=useProgressiveServerMosaics?120:40,height=useProgressiveServerMosaics?72:24):TreeLogo{
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const context=canvas.getContext('2d',{willReadFrequently:true})!;
  const scale=Math.min((width-4)/rec.canvas.width,(height-4)/rec.canvas.height),drawW=rec.canvas.width*scale,drawH=rec.canvas.height*scale;
  context.drawImage(rec.canvas,(width-drawW)/2,(height-drawH)/2,drawW,drawH);
  const image=context.getImageData(0,0,width,height),pixels=image.data,total=width*height,candidates=new Uint8Array(total),background=new Uint8Array(total),queue=new Int32Array(total);
  for(let i=0;i<total;i++){const p=i*4,r=pixels[p],g=pixels[p+1],b=pixels[p+2];if(pixels[p+3]<=34||(r>=238&&g>=238&&b>=238))candidates[i]=1}
  let start=0,end=0;const mark=(i:number)=>{if(candidates[i]&&!background[i]){background[i]=1;queue[end++]=i}};
  for(let x=0;x<width;x++){mark(x);mark((height-1)*width+x)}for(let y=0;y<height;y++){mark(y*width);mark(y*width+width-1)}
  while(start<end){const i=queue[start++],x=i%width,y=Math.floor(i/width);if(x>0)mark(i-1);if(x<width-1)mark(i+1);if(y>0)mark(i-width);if(y<height-1)mark(i+width)}
  const shapeCells=new Uint8Array(total);let occupied=0;
  for(let i=0;i<total;i++){const p=i*4;if(background[i])pixels[p+3]=0;else if(pixels[p+3]>34){shapeCells[i]=1;occupied++}}
  context.putImageData(image,0,0);
  if(!occupied){for(let y=0;y<height;y++)for(let x=0;x<width;x++){const dx=(x-width/2)/(width*.36),dy=(y-height/2)/(height*.34);if(dx*dx+dy*dy<=1)shapeCells[y*width+x]=1}}
  return{id:rec.id,name:rec.name,mosaicImage:canvas,cellSize:10,productsByCell:new Map(),originalCanvas:rec.canvas,width,height,stress:rec.stress,placeholder:true,shapeCells};
}
function canvasData(source:HTMLCanvasElement|HTMLImageElement){const canvas=document.createElement('canvas');canvas.width=source.width;canvas.height=source.height;canvas.getContext('2d')!.drawImage(source,0,0);return canvas.toDataURL('image/png')}
function sceneLogos(){return state.logos.map(logo=>logo.tree).filter((tree):tree is TreeLogo=>!!tree)}
function flushServerLayerReleases(){
  pendingServerReleaseTimer=0;const released:HTMLImageElement[]=[];let changed=false;
  for(const id of pendingServerReleases){
    const saved=serverMosaicStates.get(id);if(!saved||saved.retained)continue;
    const image=saved.currentImage;if(!image)continue;
    saved.currentImage=undefined;saved.currentLayer=undefined;
    const record=state.logos.find(logo=>logo.id===id);
    if(record?.tree){record.tree.mosaicImage=record.canvas;record.tree.intermediateImage=undefined;record.tree.detailImage=undefined;changed=true}
    released.push(image);
  }
  pendingServerReleases.clear();
  if(changed)state.scene?.setLogos(sceneLogos());
  if(released.length)window.setTimeout(()=>{for(const image of released)image.removeAttribute('src')},120);
}
function retainVisibleLogos(ids:string[]){
  retainedLogoIds=new Set(ids);
  for(const id of pendingBrandGalleryIds)if(!retainedLogoIds.has(id))pendingBrandGalleryIds.delete(id);
  let releasedMappings=false;
  for(const [id,saved] of serverMosaicStates){
    saved.retained=retainedLogoIds.has(id);
    if(saved.retained)pendingServerReleases.delete(id);
    else{
      saved.wantedLayer=undefined;serverLayerQueue.delete(id);pendingServerReleases.add(id);
      if(saved.mapping){
        saved.mapping=undefined;releasedMappings=true;
        const record=state.logos.find(logo=>logo.id===id);
        if(record){
          record.tree?.productsByCell.clear();
          if(record.tree){record.tree.tileTintColors=undefined;record.tree.tileTintAlpha=undefined}
          record.stats=undefined;
        }
      }
    }
  }
  if(pendingServerReleases.size&&!pendingServerReleaseTimer)pendingServerReleaseTimer=window.setTimeout(flushServerLayerReleases,450);
  const queue=lazyLogoQueue.filter(id=>retainedLogoIds.has(id));
  for(const id of lazyLogoQueue)if(!retainedLogoIds.has(id))lazyLogoQueued.delete(id);
  lazyLogoQueue.splice(0,lazyLogoQueue.length,...queue);
  let changed=false;
  for(const record of state.logos){
    if(retainedLogoIds.has(record.id))continue;
    record.candidates=undefined;
    if(!useProgressiveServerMosaics&&record.tree&&!record.tree.placeholder){record.tree=makePlaceholderTree(record);changed=true}
  }
  if(changed)state.scene?.setLogos(sceneLogos());
  if(releasedMappings)syncServerProductDemand();
  trimAssetCache([],retainedLogoIds);
}
function enqueueLazyLogo(id:string,priority=false){
  const record=state.logos.find(logo=>logo.id===id);
  if(!record?.tree?.placeholder||lazyLogoQueued.has(id)||lazyLogoFailed.has(id))return;
  const available=(record.candidates||state.candidates).reduce((count,candidate)=>count+(candidate.bitmap&&candidate.product?1:0),0);
  if(!useProgressiveServerMosaics&&available<4)return;
  lazyLogoQueued.add(id);
  if(priority)lazyLogoQueue.unshift(id);else lazyLogoQueue.push(id);
  if(!lazyLogoWorker&&!state.busy&&!backgroundUpdating)void processLazyLogoQueue();
}
function requestVisibleLogos(ids:string[]){if(useProgressiveServerMosaics)return;for(const id of ids)if(retainedLogoIds.has(id))enqueueLazyLogo(id)}
function requestOneLogo(id:string){if(useProgressiveServerMosaics){requestServerMosaicAssets([id],serverLayerBand,serverProductDetailDemand);return}lazyLogoFailed.delete(id);enqueueLazyLogo(id,true)}
async function processLazyLogoQueue(){
  if(lazyLogoWorker||state.busy||backgroundUpdating)return;
  lazyLogoWorker=true;
  try{
    while(lazyLogoQueue.length&&!state.busy&&!backgroundUpdating){
      const batch=lazyLogoQueue.splice(0,6),stage=++lazyLogoStage;
      const first=state.logos.findIndex(logo=>logo.id===batch[0]),tier=Math.floor(Math.max(0,first)/3)+1,totalTiers=Math.ceil(state.logos.length/3);
      showProcessing('Loading a tree section…',`Stage ${stage} · tier ${tier} of ${totalTiers} · ${batch.length} logos`,true);
      let completed=0;
      for(const id of batch){
        const record=state.logos.find(logo=>logo.id===id);
        if(!record?.tree?.placeholder||!retainedLogoIds.has(id)){lazyLogoQueued.delete(id);continue}
        try{
          const candidates=(record.candidates||state.candidates).filter(candidate=>candidate.bitmap&&candidate.product)
            .slice(0,Number(($('candidateLimit') as HTMLInputElement).value));
          if(candidates.length<4){lazyLogoQueued.delete(id);setStatus('Wait for candidate photos to load before this section',false);continue}
          const built=await buildMosaic(record,candidates,Number(($('tileSize') as HTMLInputElement).value),(row,total)=>{
            if(row%8===1){$('loadingText').textContent=`Tier ${tier} · ${record.name} · row ${row}/${total}`}
          });
          const tree=built.tree,stats=built.stats;
          if(!retainedLogoIds.has(id)){record.candidates=undefined;lazyLogoQueued.delete(id);continue}
          record.tree=tree;record.stats=stats;record.candidates=candidates;
          lazyLogoQueued.delete(id);completed++;
        }catch(error){console.error(error);lazyLogoQueued.delete(id);lazyLogoFailed.add(id);setStatus('Could not load mosaic for '+record.name,false)}
      }
      state.scene?.setLogos(sceneLogos());
      updateUI();
      for(const id of pendingBrandGalleryIds)showPendingBrandGallery(id);
      trimAssetCache([],retainedLogoIds);
      const loaded=state.logos.filter(logo=>logo.tree&&!logo.tree.placeholder).length;
      setStatus(`Tree loaded in sections · ${loaded}/${state.logos.length} nearby mosaics · section ${stage}`);
      await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
    }
  }finally{
    lazyLogoWorker=false;hideProcessing();
    if(lazyLogoQueue.length)void processLazyLogoQueue();
    else if(rebuildQueued&&!state.busy&&!backgroundUpdating){rebuildQueued=false;window.setTimeout(()=>void rebuildBuffered(),0)}
  }
}
function updateUI(){
  const logos=state.logos,count=logos.filter(logo=>!logo.id.startsWith('demo-')).length;
  $('galleryCount').textContent=String(logos.length);$('branchCount').textContent=`${count} / 120`;
  const fee=999+count+Math.round(300*(count/120)**2),token=10+count+Math.round(900*(count/120)**2);
  $('feeValue').textContent=`$${(fee/100).toFixed(2)}`;$('feeDelta').textContent=count?'Next addition':'Starting price';$('tokenValue').textContent=`$${(token/100).toFixed(2)}`;$('branchFill').style.width=`${Math.min(100,count/120*100)}%`;
  const gallery=$('logoGallery');gallery.replaceChildren();
  for(const [index,logo] of logos.slice(0,galleryLimit).entries()){
    const row=document.createElement('button');row.className='logo-row';row.type='button';
    const subline=logo.tree?.placeholder?'Mosaic queued · focus to load':logo.stress?'Mosaic · '+fmt(logo.stats?.tiles||0)+' tiles':(logo.id.startsWith('demo-')?'Example · leaf ':'On tree · ')+fmt(logo.id.startsWith('demo-')?logos.length-index:(logo.stats?.tiles||0))+(logo.id.startsWith('demo-')?'':' tiles');
    row.innerHTML='<img class="logo-thumb" alt="" src="'+(logo.galleryPreview||(logo.galleryPreview=canvasPreviewData(logo.canvas,72)))+'"><span><strong>'+escapeHtml(logo.name)+'</strong><small>'+subline+'</small></span><span class="view-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10.8" cy="10.8" r="6.3"></circle><path d="m15.5 15.5 4.2 4.2M10.8 7.8v6M7.8 10.8h6"></path></svg></span>';
    row.setAttribute('aria-label','Focus '+logo.name+' on the tree');row.onclick=()=>focusLogoById(logo.id);gallery.append(row);
  }
  if(logos.length>galleryLimit){const more=document.createElement('button');more.type='button';more.className='search-more';more.textContent=`Show more · ${fmt(Math.min(10,logos.length-galleryLimit))}`;more.onclick=()=>{galleryLimit+=10;updateUI()};gallery.append(more)}
  renderSearchResults();
}
function escapeHtml(s:string){return s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))}
function recordStats(rec:LogoRecord){if(!rec.stats)return;$('candidateStat').textContent=fmt(rec.stats.candidate);$('tileStat').textContent=fmt(rec.stats.tiles);$('deltaStat').textContent=rec.stats.delta.toFixed(1)+' ΔE';$('repeatStat').textContent=rec.stats.repeat.toFixed(1)+'%';$('buildStat').textContent=Math.round(rec.stats.ms)+' ms'}
async function prepareMosaic(rec:LogoRecord){const totalStarted=performance.now();const cap=Number(($('candidateLimit') as HTMLInputElement).value);const tile=Number(($('tileSize') as HTMLInputElement).value);const samples=targetSamples(rec.canvas);setStatus(`Selecting up to ${cap} matching product photos by color…`);$('loadingOverlay').classList.remove('hidden');$('loadingText').textContent='Only selected candidate images are being downloaded';try{const ranked=rankPalette(state.palettes,samples,cap);const enriched=await enrichCandidates(ranked,32);rec.candidates=enriched;state.candidates=enriched;state.loaded=enriched.filter(c=>c.bitmap).length;const result=await buildMosaic(rec,enriched,tile,(row,total)=>{if(row%8===1)$('loadingText').textContent='Building mosaic '+row+'/'+total+' rows'});rec.tree=result.tree;rec.stats={...result.stats,ms:performance.now()-totalStarted};recordStats(rec);state.scene?.setLogos(state.logos.filter(x=>x.tree).map(x=>x.tree!));state.loaded=enriched.filter(c=>c.bitmap).length;setStatus(`${state.loaded}/${enriched.length} photos loaded · ${fmt(result.stats.tiles)} tiles · repeats ${result.stats.repeat.toFixed(1)}% · ${Math.round(performance.now()-totalStarted)} ms`);hideProcessing();void enrichCandidates(enriched,enriched.length).then(async()=>{if(!state.logos.some(x=>x.id===rec.id))return;rec.candidates=enriched;const refreshed=await buildMosaic(rec,enriched,Number(($('tileSize') as HTMLInputElement).value));rec.tree=refreshed.tree;rec.stats={...refreshed.stats,ms:rec.stats?.ms||refreshed.stats.ms};state.loaded=enriched.filter(c=>c.bitmap).length;state.scene?.setLogos(state.logos.filter(x=>x.tree).map(x=>x.tree!));updateUI();recordStats(rec);setStatus(`${state.loaded}/${enriched.length} photos loaded · logo updated`)}).catch(console.error);return result}catch(e){hideProcessing();setStatus('Could not build the mosaic',false);throw e}}
function getProductAt(logo:TreeLogo,worldX:number,worldY:number):TreeProduct|undefined{const b=state.scene?.getLogoBounds(logo.id);if(!b)return;const u=(worldX-(b.x-b.width/2))/b.width,v=(worldY-(b.y-b.height/2))/b.height;if(u<0||u>1||v<0||v>1)return;const col=Math.min(logo.width-1,Math.floor(u*logo.width)),row=Math.min(logo.height-1,Math.floor(v*logo.height));return logo.productsByCell.get(row*logo.width+col)}
function showProduct(p:TreeProduct){$('productTitle').textContent=p.title||'Product';$('productMeta').textContent=[p.merchantId,p.category].filter(Boolean).join(' · ');const img=$<HTMLImageElement>('productImage');img.src=p.imageUrl;img.alt=p.title;$('productPrice').textContent=p.price?`${p.price} ${p.currency||''}`:'';const link=$<HTMLAnchorElement>('productLink');link.href=p.url||p.imageUrl;link.textContent='Add to cart ↗';showModal('productModal')}
function showBrand(rec:LogoRecord){if(!rec.tree)return;$('brandTitle').textContent=rec.name;$('brandSubtitle').textContent=`${fmt(rec.tree.productsByCell.size)} placed tiles · ${rec.stats?.candidate||0} photo candidates`;$<HTMLImageElement>('brandMosaic').src=canvasData(rec.tree.mosaicImage);$('brandDescription').textContent=`${rec.stats?.tiles||0} occupied tiles. Average color difference ${rec.stats?.delta.toFixed(1)} ΔE; repeats ${rec.stats?.repeat.toFixed(1)}%. Product images up to 200 × 200 px come from the catalog feed.`;const unique=[...new Map([...rec.tree.productsByCell.values()].map(p=>[p.key,p])).values()];const wrap=$('brandProducts');wrap.replaceChildren();for(const p of unique.slice(0,80)){const card=document.createElement('button');card.className='product-tile';card.innerHTML=`<img decoding="async" src="${escapeHtml(p.imageUrl)}" alt=""><b>${escapeHtml(p.title)}</b><small>${escapeHtml(p.merchantId||'')}</small>`;card.onclick=()=>showProduct(p);wrap.append(card)}showModal('brandModal')}
function openBrandGalleryWhenReady(id:string){
  const record=state.logos.find(item=>item.id===id);if(!record)return;
  if(useProgressiveServerMosaics){
    const saved=getServerMosaicState(id);
    if(record.tree?.placeholder||!saved.mapping){
      pendingBrandGalleryIds.add(id);
      requestServerMosaicAssets([id],serverLayerBand,!focusedProductMode);
      requestServerMosaicMapping(id);
      return;
    }
  }else if(record.tree?.placeholder){
    pendingBrandGalleryIds.add(id);requestOneLogo(id);return;
  }
  showBrand(record);
}
function showPendingBrandGallery(id:string){
  if(!pendingBrandGalleryIds.has(id))return;
  if(!retainedLogoIds.has(id)){pendingBrandGalleryIds.delete(id);return}
  const record=state.logos.find(item=>item.id===id);
  if(!record?.tree||record.tree.placeholder)return;
  if(useProgressiveServerMosaics&&!getServerMosaicState(id).mapping)return;
  pendingBrandGalleryIds.delete(id);showBrand(record);
}
function positionTooltip(tip:HTMLElement,pointer:Phaser.Input.Pointer){const host=$('gameHost').getBoundingClientRect();const width=220,height=280;let left=host.left+pointer.x+14,top=host.top+pointer.y+14;if(left+width>innerWidth-8)left=host.left+pointer.x-width-14;if(top+height>innerHeight-8)top=host.top+pointer.y-height-14;tip.style.left=Math.max(8,Math.min(innerWidth-width-8,left))+'px';tip.style.top=Math.max(8,Math.min(innerHeight-height-8,top))+'px'}
function hoverPreviewsEnabled(pointer?:Phaser.Input.Pointer){return !pointer?.wasTouch&&window.matchMedia('(hover: hover) and (pointer: fine)').matches}
function productTileHoverEnabled(zoom:number){return productTileHoverMode==='default'||(productTileHoverMode==='threshold'&&zoom>=1.6)}
function connectScene(){
  const tip=$('tooltip');tip.onmouseenter=()=>window.clearTimeout(state.tooltipTimer);
  tip.onclick=event=>{if((event.target as HTMLElement).closest('a'))return;const current=state.tooltipProduct;if(current)showProduct(current.product)};
  tip.onmouseleave=()=>{tip.classList.remove('visible');state.tooltipProduct=undefined};
  const treeScene=new TreeScene({
    hover:(logo,x,y,zoom,pointer,area)=>{
      if(productZoomStart!==undefined&&zoom<productZoomStart&&area==='ring'){window.clearTimeout(state.tooltipTimer);state.tooltipProduct=undefined;tip.classList.remove('visible');return}
      if(!hoverPreviewsEnabled(pointer)||(area==='tile'&&!productTileHoverEnabled(zoom))){window.clearTimeout(state.tooltipTimer);state.tooltipProduct=undefined;tip.classList.remove('visible');return}
      if(area==='ring'){
        state.tooltipProduct=undefined;const key=logo.id+'|original';
        if(tip.dataset.previewKey!==key){tip.dataset.previewKey=key;tip.classList.remove('product-preview');tip.classList.add('logo-preview');tip.innerHTML='<img src="'+(logo.originalPreview||(logo.originalPreview=canvasPreviewData(logo.originalCanvas,400,.92)))+'" alt=""><strong>'+escapeHtml(logo.name)+'</strong><small>Click near the logo to open its product gallery</small>'}
        positionTooltip(tip,pointer);tip.classList.add('visible');return;
      }
      const product=getProductAt(logo,x,y);if(!product){state.tooltipProduct=undefined;tip.classList.remove('visible');return}
      state.tooltipProduct={logoId:logo.id,product};const key=logo.id+'|product|'+product.key;
      if(tip.dataset.previewKey!==key){
        tip.dataset.previewKey=key;tip.classList.remove('logo-preview');tip.classList.add('product-preview');let href='#';
        try{const url=new URL(product.url||product.imageUrl,location.href);if(url.protocol==='http:'||url.protocol==='https:')href=url.href}catch{}
        const price=product.price?[product.price,product.currency].filter(Boolean).join(' '):'';
        tip.innerHTML='<img src="'+escapeHtml(product.imageUrl)+'" alt=""><strong>'+escapeHtml(product.title)+'</strong><small>'+escapeHtml(product.merchantId||'')+'</small><p class="tooltip-price">'+escapeHtml(price)+'</p><a class="tooltip-action" href="'+escapeHtml(href)+'" target="_blank" rel="noopener noreferrer">Open product ↗</a>';
      }
      positionTooltip(tip,pointer);tip.classList.add('visible');
    },
    leave:()=>{window.clearTimeout(state.tooltipTimer);if(!hoverPreviewsEnabled()){state.tooltipProduct=undefined;tip.classList.remove('visible');return}state.tooltipTimer=window.setTimeout(()=>tip.classList.remove('visible'),180)},
    activate:(logo,x,y,_zoom,area)=>{
      const record=state.logos.find(item=>item.id===logo.id);
      if(area==='ring'){
        if(record&&productZoomStart!==undefined){openBrandGalleryWhenReady(record.id);return}
        if(logo.placeholder){requestOneLogo(logo.id);return}
        if(record)showBrand(record);return;
      }
      if(logo.placeholder){requestOneLogo(logo.id);return}
      const product=getProductAt(logo,x,y)||(state.tooltipProduct?.logoId===logo.id?state.tooltipProduct.product:undefined);
      if(product)showProduct(product);else if(record)showBrand(record);
    },
    requestVisible:requestVisibleLogos,requestMosaicAssets:requestServerMosaicAssets,requestMosaicMapping:requestServerMosaicMapping,requestLogo:requestOneLogo,retainVisible:retainVisibleLogos,requestProducts:requestProductBitmaps
  },diagnosticMode,thirdLayerMode,treeRenderMode,productZoomStart,treeLabelsEnabled);
  state.scene=treeScene;
  if(diagnosticEnabled)$('diagStats').removeAttribute('hidden');
  state.game=new Phaser.Game({type:Phaser.AUTO,parent:'gameHost',backgroundColor:'#ffffff',transparent:treeRenderMode!=='tiles',antialias:true,scale:{mode:Phaser.Scale.RESIZE,width:'100%',height:'100%'},render:{powerPreference:'high-performance'},scene:[treeScene]});
  window.setInterval(()=>{const loop=state.game?.loop as (typeof state.game.loop & {actualFps?:number})|undefined;$('fpsStat').textContent='FPS '+String(Math.round(loop?.actualFps||0));const zoom=state.scene?.getZoom();$('zoomStat').textContent='Zoom '+(zoom?zoom.toFixed(2)+'×':'—');refreshProductLoadStatus();refreshDiagnosticStats()},500);
}
function drawPreview(canvas:HTMLCanvasElement){const p=$<HTMLCanvasElement>('previewCanvas').getContext('2d')!;p.clearRect(0,0,280,150);const s=Math.min(260/canvas.width,132/canvas.height),w=canvas.width*s,h=canvas.height*s;p.drawImage(canvas,(280-w)/2,(150-h)/2,w,h)}
async function handleUpload(file:File){if(!file.type.startsWith('image/'))throw Error('Choose an image file');const url=URL.createObjectURL(file);try{const img=new Image();img.src=url;await img.decode();if(img.naturalWidth>8000||img.naturalHeight>8000)throw Error('Image is too large');const original=document.createElement('canvas');original.width=img.naturalWidth;original.height=img.naturalHeight;original.getContext('2d')!.drawImage(img,0,0);const canvas=trimLogoCanvas(original);(window as any).pendingLogoCanvas=canvas;drawPreview(canvas);$('fileName').textContent=`${file.name} · ${img.naturalWidth}×${img.naturalHeight}${canvas===original?'':` → ${canvas.width}×${canvas.height}`}`;$('uploadBox').classList.add('has-image');$('addButton').removeAttribute('disabled')}finally{URL.revokeObjectURL(url)}}
function syncFineTuneParams(){const url=new URL(location.href);url.searchParams.set('candidateLimit',($('candidateLimit') as HTMLInputElement).value);url.searchParams.set('tileSize',($('tileSize') as HTMLInputElement).value);history.replaceState(null,'',url)}function bindUI(){if(initialCandidateLimit!==undefined)($('candidateLimit') as HTMLInputElement).value=String(initialCandidateLimit);if(initialTileSize!==undefined)($('tileSize') as HTMLInputElement).value=String(initialTileSize);const tuneLabels=()=>{const cap=Number(($('candidateLimit') as HTMLInputElement).value),cell=Number(($('tileSize') as HTMLInputElement).value),gap=Number(($('tileGap') as HTMLInputElement).value),accent=Number(($('mosaicAccent') as HTMLInputElement).value),filter=($('mosaicFilter') as HTMLSelectElement).value;$('candidateValue').textContent=`${fmt(cap)} photos`;const estimated=Math.floor(1200/cell)*Math.floor(720/cell);$('tileValue').textContent=`${cell} px · ≈${fmt(estimated)} tiles`;$('tileGapValue').textContent=`${gap} px`;$('mosaicAccentValue').textContent=`${accent}%`;$('mosaicFilterValue').textContent=filter==='nearest'?'Crisp pixels':'Smooth'};tuneLabels();const retune=(needsCandidates=false)=>{rebuildNeedsNewCandidates=rebuildNeedsNewCandidates||needsCandidates;window.clearTimeout(retuneTimer);retuneTimer=window.setTimeout(()=>void rebuildBuffered(),450)};$('candidateLimit').addEventListener('input',()=>{tuneLabels();syncFineTuneParams();retune(true)});$('tileSize').addEventListener('input',()=>{tuneLabels();syncFineTuneParams();retune()});$('tileGap').addEventListener('input',()=>{tuneLabels();retune()});$('mosaicAccent').addEventListener('input',()=>{tuneLabels();retune()});$('mosaicFilter').addEventListener('change',()=>{tuneLabels();state.scene?.setMosaicFilter(($('mosaicFilter') as HTMLSelectElement).value as 'linear'|'nearest')});const file=$('logoFile') as HTMLInputElement;$('uploadBox').onclick=()=>file.click();file.onchange=()=>file.files?.[0]&&handleUpload(file.files[0]).catch(e=>toast(e.message));const box=$('uploadBox');box.ondragover=e=>{e.preventDefault();box.classList.add('dragging')};box.ondragleave=()=>box.classList.remove('dragging');box.ondrop=e=>{e.preventDefault();box.classList.remove('dragging');const f=e.dataTransfer?.files[0];if(f)handleUpload(f).catch(err=>toast(err.message))};$('addButton').onclick=async e=>{e.preventDefault();if(state.busy)return;const canvas=(window as any).pendingLogoCanvas as HTMLCanvasElement|undefined;const name=($('logoName') as HTMLInputElement).value.trim()||'New logo';if(!canvas){toast('Choose a logo image first');return}if(state.logos.filter(l=>!l.id.startsWith('demo-')).length>=120){toast('The 120-logo demo limit has been reached');return}state.busy=true;($('addButton') as HTMLButtonElement).disabled=true;let recId='';try{recId=`logo-${crypto.randomUUID()}`;const rec:LogoRecord={id:recId,name,canvas};rec.tree=makePlaceholderTree(rec);state.logos.push(rec);state.scene?.setLogos(sceneLogos());updateUI();focusLogoById(rec.id);await prepareMosaic(rec);updateUI();focusLogoById(rec.id);toast('Logo added to the tree')}catch(err){state.logos=state.logos.filter(l=>l.id!==recId);state.scene?.setLogos(sceneLogos());updateUI();toast('Could not build the photo mosaic')}finally{state.busy=false;($('addButton') as HTMLButtonElement).disabled=false;if(lazyLogoQueue.length)void processLazyLogoQueue()}};$('resetView').onclick=()=>{history.replaceState(null,'',location.pathname+(new URL(location.href).searchParams.has('stress')?'?stress=1':''));state.scene?.resetView()};const search=$<HTMLInputElement>('searchInput');search.addEventListener('input',()=>{searchResultLimit=10;renderSearchResults()});search.addEventListener('focus',()=>{searchResultLimit=10;renderSearchResults()});search.addEventListener('keydown',e=>{if((e as KeyboardEvent).key==='Enter'){const first=$('searchResults').querySelector('.search-result');if(first){e.preventDefault();(first as HTMLButtonElement).click()}}if((e as KeyboardEvent).key==='Escape'){$('searchResults').classList.remove('open');search.setAttribute('aria-expanded','false')}});document.addEventListener('pointerdown',event=>{if(!(event.target as HTMLElement).closest('.search-wrap')){$('searchResults').classList.remove('open');search.setAttribute('aria-expanded','false')}})}
function bindRotationUI(){
  const select=$<HTMLSelectElement>('tileRotation'),output=$('tileRotationValue');
  const updateLabel=()=>{output.textContent=select.value==='random'?'Random angle · never upside down':'Upright'};
  select.addEventListener('change',()=>{updateLabel();window.clearTimeout(retuneTimer);retuneTimer=window.setTimeout(()=>void rebuildBuffered(),450)});
  updateLabel();
}
function bindProductHoverUI(){
  const select=$<HTMLSelectElement>('productHoverMode'),output=$('productHoverValue'),tip=$('tooltip');
  select.value=initialHoverMode;
  const update=()=>{
    productTileHoverMode=select.value as typeof productTileHoverMode;
    output.textContent=productTileHoverMode==='default'?'Default':productTileHoverMode==='threshold'?'Off below 1.6×':'Off on product tiles';
    if(state.tooltipProduct&&!productTileHoverEnabled(state.scene?.getZoom()||0)){
      window.clearTimeout(state.tooltipTimer);state.tooltipProduct=undefined;tip.classList.remove('visible');
    }
  };
  select.addEventListener('change',update);update();
}
async function rebuildBuffered(){
  if(!state.palettes.length||!state.logos.length)return;
  if(state.busy||backgroundUpdating||lazyLogoWorker){rebuildQueued=true;return}
  const bufferedIds=new Set(state.scene?.getBufferedLogoIds()||[]);
  const bufferedRecords=state.logos.filter(logo=>bufferedIds.has(logo.id));
  if(!bufferedRecords.length)return;
  const loadedRecords=bufferedRecords.filter(logo=>logo.tree&&!logo.tree.placeholder);
  state.busy=true;
  showProcessing('Updating this tree section…','Current view and nearby buffer · distant sections update as you explore',true);
  try{
    const cap=Number(($('candidateLimit') as HTMLInputElement).value),cell=Number(($('tileSize') as HTMLInputElement).value);
    if(rebuildNeedsNewCandidates||!state.candidates.length){
      setStatus('Selecting up to '+cap+' photos for the visible section…');
      const picks=rankPalette(state.palettes,bufferedRecords.flatMap(logo=>targetSamples(logo.canvas,300)),cap);
      state.candidates=await enrichCandidates(picks,cap);rebuildNeedsNewCandidates=false;
      for(const logo of state.logos)if(logo.tree?.placeholder||bufferedIds.has(logo.id))logo.candidates=undefined;
    }
    // Loaded mosaics outside the preload window become cheap silhouettes.
    // Their full product mosaics are built when the camera approaches them.
    for(const logo of state.logos){
      if(!bufferedIds.has(logo.id)){
        logo.candidates=undefined;
        if(logo.tree&&!logo.tree.placeholder)logo.tree=makePlaceholderTree(logo);
      }
    }
    for(const [index,rec] of loadedRecords.entries()){
      const candidatePool=(rec.candidates||state.candidates).slice(0,cap);
      const built=await buildMosaic(rec,candidatePool,cell,(row,total)=>{
        if(row%8===1)showProcessing('Updating this tree section…',`${index+1}/${loadedRecords.length} · ${rec.name} · ${row}/${total} rows`,true);
      });
      rec.tree=built.tree;rec.stats=built.stats;rec.candidates=candidatePool;
      state.scene?.setLogos(sceneLogos());
      if((index+1)%2===0)await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
    }
    state.scene?.setLogos(sceneLogos());
    for(const rec of bufferedRecords)if(rec.tree?.placeholder)enqueueLazyLogo(rec.id);
    updateUI();
    trimAssetCache([],bufferedIds);
    if(loadedRecords.length)recordStats(loadedRecords[0]);
    state.loaded=state.candidates.filter(c=>c.bitmap).length;
    setStatus(`${loadedRecords.length} mosaics updated near the camera · the rest update as you explore`);
  }catch(e){setStatus('Could not update this tree section',false);console.error(e)}
  finally{
    state.busy=false;hideProcessing();
    if(rebuildQueued&&!backgroundUpdating){rebuildQueued=false;window.setTimeout(()=>void rebuildBuffered(),0)}
    else if(lazyLogoQueue.length&&!lazyLogoWorker)void processLazyLogoQueue();
  }
}
async function start(){
  bindUI();bindRotationUI();bindProductHoverUI();connectScene();
  if(!disableTreeBirdSprites&&(diagnosticMode==='full'||diagnosticMode==='tree'))void loadBirdSprites().then(sprites=>state.scene?.setBirdSprites(sprites)).catch(error=>console.warn('Bird sprites could not be loaded',error));
  try{
    if(directServerStressStartup)showProcessing('Preparing 130 test logos…','Opening the saved test tree without demo logos',true);
    // The export-only route skips the six-logo preview and prepares exactly the 130 test logos.
    state.logos=mapMissingProductMappings
      ?[...(await demoLogos()),...(await createStressLogoCanvases()).map(logo=>({...logo,canvas:trimLogoCanvas(logo.canvas)}))]
      :exportStressMosaics||directLocalStressStartup||directServerStressStartup
        ?(await createStressLogoCanvases()).map(logo=>({...logo,canvas:trimLogoCanvas(logo.canvas)}))
        :await demoLogos();
    for(const record of state.logos)record.tree=makePlaceholderTree(record);
    state.scene?.setLogos(sceneLogos(),false);updateUI();state.scene?.resetView();focusLogoFromUrl();
    showProcessing('Connecting to the catalog…','The tree is ready. Product mosaics will appear as photos load.',true);
    if(directServerStressStartup&&!exportStressMosaics&&!mapMissingProductMappings)await loadCatalogHealthOnly();
    else await loadCatalog();
    if(exportStressMosaics){state.busy=false;await exportAllStressMosaics();return}
    if(mapMissingProductMappings){state.busy=false;await generateMissingProductMappings();return}
    if(directServerStressStartup){
      const manifest=await getServerMosaicManifest();
      const ready=state.logos.filter(record=>{
        const item=manifest.get(record.id);
        return !!item?.layers?.overview&&!!item.layers.intermediate&&!!item.layers.detail&&!!item.mappingUrl;
      }).length;
      state.busy=false;($('stressTestButton') as HTMLButtonElement).disabled=true;hideProcessing();
      if(ready===state.logos.length)setStatus(`${ready} test logos · cached overview, intermediate and detail WebP layers load on demand`);
      else setStatus(`${ready}/${state.logos.length} test logos have all saved WebP layers and product maps`,false);
      return;
    }
    if(directLocalStressStartup){
      state.busy=true;
      const cap=Number(($('candidateLimit') as HTMLInputElement).value);
      showProcessing('Preparing product mosaics…',`Matching catalog photos for ${state.logos.length} test logos`,true);
      const sampleLogos=state.logos.slice(0,6);
      const shared=rankPalette(state.palettes,sampleLogos.flatMap(logo=>targetSamples(logo.canvas,400)),cap);
      state.candidates=await enrichCandidates(shared,cap);
      for(const record of state.logos)record.candidates=state.candidates;
      state.loaded=state.candidates.filter(candidate=>candidate.bitmap&&candidate.product).length;
      state.busy=false;
      updateUI();
      setStatus(`${state.logos.length} test logos · ${state.loaded}/${cap} product photos ready · visible mosaics load on demand`);
      hideProcessing();
      state.scene?.setLogos(sceneLogos());
      if(lazyLogoQueue.length&&!lazyLogoWorker)void processLazyLogoQueue();
      return;
    }
    if(useProgressiveServerMosaics){
      const manifest=await getServerMosaicManifest();
      const saved=state.logos.every(record=>{
        const item=manifest.get(record.id);return !!item?.layers?.overview&&!!item.layers.intermediate&&!!item.layers.detail;
      });
      if(saved){
        for(const record of state.logos)record.tree=makePlaceholderTree(record,120,72);
        state.scene?.setLogos(sceneLogos(),false);updateUI();state.scene?.resetView();focusLogoFromUrl();
        state.busy=false;setStatus(`Loaded ${state.logos.length} saved logos · WebP layers load on demand`);hideProcessing();
        if(new URLSearchParams(location.search).get('stress')==='1')void addStressTestSet();
        return;
      }
    }
    state.busy=true;
    showProcessing('Preparing product mosaics…','Matching catalog photos to the visible demo logos',true);
    const cap=Number(($('candidateLimit') as HTMLInputElement).value);
    const shared=rankPalette(state.palettes,state.logos.flatMap(logo=>targetSamples(logo.canvas,400)),cap);
    const enriched=await enrichCandidates(shared,Math.min(32,cap));state.candidates=enriched;
    for(const record of state.logos)record.candidates=enriched;
    for(const record of state.logos){
      const built=await buildMosaic(record,enriched,Number(($('tileSize') as HTMLInputElement).value));
      record.tree=built.tree;record.stats=built.stats;
    }
    state.scene?.setLogos(sceneLogos(),false);updateUI();recordStats(state.logos[0]);state.loaded=enriched.filter(candidate=>candidate.bitmap).length;
    state.scene?.resetView();focusLogoFromUrl();
    setStatus(`${state.loaded}/${enriched.length} thumbnails loaded · 6 demo logos · product photos continue loading in the background`);hideProcessing();
    if(new URLSearchParams(location.search).get('stress')==='1'){
      if(localMosaicBuild){
        const cap=Number(($('candidateLimit') as HTMLInputElement).value);
        showProcessing('Loading product photo candidates…',`Preparing up to ${cap} photos for the 130-logo test`,true);
        state.candidates=await enrichCandidates(state.candidates,cap);
        state.loaded=state.candidates.filter(candidate=>candidate.bitmap&&candidate.product).length;
        for(const record of state.logos)record.candidates=state.candidates;
        setStatus(`${state.loaded}/${cap} product photo candidates ready for generated mosaics`);
      }
      state.busy=false;($('stressTestButton') as HTMLButtonElement).disabled=false;
      void addStressTestSet();return;
    }
    backgroundUpdating=true;
    showProcessing('Loading more product photos…','The tree remains available while image detail improves',true);
    void (async()=>{
      try{
        await enrichCandidates(enriched,enriched.length);state.loaded=enriched.filter(candidate=>candidate.bitmap).length;
        for(const record of state.logos){
          const pool=record.candidates||enriched;
          const built=await buildMosaic(record,pool,Number(($('tileSize') as HTMLInputElement).value));
          record.tree=built.tree;record.stats=built.stats;
          state.scene?.setLogos(sceneLogos());
        }
        updateUI();recordStats(state.logos[0]);setStatus(`${state.loaded}/${enriched.length} thumbnails loaded · mosaics updated`);
      }catch(error){console.error(error);setStatus('Some product photos could not be loaded',false)}
      finally{
        state.busy=false;backgroundUpdating=false;($('stressTestButton') as HTMLButtonElement).disabled=false;hideProcessing();
        if(rebuildQueued&&!state.busy){rebuildQueued=false;window.setTimeout(()=>void rebuildBuffered(),0)}
        else if(lazyLogoQueue.length&&!lazyLogoWorker)void processLazyLogoQueue();
      }
    })();
  }catch(error){
    state.busy=false;hideProcessing();$('connectionDot').style.background='#d88b62';$('connectionText').textContent='Catalog unavailable';setStatus('Check the Logotree API',false);console.error(error);
  }
}
($('addSamsungButton') as HTMLButtonElement).addEventListener('click',()=>void addSamsungDebug());
($('stressTestButton') as HTMLButtonElement).addEventListener('click',()=>void addStressTestSet());
void start();
