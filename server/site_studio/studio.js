import {singleTileText} from './studio-text-grid.js?v=1';
import {mountOutfit} from './studio-outfit.js?v=14';
import {encodeWidget, publicUrl, renderWidget} from './studio-widget.js?v=7';
import {exportJPEG} from './studio-jpeg.js?v=1';

const $ = id => document.getElementById(id);
const api = '/feed-mosaic/studio-catalog';
const site = 'https://logotree.basturma.kiev.ua';
const modes = {
  photo:'Turn a photo or brand mark into a shoppable image. Use it as a homepage banner or a campaign visual.',
  text:'Spell out a short offer such as HOT SALE. Add it above a product collection or to a landing page.',
  sphere:'Let visitors spin through a product collection. Use it for a launch or an interactive category display.',
  occasion:'Recommend products for a specific plan. Add a shortlist to a guide, event page or gift roundup.',
  snake:'Steer the product snake, collect sale cards and grow your score. Use the arrow keys or on-screen controls.',
  tanks:'Move with the arrows, dodge the pursuing tank’s product-photo shots, and fire back with Space or Fire.',
  traveler:'Walk a block-built traveler through a virtual fitting room. Use the arrow keys or WASD, drag to turn, and change outfits made from product photos.',
  palette:'Pull colors from a photo and show products in those tones. Use it to build a shop-the-look or mood board.',
};
const occasions = [
  ['An evening with friends', /drink|spirits|dining|restaurant|pizza|game|gift card/i],
  ['A trip to the cinema', /cinema|movie|theatre|theater|popcorn|regal|amc/i],
  ['Dinner for two', /dining|restaurant|italian|steak|food|wine|spirits/i],
  ['A birthday surprise', /birthday|gift card|ring|necklace|earring|watch/i],
  ['A housewarming', /wall panel|skirting|home|decor|house|garden/i],
  ['A weekend getaway', /hotel|travel|airline|luggage|adventure|watch/i],
  ['A picnic in the park', /picnic|outdoor|food|grocery|drink|water/i],
  ['A rainy afternoon', /book|movie|coffee|craft|game|tea/i],
  ['Movie night at home', /movie|cinema|stream|pizza|snack|popcorn/i],
  ['A coffee catch-up', /coffee|starbucks|cafe|bakery|tea/i],
  ['A family day out', /family|zoo|museum|theme park|adventure|ice cream/i],
  ['A road trip', /fuel|gas|tire|travel|car wash|garage|automotive/i],
  ['A day at the beach', /beach|swim|sunglass|sandal|outdoor|dive watch/i],
  ['A hiking trip', /hike|hiking|outdoor|boots|trail|garmin|adventure/i],
  ['Back to school', /school|book|backpack|stationery|office|electronics/i],
  ['A first apartment', /home|decor|furniture|wall panel|skirting|hardware/i],
  ['A home makeover', /wall panel|skirting|architrave|trim|paint|floor/i],
  ['A wedding gift', /wedding|jewel|ring|necklace|eGift|gift card/i],
  ['An anniversary', /jewel|necklace|ring|watch|dining|spa/i],
  ['A graduation', /graduation|watch|pen|electronics|gift card/i],
  ['A team celebration', /restaurant|pizza|dining|bowling|gift card|beverage/i],
  ['A thank-you gift', /thank you|gift card|chocolate|flower|jewel/i],
  ['A game night', /game|gaming|xbox|playstation|nintendo|pizza/i],
  ['A sports fan', /sport|nike|adidas|fan|fanatics|garmin|jersey/i],
  ['A fitness reset', /garmin|fitness|sport|active|athletic|gym/i],
  ['A quiet spa day', /spa|beauty|salon|massage|wellness|skincare/i],
  ['A style refresh', /apparel|clothing|fashion|shoes|watch|accessor/i],
  ['A gift for a watch lover', /watch|watch strap|chronograph|diver/i],
  ['A jewelry gift', /jewel|bracelet|earring|necklace|pendant|ring/i],
  ['An alcohol-free gathering', /alcohol.free|non.alcohol|sentia|botanical|soft drink/i],
];
occasions.forEach(([label], index) => $('occasion').add(new Option(label, index)));

