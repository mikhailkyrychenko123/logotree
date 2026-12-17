const outfitIcons = {
  boy:'<path d="M6 10V7a6 6 0 0 1 12 0v3M6 8c3 0 5-1 7-3l5 3"/><path d="M6 10h12v4a6 6 0 0 1-12 0z"/><path d="M10 15q2 2 4 0"/>',
  girl:'<path d="M5 17V9a7 7 0 0 1 14 0v8l3 3h-5M5 17l-3 3h5"/><path d="M6 10c3 0 6-2 7-4 1 2 3 3 5 4v4a6 6 0 0 1-12 0z"/><path d="M10 15q2 2 4 0"/>',
  tee:'<path d="m8 4-6 4 3 5 3-2v9h8v-9l3 2 3-5-6-4a4 4 0 0 1-8 0z"/>',
  hoodie:'<path d="M8 7a4 4 0 1 1 8 0l4 3v10H4V10z"/><path d="M8 7l4 4 4-4m-4 4v9m-5-4h3m4 0h3"/>',
  tank:'<path d="M6 4h3a3 3 0 0 0 6 0h3v5l-2 3v8H8v-8L6 9z"/>',
  pants:'<path d="M6 3h12l2 18h-6l-2-10-2 10H4z"/><path d="M6 7h12m-6 0v4"/>',
  shorts:'<path d="M5 5h14l2 13h-7l-2-5-2 5H3z"/><path d="M5 8h14"/>',
  skirt:'<path d="M8 4h8l5 16H3z"/><path d="M7 8h10m-7 2-2 8m6-8 2 8"/>',
  leggings:'<path d="M6 3h12l-1 18h-4l-1-11-1 11H7z"/><path d="M6 6h12"/>'
};

function outfitIcon(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+outfitIcons[name]+'</svg>';
}

