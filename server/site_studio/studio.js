import {singleTileText} from './studio-text-grid.js?v=1';
import {mountOutfit} from './studio-outfit.js?v=12';
import {encodeWidget, publicUrl, renderWidget} from './studio-widget.js?v=4';
import {exportJPEG} from './studio-jpeg.js?v=1';

const $ = id => document.getElementById(id);
const api = '/feed-mosaic/studio-catalog';
const site = 'https://logotree.basturma.kiev.ua';
const modes = {
  photo:'Turn a photo or brand mark into a shoppable image. Use it as a homepage banner or a campaign visual.',
  text:'Spell out a short offer such as HOT SALE. Add it above a product collection or to a landing page.',
  sphere:'Let visitors spin through a product collection. Use it for a launch or an interactive category display.',
  occasion:'Recommend products for a specific plan. Add a shortlist to a guide, event page or gift roundup.',
  snake:'Let visitors collect SALE cards. Use this game on a promotion page or in a newsletter landing page.',
  tanks:'Line up shots in a retro mini game made with product cards. Add it to an arcade or campaign page.',
  silhouette:'Turn a bright-background image into a bold cutout made of products. Use it as a badge or campaign illustration.',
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

let source = 'shared', sharedCatalog, linkedCatalog, csvCatalog, photoFile;
let generation = 0, current, dispose, timer;
const examples = [
  ['photo','A portrait for a campaign','Turn a photo of friends into a shoppable banner for a gift guide.'],
  ['text','A headline made of products','Put a short sale message above the collection it promotes.'],
  ['sphere','A collection visitors can spin','Let people rotate a new collection from every side.'],
  ['silhouette','A bold shape for a landing page','Turn a landmark, profile or simple photo into a recognizable cutout.'],
  ['palette','Shop the colors in a photo','Match the tones of an outfit or room to items from the feed.'],
  ['occasion','Recommendations for a night out','Use a compact carousel to illustrate what to bring or buy.'],
  ['snake','A game for a sale page','Let visitors collect product cards as they play.'],
  ['tanks','An arcade corner for a campaign','Turn product cards into playable pieces for a short challenge.'],
  ['traveler','An interactive fitting room','Dress a traveler with different product photos on the hat, jacket and trousers.'],
];
let slide = 0;

function showExample(index) {
  slide = (index+examples.length)%examples.length;
  const [,title,description] = examples[slide];
  $('example-picture').style.setProperty('--example-position', (slide%3)*50+'% '+Math.floor(slide/3)*50+'%');
  $('example-picture').setAttribute('aria-label',title);
  $('example-title').textContent=title;
  $('example-text').textContent=description;
  $('example-count').textContent=(slide+1)+' / '+examples.length;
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
  const isMosaic = ['photo','text','silhouette'].includes(mode);
  const isOutfit=mode==='outfit';
  document.body.classList.toggle('outfit-mode',isOutfit);
  $('mode-help').textContent=isOutfit?'Design a top and bottom and try them on an interactive avatar.':modes[mode];
  $('photo-settings').hidden=!['photo','silhouette','palette'].includes(mode);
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
        if($('text-stroke').value==='single') {
      const grid=singleTileText(text);
      if(grid)return grid;
    }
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

async function pixels(mode) {
  const max = Number($('density').value);
  if (mode==='text') {
    const text = $('text').value.trim().replace(/\s+/g,' ');
    if (!text || text.split(' ').length>2) throw new Error('Enter one or two words.');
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
  if (!photoFile) throw new Error('Choose a photo or logo to build this widget.');
  if (photoFile.size>2*1024*1024 || !/^image\/(png|jpeg|webp|gif|avif|bmp)$/.test(photoFile.type)) {
    throw new Error('Choose a supported image up to 2 MB.');
  }
  const photo = await createImageBitmap(photoFile);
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
  } finally { photo.close(); }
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
  const {width,data} = await pixels(mode);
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
  const wantsPhoto=['photo','silhouette','palette'].includes(mode);
  current=undefined;
  setActions(false);
  $('embed-box').hidden=true;
  if(mode==='outfit') {
    dispose?.();
    dispose=mountOutfit($('widget'),catalog);
    $('status').textContent='';
    return;
  }
  if (wantsPhoto&&!photoFile) {
    dispose?.();
    $('widget').replaceChildren();
    $('status').textContent='Choose a photo or logo to build the preview.';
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
    const model=['photo','text','silhouette'].includes(mode) ? await buildMosaic(mode,products) :
      mode==='palette'?await buildPalette(products,count):chooseProducts(mode,products,count);
    if (token!==generation) return;
    Object.assign(model,{
      zoom:Number($('zoom').value),hints:$('hints').value,sharpness:$('sharpness').value,
      rotation:$('rotation').value,contrast:Number($('contrast').value),
      angle:Number($('angle').value),saturation:Number($('saturation').value),brightness:Number($('brightness').value),
      border:Number($('border').value),corners:Number($('corners').value),
    });
    dispose?.();
    dispose=renderWidget(model,$('widget'));
    $('used-count').textContent=String(model.products.length);
    $('tile-count').textContent=String(model.cells?.filter(Boolean).length??$('widget').querySelectorAll('img').length);
    $('source-count').textContent=String(products.length);
    $('build-time').textContent=Math.round(performance.now()-start)+' ms';
    current=model;
    fitPreview();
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

$('mode').onchange=()=>{visibleSettings();void generate();};
$('occasion').onchange=()=>void generate();
$('generate').onclick=()=>void generate();
$('image').onchange=event=>{photoFile=event.target.files[0];void generate();};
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
    if(id==='zoom') {autoFit=false;$('widget').querySelector('.widget-content')?.style.removeProperty('width');updatePresentation();return;}
    clearTimeout(timer);
    timer=setTimeout(generate,220);
  };
}

const viewport=document.querySelector('.preview-viewport');
let autoFit=true;
function fitPreview(){
  const content=$('widget').querySelector('.widget-content');
  if(!autoFit||!current||!content||!viewport.clientHeight)return;
  const art=content.querySelector('.mosaic')||content;
  viewport.scrollTo(0,0);
  content.style.removeProperty('width');
  content.style.setProperty('--widget-zoom',1);
  const width=content.getBoundingClientRect().width;
  const bounds=art.getBoundingClientRect();
  const zoom=$('zoom');
  const heightScale=(viewport.clientHeight-48)/Math.max(1,bounds.height);
  const widthScale=(viewport.clientWidth-24)/Math.max(1,bounds.width);
  zoom.value=String(Math.max(10,Math.min(100,Math.floor(100*Math.min(heightScale,widthScale)))));
  if(current.cells)content.style.width=width+'px';
  $('zoom-value').value=zoom.value+'%';
  updatePresentation();
}
$('fit-preview').onclick=()=>{autoFit=true;fitPreview();};
new ResizeObserver(fitPreview).observe(viewport);
$('example-prev').onclick=()=>showExample(slide-1);
$('example-next').onclick=()=>showExample(slide+1);
showExample(0);

function setActions(enabled) {
  for (const id of ['fit-preview','zoom','jpeg','share','embed']) $(id).disabled=!enabled;
  if (!enabled) {
    for (const id of ['used-count','tile-count','source-count','build-time']) $(id).textContent='—';
  }
}

function updatePresentation() {
  const zoom=Number($('zoom').value);
  $('preview-zoom').textContent=zoom+'%';
  if (!current) return;
  current.zoom=zoom;
  current.hints=$('hints').value;
  const surface=$('widget').querySelector('.widget-surface');
  surface.dataset.zoom=String(zoom);
  surface.dataset.hints=current.hints;
  surface.querySelector('.widget-content').style.setProperty('--widget-zoom',zoom/100);
  $('embed-box').hidden=true;
}

$('hints').onchange=updatePresentation;
for (const id of ['sharpness','rotation','text-stroke']) $(id).onchange=()=>void generate();
$('text').addEventListener('change',()=>void generate());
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

$('embed').onclick=()=>{
  if (!current) return;
  const payload=encodeWidget(current);
  if(payload.length>240000){$('status').textContent='This widget is too large to embed. Use fewer products or tiles.';return;}
  const url=site+'/feed-mosaic/studio-widget#'+payload;
  $('embed-code').value=`<script>(()=>{const script=document.currentScript,frame=document.createElement('iframe');frame.title='Logo Tree product widget';frame.src=${JSON.stringify(url)};frame.loading='lazy';frame.style.cssText='display:block;width:100%;height:540px;border:0';window.addEventListener('message',event=>{if(event.source===frame.contentWindow&&event.origin===${JSON.stringify(site)}&&event.data?.type==='logotree-widget-size'&&Number.isFinite(event.data.height)){frame.style.height=Math.min(2400,Math.max(150,event.data.height+2))+'px'}});script.after(frame)})()<\x2fscript>`;
  $('embed-box').hidden=false;
  $('embed-code').focus();
  $('embed-code').select();
};
$('copy').onclick=async()=>{
  try {await navigator.clipboard.writeText($('embed-code').value);$('copy').textContent='Copied';}
  catch {$('embed-code').focus();$('embed-code').select();}
};

visibleSettings();
void initAccess();
void generate();