const sharedSettingIds=['count','rotation','angle','contrast','saturation','brightness','border','corners'];
const sharedSettingDefaults={count:'18',rotation:'upright',angle:'8',contrast:'100',saturation:'100',brightness:'100',border:'1',corners:'6'};
const sphereSettingDefaults={count:'100',rotation:'random',angle:'15',contrast:'115',saturation:'122',brightness:'100',border:'1',corners:'6'};
const savedModeSettings=new Map();
let settingsMode='text';
function readModeSettings(){return Object.fromEntries(sharedSettingIds.map(id=>[id,$(id).value]));}
function writeModeSettings(settings){
  for(const id of sharedSettingIds){
    $(id).value=settings[id];
    const unit=['contrast','saturation','brightness'].includes(id)?'%':id==='angle'?'°':['border','corners'].includes(id)?' px':'';
    const output=$(id+'-value');
    if(output)output.value=$(id).value+unit;
  }
}
function switchModeSettings(nextMode){
  if(settingsMode===nextMode)return;
  savedModeSettings.set(settingsMode,readModeSettings());
  settingsMode=nextMode;
  writeModeSettings(savedModeSettings.get(nextMode)||(nextMode==='sphere'?sphereSettingDefaults:sharedSettingDefaults));
}

let source = 'shared', sharedCatalog, linkedCatalog, csvCatalog, photoFile, defaultPhoto = false;
let generation = 0, current, dispose, timer;
const examples = [
  ['text','text','A sale headline made of products','Build a clickable word from your catalog photos.','SALE'],
  ['mosaic','photo','A collection you can shop','Turn a photo into an interactive storefront.'],
  ['outfit','outfit','A playful fitting room','Try patterns and colors on a 3D avatar.'],
  ['sphere','sphere','Spin to discover','Explore a product collection from every angle.'],
  ['checkout','photo','A finishing touch at checkout','Concept: show a small selection of extras beside the order summary.'],
  ['snake','snake','Play for a snack','Turn your product feed into a quick storefront game.'],
  ['reward','snake','A reward for winning','Concept: offer a checkout code after a successful game.'],
  ['meme','text','A snack mosaic to share','Send friends a phrase made from product photos.','MIDNIGHT SNACK'],
  ['share','photo','A postcard with a promo code','Concept: share a product mosaic with a checkout code.']
];
let slide=0;

function showExample(index) {
  slide=(index+examples.length)%examples.length;
  const [asset,mode,title,description,phrase]=examples[slide];
  $('example-picture').src='/release-assets/studio-example-'+asset+'.jpg';
  $('example-picture').alt=title;
  $('example-title').textContent=title;
  $('example-text').textContent=description;
  $('example-count').textContent=(slide+1)+' / '+examples.length;
  const query=new URLSearchParams({format:mode});
  if(phrase)query.set('text',phrase);
  $('example-create').href='/free-for-your-site/?'+query+'#studio-build-settings';
  $('example-create').textContent='Try '+$('mode').querySelector('option[value="'+mode+'"]').textContent+' ↑';
}

function applyExample(params){
  const requestedMode=params.get('format');
  const mode=requestedMode==='silhouette'?'photo':requestedMode;
  if(![...$('mode').options].some(option=>option.value===mode))return false;
  $('mode').value=mode;
  const phrase=params.get('text');
  if(phrase&&mode==='text')$('text').value=phrase.slice(0,26);
  return true;
}

const compact = product => {
  const trim = (value, length) => String(value ?? '').slice(0,length);
  return {id:trim(product.id,160), title:trim(product.title,200), imageUrl:publicUrl(trim(product.imageUrl,2200)),
    sourceImageUrl:publicUrl(trim(product.sourceImageUrl,2200)), url:publicUrl(trim(product.url,2200)),
    price:trim(product.price,24),currency:trim(product.currency,8),sku:trim(product.sku,80)};
};

async function request(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'The product feed is unavailable.');
  return data;
}

async function initAccess() {
  try {
    const data = await request(api+'?mine=1');
    linkedCatalog = data.items;
    document.querySelector('[name=source][value=mine]').disabled = false;
    $('access-hint').textContent = 'Use the feed linked to your profile or upload a CSV for this widget.';
  } catch (error) {
    $('access-hint').textContent = error.message;
    const link = document.createElement('a');
    link.href = '/game/office/?profile=1';
    link.textContent = ' Open your profile.';
    $('access-hint').append(link);
  }
}