export function mountOutfit(host, getCatalog) {
  host.innerHTML = `
    <section class="outfit-editor" aria-label="Outfit Designer">
      <div class="outfit-toolbar">
        <div role="group" aria-label="Avatar"><button type="button" data-avatar="boy">${outfitIcon('boy')}<span>Boy</span></button><button type="button" data-avatar="girl">${outfitIcon('girl')}<span>Girl</span></button></div>
        <div role="group" aria-label="Garment"><button type="button" data-layer="top">${outfitIcon('tee')}<span>Top</span></button><button type="button" data-layer="bottom">${outfitIcon('pants')}<span>Bottom</span></button></div>
        <div class="outfit-styles" role="group" aria-label="Garment style"></div>
        <label>Color <input type="color"></label>
        <label><span class="outfit-pattern-target">Top pattern</span> <select class="outfit-preset"></select></label>
        <button type="button" data-clear-outfit>Clear outfit</button>
        <label><span class="outfit-edit-target">Top image source</span> <select class="outfit-source"></select></label>
        <label class="outfit-upload">Use an image <input type="file" accept="image/png,image/jpeg,image/webp,image/gif"></label>
        <form class="outfit-search">
          <input name="q" aria-label="Image search query" placeholder="Find a pattern…" required>
          <label>Images <input name="limit" type="range" min="1" max="200" value="10"><output>10</output></label>
          <button type="submit">Find and apply</button>
        </form>
      </div>
      <div class="outfit-stage">
        <canvas tabindex="0" aria-label="3D outfit preview. Arrow keys or WASD to walk, Q and E to orbit, plus and minus to zoom."></canvas>
        <div class="outfit-search-progress" hidden aria-hidden="true">
          <span class="outfit-search-spinner"></span><span class="outfit-search-message"></span>
        </div>
      </div>
      <div class="outfit-toolbar">
        <button type="button" data-camera="out" aria-label="Zoom out">−</button><button type="button" data-camera="in" aria-label="Zoom in">+</button><button type="button" data-camera="reset">Reset view</button>
        <button type="button" data-export="download">Download PNG</button><button type="button" data-export="share">Share picture</button>
        <div class="outfit-walk" role="group" aria-label="Walk">
          <button type="button" data-walk="arrowleft" aria-label="Walk left">←</button>
          <button type="button" data-walk="arrowup" aria-label="Walk forward">↑</button>
          <button type="button" data-walk="arrowdown" aria-label="Walk backward">↓</button>
          <button type="button" data-walk="arrowright" aria-label="Walk right">→</button>
        </div>
        <small class="outfit-hint">WASD or arrows to walk · Drag to orbit · Pinch or scroll to zoom</small>
        <small class="outfit-status" role="status"></small><a class="outfit-credit" hidden target="_blank" rel="noopener">Image sources ↗</a>
      </div>
    </section>`;
  const viewport=host.closest('.preview-viewport');
  const root=host.querySelector('.outfit-editor');
  const toolbar=root.querySelector('.outfit-toolbar');
  toolbar.classList.add('outfit-controls');
  viewport.before(toolbar);
  const find=selector=>toolbar.querySelector(selector)||root.querySelector(selector);
  const canvas = find('canvas');
  const ctx = canvas.getContext('2d');
  const color = find('[type=color]');
  const source = find('.outfit-source');
  const preset = find('.outfit-preset');
  const upload = find('[type=file]');
  const status = find('.outfit-status');
  const progress=find('.outfit-search-progress');
  const progressMessage=find('.outfit-search-message');
  let progressTimer;
  function hideSearchProgress(){
    clearTimeout(progressTimer);
    progress.hidden=true;
  }
  function showSearchProgress(message,loading=false){
    clearTimeout(progressTimer);
    status.textContent=message;
    progressMessage.textContent=message;
    progress.classList.toggle('is-loading',loading);
    progress.hidden=false;
    if(!loading)progressTimer=setTimeout(hideSearchProgress,3800);
  }

  const patterns = {
    Bananas:'🍌', Burritos:'🌯', Pizza:'🍕', Donuts:'🍩', Cats:'🐱',
    Frogs:'🐸', Rockets:'🚀', Rainbows:'🌈', Strawberries:'🍓', Dinosaurs:'🦖'
  };
  const styles = {
    top: [['tee','T-shirt'],['hoodie','Hoodie'],['tank','Tank']],
    bottom: [['pants','Pants'],['shorts','Shorts'],['skirt','Skirt'],['leggings','Leggings']]
  };
  const outfit = {
    top: {style:'tee', color:'#53b99c', pattern:'Bananas'},
    bottom: {style:'pants', color:'#356887', pattern:'Solid'}
  };
  source.add(new Option('Choose a source',''));
  source.options[0].disabled=true;
  preset.add(new Option('Custom image',''));
  preset.options[0].disabled=true;
  for(const name of ['Solid',...Object.keys(patterns)]) preset.add(new Option(name,name));
  preset.onchange=()=>{
    const state=outfit[layer];
    state.searchToken=null;
    hideSearchProgress();
    state.pattern=preset.value;
    state.images=[];
    status.textContent='';
    refreshControls();
    draw();
  };
  for (const name of ['Product feed','Uploaded image','Image search']) {
    source.add(new Option(name,name));
  }
  let avatar='boy', layer='top', yaw=.36, pitch=.16, zoom=1, walkX=0, walkZ=0, heading=0, stride=0, walking=false;
  let active=true;
  let frame=0, previousTime=0;
  const held=new Set();
  const directions={a:'arrowleft',d:'arrowright',w:'arrowup',s:'arrowdown'};
  const movement=['arrowleft','arrowright','arrowup','arrowdown'];

  function advance(seconds) {
    const dx=Number(held.has('arrowright'))-Number(held.has('arrowleft'));
    const dz=Number(held.has('arrowdown'))-Number(held.has('arrowup'));
    const length=Math.hypot(dx,dz);
    if(!length){walking=false;return;}
    const x=(dx*Math.cos(yaw)-dz*Math.sin(yaw))/length;
    const z=(dx*Math.sin(yaw)+dz*Math.cos(yaw))/length;
    const nextX=Math.max(-2,Math.min(2,walkX+x*1.65*seconds));
    const nextZ=Math.max(-1.8,Math.min(1.8,walkZ+z*1.65*seconds));
    walking=nextX!==walkX||nextZ!==walkZ;
    walkX=nextX;walkZ=nextZ;
    heading=Math.atan2(x,z);
    if(walking)stride+=seconds*11;
  }

  function animate(now) {
    frame=0;
    if(!held.size||!active)return;
    const seconds=previousTime?Math.min((now-previousTime)/1000,.04):1/60;
    previousTime=now;
    advance(seconds);
    draw();
    frame=requestAnimationFrame(animate);
  }

  function startWalk(key) {
    held.add(key);
    if(!frame){previousTime=0;frame=requestAnimationFrame(animate);}
  }

  function stopWalk(key) {
    if(key)held.delete(key);else held.clear();
    if(held.size)return;
    cancelAnimationFrame(frame);
    frame=0;walking=false;draw();
  }

  const textures=new WeakMap();
  function makeTexture(state) {
    const saved=textures.get(state);
    if(saved?.color===state.color&&saved.pattern===state.pattern&&saved.images===state.images)return saved.tile;
    const tile=document.createElement('canvas');
    tile.width=tile.height=128;
    const brush=tile.getContext('2d');
    brush.fillStyle=state.color;
    brush.fillRect(0,0,128,128);
    if (patterns[state.pattern]) {
      brush.font='27px system-ui';
      for(let row=0;row<4;row++) for(let col=0;col<4;col++) {
        brush.fillText(patterns[state.pattern],col*32+row%2*4,row*32+26);
      }
    }
    if (['Product feed','Uploaded image','Image search'].includes(state.pattern)) {
      const images=state.images?.filter(Boolean) || [];
      const grid=Math.max(4,Math.ceil(Math.sqrt(images.length)));
      const cell=128/grid;
      for(let i=0;i<grid*grid && images.length;i++) {
        const picture=images[i%images.length];
        const size=Math.min(picture.width,picture.height);
        const inset=cell*.06;
        brush.drawImage(picture,(picture.width-size)/2,(picture.height-size)/2,size,size,
          i%grid*cell+inset,Math.floor(i/grid)*cell+inset,cell-2*inset,cell-2*inset);
      }
    }
    textures.set(state,{color:state.color,pattern:state.pattern,images:state.images,tile});
    return tile;
  }

  function draw() {
    const {width:w,height:h}=canvas;
    const background=ctx.createLinearGradient(0,0,0,h);
    background.addColorStop(0,'#dbf2eb');
    background.addColorStop(1,'#ffffff');
    ctx.fillStyle=background;
    ctx.fillRect(0,0,w,h);
    const scale=Math.min(w/6.4,h/5.2)*zoom;
    const project=([x,y,z])=>{
      const side=x*Math.cos(yaw)+z*Math.sin(yaw);
      const depth=z*Math.cos(yaw)-x*Math.sin(yaw);
      const vertical=y*Math.cos(pitch)-depth*Math.sin(pitch);
      return [w/2+side*scale,h*.54-vertical*scale,depth*Math.cos(pitch)+y*Math.sin(pitch)];
    };
    const floor=[[-2.4,-1.96,-2.2],[2.4,-1.96,-2.2],[2.4,-1.96,2.2],[-2.4,-1.96,2.2]];
    ctx.beginPath();
    floor.map(project).forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    ctx.closePath();
    ctx.fillStyle='#b8dacf';ctx.fill();
    ctx.strokeStyle='#a7c9be';
    ctx.lineWidth=1;
    for(let i=-2;i<=2;i++) {
      for(const [a,b] of [[[i,-1.95,-2.2],[i,-1.95,2.2]],[[-2.4,-1.95,i],[2.4,-1.95,i]]]) {
        const first=project(a), last=project(b);
        ctx.beginPath();ctx.moveTo(...first.slice(0,2));ctx.lineTo(...last.slice(0,2));ctx.stroke();
      }
    }
    const faces=[];
    const skin=avatar==='girl'?'#bd795b':'#d89568';
    const hair=avatar==='girl'?'#593350':'#24374b';
    const top=makeTexture(outfit.top), bottom=makeTexture(outfit.bottom);
    const sin=Math.sin(heading), cos=Math.cos(heading);
    const bob=walking?Math.abs(Math.sin(stride))*.055:0;
    const box=(x,y,z,a,b,c,material)=>{
      const points=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]
        .map(([i,j,k])=>{
          const localX=x+i*a/2, localZ=z+k*c/2;
          return project([walkX+localX*cos+localZ*sin,y+j*b/2+bob,walkZ+localZ*cos-localX*sin]);
        });
      [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]]
        .forEach((indices,index)=>{
          const p=indices.map(i=>points[i]);
          faces.push({p,depth:p.reduce((sum,v)=>sum+v[2],0)/4,material,shade:[.23,.04,.19,.28,0,.35][index]});
        });
    };
    // Logo Tree's trail guides wear a leaf pin, flight goggles and chunky boots.
    box(0,1.34,0,.91,.74,.74,skin);
    box(0,1.72,-.08,.99,.25,.79,hair);
    box(-.18,1.62,.26,.55,.20,.33,hair);
    if(avatar==='girl') {
      box(.02,1.35,-.39,.94,.88,.24,hair);
      box(.39,1.03,-.30,.29,.67,.32,hair);
    } else {
      box(.19,1.87,-.08,.56,.17,.66,hair);
    }
    for(const side of [-1,1]) {
      box(side*.49,1.33,0,.15,.23,.24,skin);
      box(side*.20,1.43,.379,.31,.23,.08,'#28514f');
      box(side*.20,1.43,.428,.24,.16,.03,'#b6ece0');
      box(side*.19,1.41,.450,.052,.078,.012,'#21394c');
      box(side*.28,1.26,.379,.13,.038,.024,'#d97d72');
    }
    box(0,1.44,.425,.13,.054,.04,'#28514f');
    box(0,1.19,.379,.17,.045,.025,'#873f43');
    box(0,.44,0,1.04,1.05,.65,top);
    box(-.33,.66,.334,.14,.17,.048,'#255b4e');
    box(-.33,.69,.365,.072,.080,.018,'#bde87b');
    if(outfit.top.style==='hoodie') box(0,.94,-.23,.75,.39,.56,top);
    const sleeve={tee:.38,hoodie:.91,tank:.08}[outfit.top.style];
    const skirt=outfit.bottom.style==='skirt';
    const legLength={pants:1.31,shorts:.65,leggings:1.37,skirt:0}[outfit.bottom.style];
    if(skirt) box(0,-.39,0,1.18,.71,.76,bottom);
    for(const side of [-1,1]) {
      const step=walking?side*Math.sin(stride)*.30:0;
      const lift=walking?Math.max(0,side*Math.cos(stride))*.12:0;
      box(side*.68,.33,-step*.55,.30,1.15,.32,skin);
      box(side*.68,.92-sleeve/2,-step*.55,.33,sleeve,.36,top);
      box(side*.26,-1+lift,step,.39,1.49,.42,skin);
      if(!skirt) box(side*.26,-.17-legLength/2+lift,step,outfit.bottom.style==='leggings'?.40:.49,legLength,.48,bottom);
      box(side*.26,-1.79+lift,.08+step,.47,.29,.65,'#243849');
    }
    faces.sort((a,b)=>a.depth-b.depth);
    for(const {p,material,shade} of faces) {
      ctx.beginPath();
      p.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
      ctx.closePath();
      ctx.fillStyle=typeof material==='string'?material:'#fff';
      ctx.fill();
      if(typeof material!=='string') {
        const [a,b,,d]=p;
        ctx.save();
        ctx.clip();
        ctx.transform((b[0]-a[0])/128,(b[1]-a[1])/128,(a[0]-d[0])/128,(a[1]-d[1])/128,d[0],d[1]);
        ctx.drawImage(material,0,0);
        ctx.restore();
      }
      ctx.fillStyle='rgba(31,31,48,'+shade+')';
      ctx.fill();
      ctx.strokeStyle='#26364444';
      ctx.stroke();
    }
  }

  function refreshControls() {
    const state=outfit[layer];
    color.value=state.color;
    const label=layer==='top'?'Top':'Bottom';
    find('.outfit-edit-target').textContent=label+' image source';
    find('.outfit-search button').textContent='Find and apply to '+label.toLowerCase();
    source.value=patterns[state.pattern]||state.pattern==='Solid'?'':state.pattern;
    find('.outfit-pattern-target').textContent=label+' pattern';
    preset.value=patterns[state.pattern]||state.pattern==='Solid'?state.pattern:'';
    const credit=find('.outfit-credit');
    const imageCredit=state.pattern==='Image search'?state.credit:null;
    credit.hidden=!imageCredit;
    if(imageCredit)credit.href=imageCredit.url;
    for(const button of toolbar.querySelectorAll('[data-avatar],[data-layer]')) {
      button.setAttribute('aria-pressed',String(button.dataset.avatar===avatar||button.dataset.layer===layer));
    }
    const options=find('.outfit-styles');
    options.replaceChildren(...styles[layer].map(([value,label])=>{
      const button=document.createElement('button');
      button.type='button';
      button.innerHTML=outfitIcon(value);
      const caption=document.createElement('span');
      caption.textContent=label;
      button.append(caption);
      button.setAttribute('aria-pressed',String(state.style===value));
      button.onclick=()=>{
        state.style=value;
        for(const option of options.children) option.setAttribute('aria-pressed',String(option===button));
        draw();
      };
      return button;
    }));
  }

  function readImage(url) {
    return new Promise(resolve=>{
      const image=new Image();
      image.crossOrigin='anonymous';
      const timeout=setTimeout(()=>resolve(null),3500);
      image.onload=()=>{clearTimeout(timeout);resolve(image);};
      image.onerror=()=>{clearTimeout(timeout);resolve(null);};
      image.src=url;
    });
  }

  source.onchange=async ()=>{
    const state=outfit[layer];
    const token=Symbol();
    state.searchToken=token;
    hideSearchProgress();
    if(source.value==='Image search'){
      refreshControls();
      find('.outfit-search input').focus();
      return;
    }
    if(source.value==='Uploaded image'){refreshControls();upload.click();return;}
    state.pattern=source.value;
    state.images=[];
    refreshControls();
    draw();
    if(state.pattern!=='Product feed')return;
    status.textContent='Loading product images…';
    try {
      const products=await getCatalog();
      const images=await Promise.all(products.slice(0,12).map(item=>readImage(item.imageUrl)));
      if(!active||state.searchToken!==token)return;
      state.images=images;
      state.products=products.slice(0,12).filter((_,index)=>Boolean(images[index]));
      status.textContent=images.some(Boolean)?'':'No usable feed images. Try another pattern or upload an image.';
      draw();
    } catch(error) {
      if(active&&state.searchToken===token)status.textContent=error.message;
    }
  };
  upload.onchange=async ()=>{
    const file=upload.files[0], state=outfit[layer];
    if(!file)return;
    upload.value='';
    const token=Symbol();
    state.searchToken=token;
    hideSearchProgress();
    const url=URL.createObjectURL(file);
    const picture=await readImage(url);
    URL.revokeObjectURL(url);
    if(!active||state.searchToken!==token)return;
    if(!picture){status.textContent='This image could not be opened.';return;}
    state.searchToken=null;
    state.pattern='Uploaded image';
    state.images=[picture];
    refreshControls();draw();
  };
  const searchForm=find('.outfit-search');
  searchForm.elements.limit.oninput=()=>{
    searchForm.querySelector('output').value=searchForm.elements.limit.value;
  };
  searchForm.onsubmit=async event=>{
    event.preventDefault();
    const query=searchForm.elements.q.value.trim();
    const limit=Number(searchForm.elements.limit.value);
    if(!query)return;
    const state=outfit[layer];
    const token=Symbol();
    state.searchToken=token;
    showSearchProgress('Searching Openverse…',true);
    const params=new URLSearchParams({
      action:'query',generator:'search',gsrsearch:query,gsrnamespace:'6',gsrlimit:String(Math.min(50,limit)),
      prop:'imageinfo',iiprop:'url|mime|extmetadata',iiurlwidth:'320',format:'json',formatversion:'2',origin:'*'
    });
    try {
      const images=[];
      const credits=[];
      const used=new Set();
      const isCurrent=()=>active&&state.searchToken===token;
      async function loadCandidates(candidates) {
        for(let start=0;start<candidates.length&&images.length<limit;){
          const count=Math.min(8,limit-images.length);
          const batch=candidates.slice(start,start+count);
          start+=count;
          const pictures=await Promise.all(batch.map(info=>{
            if(used.has(info.thumburl))return null;
            used.add(info.thumburl);
            return readImage(info.thumburl);
          }));
          if(!isCurrent())return;
          pictures.forEach((picture,index)=>{
            if(picture){images.push(picture);credits.push(batch[index].descriptionurl);}
          });
          showSearchProgress('Loaded '+images.length+' of '+limit+' requested images…',true);
        }
      }

      let sourceAvailable=false;
      const pageSize=Math.min(20,Math.max(10,limit));
      const maxPages=Math.min(10,Math.ceil(limit*3/pageSize));
      try {
        for(let page=1;page<=maxPages&&images.length<limit;page++){
          const request=new URLSearchParams({
            q:query,license:'cc0,pdm',mature:'false',page:String(page),page_size:String(pageSize)
          });
          const response=await fetch('https://api.openverse.org/v1/images/?'+request,
            {signal:AbortSignal.timeout(9000)});
          if(!response.ok)break;
          const data=await response.json();
          if(!isCurrent())return;
          sourceAvailable=true;
          const candidates=(data.results||[])
            .filter(item=>['cc0','pdm'].includes(item.license)&&/^https:\/\//.test(item.thumbnail||''))
            .map(item=>({thumburl:item.thumbnail,descriptionurl:'https://openverse.org/image/'+encodeURIComponent(item.id)}));
          await loadCandidates(candidates);
          if(!isCurrent())return;
          if(page>=data.page_count||!data.results?.length)break;
        }
      } catch {
        // Continue with Commons when the public search is unavailable.
      }
      if(!isCurrent())return;
      if(images.length<limit){
        showSearchProgress('Looking for more images on Wikimedia Commons…',true);
        try {
          const candidates=[];
          let continuation;
          let seen=0;
          do {
            const request=new URLSearchParams(params);
            request.set('gsrlimit',String(Math.min(50,Math.min(200,limit*2)-seen)));
            for(const [key,value] of Object.entries(continuation||{}))request.set(key,value);
            const response=await fetch('https://commons.wikimedia.org/w/api.php?'+request,
              {signal:AbortSignal.timeout(9000)});
            if(!response.ok)throw new Error();
            const data=await response.json();
            if(!active||state.searchToken!==token)return;
            if(data.error)throw new Error();
            const pages=(data.query?.pages||[]).sort((a,b)=>a.index-b.index).slice(0,Math.min(200,limit*2)-seen);
            for(const page of pages){
              const info=page.imageinfo?.[0];
              const license=info?.extmetadata?.LicenseShortName?.value||'';
              if(!info?.thumburl||!info.descriptionurl||!/^https:\/\/upload\.wikimedia\.org\//.test(info.thumburl)||
                  !['image/jpeg','image/png','image/webp'].includes(info.mime)||
                  !/^(?:CC0(?: 1\.0)?|Public domain)$/i.test(license))continue;
              candidates.push(info);
            }
            seen+=pages.length;
            continuation=pages.length?data.continue:null;
          } while(seen<Math.min(200,limit*2)&&continuation);
          sourceAvailable=true;
          await loadCandidates(candidates);
        } catch {
          // Keep the images that already loaded.
        }
      }
      if(!isCurrent())return;
      if(images.length){
        state.pattern='Image search';
        state.images=images;
        const results=new URL('https://openverse.org/search/image');
        results.search=new URLSearchParams({q:query,license:'cc0,pdm'});
        state.credit={url:credits.length===1?credits[0]:results.href};
        refreshControls();
        draw();
        showSearchProgress('Applied '+images.length+' of '+limit+' requested images.');
      } else {
        showSearchProgress(sourceAvailable?'No loadable public domain or CC0 images. Try another term or upload a picture.':'Image search is unavailable. Try again or upload a picture.');
      }
    } catch {
      if(active&&state.searchToken===token)showSearchProgress('Image search is unavailable. Try again or upload a picture.');
    }
  };
  color.oninput=()=>{outfit[layer].color=color.value;draw();};

  function changeZoom(delta) {zoom=Math.max(.55,Math.min(7.8,zoom+delta));draw();}
  const scenePointers=new Map();
  canvas.onpointerdown=event=>{
    if(event.button!==0||scenePointers.size===2)return;
    canvas.focus({preventScroll:true});
    canvas.setPointerCapture(event.pointerId);
    scenePointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
  };
  canvas.onpointermove=event=>{
    const previous=scenePointers.get(event.pointerId);
    if(!previous)return;
    const next={x:event.clientX,y:event.clientY};
    scenePointers.set(event.pointerId,next);
    if(scenePointers.size===2){
      const other=[...scenePointers].find(([id])=>id!==event.pointerId)[1];
      const before=Math.hypot(previous.x-other.x,previous.y-other.y);
      const after=Math.hypot(next.x-other.x,next.y-other.y);
      if(before>0)changeZoom(zoom*(after/before-1));
      return;
    }
    yaw+=(next.x-previous.x)*.012;
    pitch=Math.max(-.6,Math.min(.7,pitch+(next.y-previous.y)*.009));
    draw();
  };
  canvas.onlostpointercapture=event=>scenePointers.delete(event.pointerId);
  canvas.addEventListener('wheel',event=>{
    if(event.ctrlKey||event.metaKey)return;
    event.preventDefault();changeZoom(event.deltaY>0?-.1:.1);
  },{passive:false});
  function handleKeyDown(event){
    if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||
      event.target?.closest?.('input,textarea,select,button,[contenteditable]'))return;
    const bounds=canvas.getBoundingClientRect();
    if(bounds.bottom<=0||bounds.top>=window.innerHeight)return;
    const actions={
      q:()=>{yaw-=.12;},e:()=>{yaw+=.12;},'+':()=>changeZoom(.1),'-':()=>changeZoom(-.1)
    };
    const key=event.key.toLowerCase();
    const direction=directions[key]||key;
    if(movement.includes(direction)){event.preventDefault();startWalk(direction);return;}
    const action=actions[key==='='?'+':key];
    if(action){event.preventDefault();action();draw();}
  };

  function handleKeyUp(event){
    const key=event.key.toLowerCase();
    const direction=directions[key]||key;
    if(held.has(direction)){event.preventDefault();stopWalk(direction);}
  };
  window.addEventListener('keydown',handleKeyDown);
  window.addEventListener('keyup',handleKeyUp);
  toolbar.addEventListener('focusin',()=>stopWalk());
  const onWindowBlur=()=>stopWalk();
  window.addEventListener('blur',onWindowBlur);
  for(const button of root.querySelectorAll('[data-walk]')){
    const key=button.dataset.walk;
    button.onpointerdown=event=>{
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      startWalk(key);
    };
    button.onlostpointercapture=()=>stopWalk(key);
    button.onclick=event=>{
      if(event.detail===0){held.add(key);advance(.16);stopWalk(key);}
    };
  }

  function download(file) {
    const url=URL.createObjectURL(file);
    const link=document.createElement('a');
    link.href=url;link.download=file.name;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function handleClick(event){
    const button=event.target.closest('button');
    if(!button)return;
    const {camera,export:format}=button.dataset;
    if(camera==='in'||camera==='out')changeZoom(camera==='in'?.1:-.1);
    if(camera==='reset'){yaw=.36;pitch=.16;zoom=1;walkX=walkZ=heading=0;stopWalk();}
    if(format)canvas.toBlob(async blob=>{
      if(!blob)return;
      const file=new File([blob],'logo-tree-outfit.png',{type:'image/png'});
      if(format==='share'&&navigator.canShare?.({files:[file]})) {
        try {await navigator.share({files:[file]});return;}
        catch(error) {if(error.name==='AbortError')return;}
      }
      download(file);
      if(format==='share')status.textContent='Picture downloaded. Attach it wherever you want to share it.';
    });
  };
  root.addEventListener('click',handleClick);
  for(const button of toolbar.querySelectorAll('[data-layer],[data-avatar]')) {
    button.onclick=()=>{
      if(button.dataset.layer)layer=button.dataset.layer;
      if(button.dataset.avatar)avatar=button.dataset.avatar;
      status.textContent='';
      refreshControls();
      draw();
    };
  }
  find('[data-clear-outfit]').onclick=()=>{
    for(const state of Object.values(outfit))state.searchToken=null;
    outfit.top={style:'tee',color:'#53b99c',pattern:'Solid'};
    outfit.bottom={style:'pants',color:'#356887',pattern:'Solid'};
    layer='top';
    searchForm.reset();
    searchForm.elements.limit.oninput();
    upload.value='';
    hideSearchProgress();
    status.textContent='Outfit cleared.';
    refreshControls();
    draw();
  };
  const resize=new ResizeObserver(()=>{
    const density=Math.min(2,window.devicePixelRatio||1);
    canvas.width=Math.max(1,Math.round(canvas.clientWidth*density));
    canvas.height=Math.max(1,Math.round(canvas.clientHeight*density));
    draw();
  });
  resize.observe(canvas);
  refreshControls();
  const dispose=()=>{
    active=false;
    hideSearchProgress();
    cancelAnimationFrame(frame);
    window.removeEventListener('blur',onWindowBlur);
    window.removeEventListener('keydown',handleKeyDown);
    window.removeEventListener('keyup',handleKeyUp);
    toolbar.remove();
    resize.disconnect();
  };
  dispose.snapshot=()=>{
    draw();
    const picture=document.createElement('canvas');
    const ratio=Math.min(1,760/canvas.width,560/canvas.height);
    picture.width=Math.max(1,Math.round(canvas.width*ratio));
    picture.height=Math.max(1,Math.round(canvas.height*ratio));
    picture.getContext('2d').drawImage(canvas,0,0,picture.width,picture.height);
    const products=Object.values(outfit).flatMap(state=>state.pattern==='Product feed'?state.products||[]:[]);
    return {snapshot:picture.toDataURL('image/jpeg',.76),products};
  };
  return dispose;
}