function visibleSettings() {
  const mode = $('mode').value;
  const isMosaic = ['photo','text'].includes(mode);
  const isOutfit=mode==='outfit';
  $('zoom').max=isMosaic?'800':'230';
  document.body.classList.toggle('outfit-mode',isOutfit);
  document.body.classList.toggle('mosaic-preview-mode',isMosaic);
  $('mode-help').textContent=isOutfit?'Design a top and bottom and try them on an interactive avatar.':modes[mode];
  $('photo-example').hidden=Boolean(photoFile)&&!defaultPhoto;
  if(defaultPhoto)$('photo-example').textContent='Using the Einstein portrait by default. Upload another image to replace it.';
  $('photo-settings').hidden=!['photo','palette'].includes(mode);
  $('text-settings').hidden=mode!=='text';
  $('occasion-settings').hidden=mode!=='occasion';
  $('mosaic-settings').hidden=!isMosaic;
  $('text-stroke-settings').hidden=mode!=='text';
  $('count-settings').hidden=isMosaic;
  $('custom-feed').hidden=source!=='mine';
}

async function catalog() {
  if (source==='mine') {
    const own = csvCatalog ?? linkedCatalog;
    if (!own?.length) throw new Error('Upload a CSV to use your own products.');
    return own;
  }
  sharedCatalog ??= request(api).then(data=>data.items).catch(error=>{sharedCatalog=undefined;throw error;});
  return sharedCatalog;
}

const rgbHex = rgb => rgb.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');
const metric = (a,b) => (a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2;
const ownColors = new Map();

async function sampleProductColor(product) {
  if (Array.isArray(product.color) && product.color.length===3 && product.color.every(Number.isFinite)) return product.color;
  const url=publicUrl(product.imageUrl);
  if (!ownColors.has(url)) {
    ownColors.set(url,new Promise(resolve=>{
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.referrerPolicy = 'no-referrer';
      const timeout = setTimeout(()=>resolve(null),2500);
      image.onload=()=>{
        clearTimeout(timeout);
        const sample=document.createElement('canvas');
        sample.width=sample.height=1;
        const ctx=sample.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(image,0,0,1,1);
        try {resolve([...ctx.getImageData(0,0,1,1).data].slice(0,3));} catch {resolve(null);}
      };
      image.onerror=()=>{clearTimeout(timeout);resolve(null);};
      image.src=url;
    }));
  }
  return ownColors.get(url);
}

async function paletteCandidates(items) {
  const limit=Number($('candidates').value);
  const candidates = items.some(item=>item.color) ? items.slice(0,limit) : items.slice(0,Math.min(limit,36));
  return Promise.all(candidates.map(async item=>({item,color:await sampleProductColor(item)})));
}

function rgbaSample(image, width, height) {
  const canvas=document.createElement('canvas');
  canvas.width=width;
  canvas.height=height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0,width,height);
  return ctx.getImageData(0,0,width,height).data;
}

function sampleLogo(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=320;
  const ctx=canvas.getContext('2d');
  ctx.strokeStyle='#276249';
  ctx.lineWidth=18;
  ctx.lineCap='round';
  ctx.beginPath();
  ctx.moveTo(160,273);ctx.lineTo(160,142);ctx.stroke();
  ctx.beginPath();ctx.moveTo(124,274);ctx.lineTo(196,274);ctx.stroke();
  for(const [x,y,angle,color] of [[160,95,0,'#e8a542'],[110,165,-.88,'#4b9b72'],[210,165,.88,'#80ae58']]){
    ctx.fillStyle=color;
    ctx.beginPath();ctx.ellipse(x,y,29,46,angle,0,Math.PI*2);ctx.fill();
  }
  return canvas;
}

async function pixels(mode) {
  const max = Number($('density').value);
  if (mode==='text') {
    const text = $('text').value.trim().replace(/\s+/g,' ');
    if (!text || text.split(' ').length>2) throw new Error('Enter one or two words.');
    if($('text-stroke').value==='single') {
      const grid=singleTileText(text);
      if(grid)return {...grid,singleStroke:true};
    }
    const sample=document.createElement('canvas');
    const ctx=sample.getContext('2d',{willReadFrequently:true});
    const font='900 120px Arial, sans-serif';
    const words=text.split(' ');
    const lines=words.length===2 && text.length>11 ? words : [text];
    ctx.font=font;
    const measured=Math.max(...lines.map(line=>ctx.measureText(line).width));
    const width=Math.ceil(measured)+24;
    const height=145*lines.length+10;
    const cols=Math.min(max,Math.max(12,Math.ceil(width/height*max)));
    const rows=Math.min(max,Math.max(7,Math.ceil(height/width*cols)));
    sample.width=width;
    sample.height=height;
    ctx.font=font;
    ctx.fillStyle='#205a44';
    ctx.textAlign='center';
    ctx.textBaseline='alphabetic';
    lines.forEach((line,index)=>ctx.fillText(line,width/2,119+index*145));
    const original=ctx.getImageData(0,0,width,height).data;
    const data=new Uint8ClampedArray(cols*rows*4);
    // Integrate glyph coverage over each cell. This also works when a cell
    // is wider than a thin stroke and a point sample would miss the glyph.
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
      const left=Math.floor(x*width/cols),right=Math.ceil((x+1)*width/cols);
      const top=Math.floor(y*height/rows),bottom=Math.ceil((y+1)*height/rows);
      let alpha=0;
      for(let py=top;py<bottom;py++)for(let px=left;px<right;px++)alpha+=original[(py*width+px)*4+3];
      if(alpha>=(right-left)*(bottom-top)*22)data.set([32,90,68,255],(y*cols+x)*4);
    }
    if(!data.some((value,index)=>index%4===3&&value))throw new Error('Enter text containing at least one visible letter, digit or symbol.');
    return {width:cols,data};
  }
  if (photoFile&&(photoFile.size>2*1024*1024 || !/^image\/(png|jpeg|webp|gif|avif|bmp)$/.test(photoFile.type))) {
    throw new Error('Choose a supported image up to 2 MB.');
  }
  const photo = photoFile?await createImageBitmap(photoFile):sampleLogo();
  try {
    const scale=max/Math.max(photo.width,photo.height);
    const width=Math.max(1,Math.round(photo.width*scale));
    const height=Math.max(1,Math.round(photo.height*scale));
    const data=rgbaSample(photo,width,height);
    const amount=Number($('detail').value)/100;
    if(amount) {
      const original=new Uint8ClampedArray(data);
      for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++)for(let c=0;c<3;c++) {
        const i=(y*width+x)*4+c;
        const average=(original[i-4]+original[i+4]+original[i-width*4]+original[i+width*4])/4;
        data[i]=original[i]+amount*(original[i]-average)*1.5;
      }
    }
    return {width,data};
  } finally { photo.close?.(); }
}

function mappedProduct(rgb, candidates, index) {
  const matched = [];
  for (const candidate of candidates) {
    if (!candidate.color) continue;
    const score=metric(rgb,candidate.color);
    const insert=matched.findIndex(entry=>entry.score>score);
    if (insert>=0) matched.splice(insert,0,{candidate,score});
    else if(matched.length<4) matched.push({candidate,score});
    if (matched.length>4) matched.pop();
  }
  const close = matched.filter(entry=>entry.score<=matched[0].score+Number($('tint-match').value));
  if (close.length) return close[index%close.length].candidate.item;
  return candidates[index%candidates.length].item;
}

async function buildMosaic(mode, products) {
  const {width,data,singleStroke} = await pixels(mode);
  if(singleStroke) {
    const limit=Math.min(products.length,Number($('candidates').value),60);
    const selected=Array.from({length:limit},(_,i)=>products[Math.floor(i*products.length/limit)]);
    let tile=0;
    const cells=Array.from({length:data.length/4},(_,i)=>{
      if(!data[i*4+3])return null;
      const index=tile++%selected.length;
      return [index,rgbHex(selected[index].color?.length===3?selected[index].color:[230,230,230])];
    });
    return {mode,products:selected.map(compact),cells,cols:width,gap:Number($('gap').value),tint:Number($('tint').value)};
  }
  const candidates=await paletteCandidates(products);
  const used=[],indices=new Map(),buckets=new Map(),cells=[];
  for (let i=0;i<data.length;i+=4) {
    const rgb=[data[i],data[i+1],data[i+2]];
    if (data[i+3]<45 || (mode==='silhouette'&&Math.min(...rgb)>223)) {cells.push(null);continue;}
    if (mode==='silhouette') rgb.splice(0,3,31,64,52);
    const key=rgb.map(ch=>ch>>5).join('');
    const count=buckets.get(key)||0;
    buckets.set(key,count+1);
    const item=mappedProduct(rgb,candidates,(count*13+Math.floor(i/4))%991);
    if (!indices.has(item) && used.length<60) {
      indices.set(item,used.length);
      used.push(compact(item));
    }
    const index=indices.get(item) ?? Math.floor(i/4)%used.length;
    cells.push([index,rgbHex(rgb)]);
  }
  if (!used.length) throw new Error('The image has no visible tiles for this format.');
  return {mode,products:used,cells,cols:width,gap:Number($('gap').value),tint:Number($('tint').value)};
}

async function buildPalette(products, count) {
  const {data}=await pixels('palette');
  const colors=new Map();
  for (let i=0;i<data.length;i+=4) {
    const rgb=[data[i],data[i+1],data[i+2]];
    if (data[i+3]<64 || Math.min(...rgb)>240) continue;
    const id=rgb.map(ch=>ch>>5).join('');
    const bucket=colors.get(id)??{count:0,rgb};
    bucket.count++;
    colors.set(id,bucket);
  }
  const palette=[...colors.values()].sort((a,b)=>b.count-a.count).slice(0,6);
  if (!palette.length) throw new Error('Choose a photo with visible colors.');
  const candidates = await paletteCandidates(products);
  const selected = [], swatches = [];
  const remaining = [...candidates];
  for (let i=0;i<Math.min(count,candidates.length);i++) {
    const {rgb} = palette[i%palette.length];
    const item = mappedProduct(rgb,remaining,0);
    selected.push(compact(item));
    swatches.push(rgbHex(rgb));
    remaining.splice(remaining.findIndex(x=>x.item===item),1);
  }
  return {mode:'palette',products:selected,swatches,summary:'Shop the colors in this photo.'};
}

function chooseProducts(mode, products, count) {
  if (mode==='occasion') {
    const [label, match] = occasions[Number($('occasion').value)];
    const exact = products.filter(item=>match.test([item.title,item.category].join(' ')));
    if (!exact.length) {
      return {mode,products:products.slice(0,count).map(compact),summary:label+' · No matching items in this feed. Browse the catalog selection below.'};
    }
    return {mode,products:exact.slice(0,count).map(compact),summary:label};
  }
  const selection = products.slice(0,mode==='snake'||mode==='tanks'?Math.min(12,count):count);
  return {mode,products:selection.map(compact)};
}

async function generate() {
  const start=performance.now(), token=++generation, mode=$('mode').value;
  current=undefined;
  setSiteView(false);
  setActions(false);
  $('embed-box').hidden=true;
  if(mode==='outfit') {
    dispose?.();
    dispose=mountOutfit($('widget'),catalog);
    $('embed').disabled=false;
    $('studio-site-view').disabled=false;
    $('status').textContent='';
    return;
  }
  $('status').textContent='Preparing your widget…';
  try {
    const raw=await catalog();
    const images=new Set();
    const products=raw.filter(item=>{
      const url=publicUrl(item.imageUrl);
      if (!url||!item.title||images.has(url)) return false;
      images.add(url);
      return true;
    });
    if (!products.length) throw new Error('This feed has no product images.');
    const count=Number($('count').value);
    const model=['photo','text'].includes(mode) ? await buildMosaic(mode,products) :
      mode==='palette'?await buildPalette(products,count):chooseProducts(mode,products,count);
    if (token!==generation) return;
    Object.assign(model,{
      zoom:model.cells?100:Number($('zoom').value),hints:$('hints').value,sharpness:$('sharpness').value,
      rotation:$('rotation').value,contrast:Number($('contrast').value),
      angle:Number($('angle').value),saturation:Number($('saturation').value),brightness:Number($('brightness').value),
      border:Number($('border').value),corners:Number($('corners').value),
    });
    dispose?.();
    dispose=renderWidget(model,$('widget'),{openProduct:openStudioProduct});
    $('used-count').textContent=String(model.products.length);
    $('tile-count').textContent=String(model.cells?.filter(Boolean).length??$('widget').querySelectorAll('img').length);
    $('source-count').textContent=String(products.length);
    $('build-time').textContent=Math.round(performance.now()-start)+' ms';
    current=model;
    if(autoFit)fitPreview();else updatePresentation();
    setActions(true);
    $('status').textContent='';
  } catch(error) {
    if (token===generation) {
      dispose?.();
      $('widget').replaceChildren();
      $('status').textContent=error.message||'Could not build the widget.';
    }
  }
}

$('mode').onchange=()=>{switchModeSettings($('mode').value);visibleSettings();void generate();};
$('occasion').onchange=()=>void generate();
$('generate').onclick=()=>void generate();
$('image').onchange=event=>{photoFile=event.target.files[0];defaultPhoto=false;visibleSettings();void generate();};
for(const radio of document.querySelectorAll('[name=source]')) {
  radio.onchange=()=>{source=radio.value;visibleSettings();if($('mode').value!=='outfit')void generate();};
}
$('feed-file').onchange=async event=>{
  const file=event.target.files[0];
  if (!file) return;
  const token=++generation;
  $('embed').disabled=true;
  $('status').textContent='Reading your product feed…';
  try {
    const data=await request(api,{method:'POST',headers:{'Content-Type':'text/csv; charset=utf-8'},body:file});
    if (token!==generation) return;
    csvCatalog=data.items;
    if($('mode').value==='outfit')$('status').textContent='Product feed ready.';
    else await generate();
  } catch(error) {
    if (token===generation) $('status').textContent=error.message;
  }
};
for(const id of ['density','gap','tint','count','candidates','contrast','zoom','angle','detail','tint-match','saturation','brightness','border','corners']) {
  $(id).oninput=()=>{
    const unit=['tint','contrast','zoom','detail','saturation','brightness'].includes(id)?'%':id==='angle'?'°':['border','corners'].includes(id)?' px':'';
    $(id+'-value').value=$(id).value+unit;
    if(id==='zoom') {autoFit=false;updatePresentation();return;}
    clearTimeout(timer);
    timer=setTimeout(generate,220);
  };
}

const viewport=document.querySelector('.preview-viewport');
let autoFit=true;
const pan={x:0,y:0};
const pointers=new Map();
let moved=false;

function changeMosaicZoom(value,clientX,clientY){
  if(!current?.cells)return;
  const zoom=$('zoom');
  const old=Number(zoom.value);
  const next=Math.round(Math.min(Number(zoom.max),Math.max(Number(zoom.min),value)));
  if(next===old)return;
  if(Number.isFinite(clientX)&&Number.isFinite(clientY)){
    const bounds=$('widget').querySelector('.widget-content').getBoundingClientRect();
    const ratio=1-next/old;
    pan.x+=(clientX-bounds.left-bounds.width/2)*ratio;
    pan.y+=(clientY-bounds.top-bounds.height/2)*ratio;
  }
  zoom.value=String(next);
  zoom.oninput();
}
viewport.addEventListener('wheel',event=>{
  if(!current?.cells||event.deltaY===0)return;
  event.preventDefault();
  const delta=event.deltaMode===1?event.deltaY*16:event.deltaY;
  changeMosaicZoom(Number($('zoom').value)*Math.exp(-delta*.002),event.clientX,event.clientY);
},{passive:false});
viewport.addEventListener('pointerdown',event=>{
  if(!current?.cells||event.button!==0||event.target.closest('a,button,input'))return;
  if(!pointers.size)moved=false;
  pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
});
viewport.addEventListener('pointermove',event=>{
  const previous=pointers.get(event.pointerId);
  if(!previous||!current?.cells)return;
  const next={x:event.clientX,y:event.clientY};
  const other=[...pointers].find(([id])=>id!==event.pointerId)?.[1];
  const dx=next.x-previous.x,dy=next.y-previous.y;
  if(!moved&&!other&&Math.hypot(dx,dy)<4)return;
  moved=true;
  pointers.set(event.pointerId,next);
  if(!viewport.hasPointerCapture(event.pointerId))viewport.setPointerCapture(event.pointerId);
  if(other){
    const before=Math.hypot(previous.x-other.x,previous.y-other.y);
    const after=Math.hypot(next.x-other.x,next.y-other.y);
    pan.x+=dx/2;pan.y+=dy/2;
    if(before>0)changeMosaicZoom(Number($('zoom').value)*after/before,(next.x+other.x)/2,(next.y+other.y)/2);
  } else {
    pan.x+=dx;pan.y+=dy;
  }
  updatePresentation();
});
for(const type of ['pointerup','pointercancel','lostpointercapture']){
  window.addEventListener(type,event=>{pointers.delete(event.pointerId);});
}
viewport.addEventListener('click',event=>{
  if(!moved||!current?.cells||event.detail===0)return;
  event.preventDefault();
  event.stopImmediatePropagation();
  moved=false;
},true);
viewport.addEventListener('dragstart',event=>{
  if(current?.cells)event.preventDefault();
});

function fitPreview(){
  const content=$('widget').querySelector('.widget-content');
  if(!autoFit||!current||!content||!viewport.clientHeight)return;
  const art=content.querySelector('.mosaic')||content;
  viewport.scrollTo(0,0);
  content.style.removeProperty('transform');
  content.style.setProperty('--widget-zoom',1);
  pan.x=pan.y=0;
  const bounds=art.getBoundingClientRect();
  const zoom=$('zoom');
  const heightScale=(viewport.clientHeight-48)/Math.max(1,bounds.height);
  const widthScale=(viewport.clientWidth-24)/Math.max(1,bounds.width);
  zoom.value=String(Math.max(10,Math.min(100,Math.floor(100*Math.min(heightScale,widthScale)))));
  $('zoom-value').value=zoom.value+'%';
  updatePresentation();
}
$('fit-preview').onclick=()=>{autoFit=true;fitPreview();};
new ResizeObserver(fitPreview).observe(viewport);
$('example-prev').onclick=()=>showExample(slide-1);
$('example-next').onclick=()=>showExample(slide+1);
const examplePicture=$('example-picture');
let exampleSwipe;
examplePicture.draggable=false;
examplePicture.addEventListener('pointerdown',event=>{
  if(event.pointerType!=='touch'||!event.isPrimary)return;
  exampleSwipe={id:event.pointerId,x:event.clientX,y:event.clientY};
  examplePicture.setPointerCapture(event.pointerId);
});
examplePicture.addEventListener('pointerup',event=>{
  if(exampleSwipe?.id!==event.pointerId)return;
  const dx=event.clientX-exampleSwipe.x,dy=event.clientY-exampleSwipe.y;
  if(Math.abs(dx)>45&&Math.abs(dx)>1.4*Math.abs(dy))showExample(slide+(dx<0?1:-1));
});
examplePicture.addEventListener('lostpointercapture',()=>{exampleSwipe=null;});
$('example-create').onclick=event=>{
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  if(!applyExample(new URL(event.currentTarget.href).searchParams))return;
  event.preventDefault();
  $('mode').closest('details').open=true;
  visibleSettings();
  void generate();
  $('studio-build-settings').scrollIntoView({block:'nearest'});
  $('mode').focus({preventScroll:true});
};
showExample(0);

const productDialog=$('studio-product-dialog');
function openStudioProduct(product){
  const content=$('studio-product-content');
  const picture=new Image();
  picture.alt=product.title;
  picture.referrerPolicy='no-referrer';
  const thumbnail=publicUrl(product.imageUrl);
  const original=publicUrl(product.sourceImageUrl);
  picture.src=original||thumbnail;
  picture.onerror=()=>{
    picture.onerror=null;
    if(thumbnail&&picture.src!==thumbnail)picture.src=thumbnail;
  };
  const title=document.createElement('h2');
  title.id='studio-product-title';
  title.textContent=product.title;
  content.replaceChildren(picture,title);
  if(product.sku){
    const sku=document.createElement('small');
    sku.textContent='SKU: '+product.sku;
    content.append(sku);
  }
  if(product.price){
    const price=document.createElement('strong');
    price.textContent=[product.price,product.currency].filter(Boolean).join(' ');
    content.append(price);
  }
  const url=publicUrl(product.url);
  if(url){
    const link=document.createElement('a');
    link.href=url;link.target='_blank';link.rel='noopener noreferrer sponsored';
    link.textContent='Open product ↗';
    content.append(link);
  }
  productDialog.showModal();
}
productDialog.addEventListener('click',event=>{
  if(event.target===productDialog)productDialog.close();
});

function setActions(enabled) {
  for (const id of ['fit-preview','zoom','jpeg','share','embed','studio-site-view']) $(id).disabled=!enabled;
  if (!enabled) {
    for (const id of ['used-count','tile-count','source-count','build-time']) $(id).textContent='—';
  }
}

function updatePresentation() {
  const zoom=Number($('zoom').value);
  $('preview-zoom').textContent=zoom+'%';
  if (!current) return;
  if(!current.cells)current.zoom=zoom;
  current.hints=$('hints').value;
  const surface=$('widget').querySelector('.widget-surface');
  surface.dataset.zoom=String(zoom);
  surface.dataset.hints=current.hints;
  const content=surface.querySelector('.widget-content');
  content.style.setProperty('--widget-zoom',current.cells?1:zoom/100);
  if(current.cells)content.style.transform='translate('+pan.x+'px,'+pan.y+'px) scale('+zoom/100+')';
  $('embed-box').hidden=true;
}

$('hints').onchange=updatePresentation;
for (const id of ['sharpness','rotation','text-stroke']) $(id).onchange=()=>void generate();
function applyText(){
  clearTimeout(timer);
  void generate();
}
$('apply-text').onclick=applyText;
$('text').addEventListener('keydown',event=>{
  if(event.key==='Enter'&&!event.isComposing){
    event.preventDefault();
    applyText();
  }
});
const frameMeter = $('fps');
let lastFrameSample=0, frames=0;
function countFrame(now) {
  if (!lastFrameSample) lastFrameSample=now;
  frames++;
  if (now-lastFrameSample>=1000) {
    frameMeter.textContent=current ? Math.round(frames*1000/(now-lastFrameSample))+' FPS' : '—';
    frames=0;lastFrameSample=now;
  }
  requestAnimationFrame(countFrame);
}
requestAnimationFrame(countFrame);

function download(file) {
  const link=document.createElement('a');
  link.href=URL.createObjectURL(file);
  link.download=file.name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}

async function exportAction(share) {
  if (!current) return;
  const surface=$('widget').querySelector('.widget-surface');
  $('status').textContent='Preparing JPEG…';
  try {
    const {file,missing}=await exportJPEG(surface);
    const notice=missing ? ' Some photos could not be included by their image host.' : '';
    if (!share) {
      download(file);
      $('status').textContent='JPEG ready.'+notice;
      return;
    }
    const data={title:'Made with Logo Tree',files:[file]};
    if (navigator.canShare?.(data) && navigator.userActivation?.isActive !== false) {
      await navigator.share(data);
      $('status').textContent=notice.trim();
      return;
    }
    download(file);
    $('status').textContent='Attach the downloaded JPEG in your mail app.'+notice;
    location.href='mailto:?subject='+encodeURIComponent('Made with Logo Tree')+
      '&body='+encodeURIComponent('I made this widget with Logo Tree. The preview is in the attached JPEG.');
  } catch(error) {
    $('status').textContent=error.name==='AbortError'?'':error.message;
  }
}
$('jpeg').onclick=()=>void exportAction(false);
$('share').onclick=()=>void exportAction(true);

const siteFrame=$('studio-site-frame');
function widgetUrl(){
  let model=current;
  if($('mode').value==='outfit'&&dispose?.snapshot){
    const {snapshot,products}=dispose.snapshot();
    model={mode:'outfit-snapshot',snapshot,products:products.filter(product=>product.title&&publicUrl(product.imageUrl)).map(compact)};
  }
  if(!model)return null;
  const payload=encodeWidget(model);
  if(payload.length>240000){
    $('status').textContent='This widget is too large to embed. Use fewer products or tiles.';
    return null;
  }
  return site+'/feed-mosaic/studio-widget#'+payload;
}

function setSiteView(show){
  if(show){
    const url=widgetUrl();
    if(!url)return;
    siteFrame.src=url;
  }
  $('studio-site-preview').hidden=!show;
  document.body.classList.toggle('studio-site-view-active',show);
  $('studio-edit-view').setAttribute('aria-pressed',String(!show));
  $('studio-site-view').setAttribute('aria-pressed',String(show));
  if(!show&&siteFrame.hasAttribute('src'))siteFrame.removeAttribute('src');
}
$('studio-edit-view').onclick=()=>setSiteView(false);
$('studio-site-view').onclick=()=>setSiteView(true);
window.addEventListener('message',event=>{
  if(event.source!==siteFrame.contentWindow||event.origin!==site||event.data?.type!=='logotree-widget-size')return;
  if(Number.isFinite(event.data.height))siteFrame.style.height=Math.min(2400,Math.max(150,event.data.height+2))+'px';
});

$('embed').onclick=()=>{
  const url=widgetUrl();
  if(!url)return;
  $('embed-code').value=`<script>(()=>{const script=document.currentScript,frame=document.createElement('iframe');frame.title='Logo Tree product widget';frame.src=${JSON.stringify(url)};frame.loading='lazy';frame.style.cssText='display:block;width:100%;height:540px;border:0';window.addEventListener('message',event=>{if(event.source===frame.contentWindow&&event.origin===${JSON.stringify(site)}&&event.data?.type==='logotree-widget-size'&&Number.isFinite(event.data.height)){frame.style.height=Math.min(2400,Math.max(150,event.data.height+2))+'px'}});script.after(frame)})()<\x2fscript>`;
  $('embed-box').hidden=false;
  $('embed-code').focus();
  $('embed-code').select();
};
$('copy').onclick=async()=>{
  try {await navigator.clipboard.writeText($('embed-code').value);$('copy').textContent='Copied';}
  catch {$('embed-code').focus();$('embed-code').select();}
};

async function initializeStudio(){
  if(applyExample(new URLSearchParams(location.search)))$('studio-build-settings').open=true;
  switchModeSettings($('mode').value);
  visibleSettings();
  void initAccess();
  try{
    const response=await fetch(new URL('./studio-default-einstein.jpg',import.meta.url));
    if(!response.ok)throw new Error('The default image could not be loaded.');
    const image=await response.blob();
    photoFile=new File([image],'einstein.jpg',{type:image.type||'image/jpeg'});
    defaultPhoto=true;
  }catch(error){console.warn('Using the built-in sample image instead of the default mosaic photo.',error);}
  visibleSettings();
  void generate();
}
void initializeStudio();
