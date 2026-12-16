export function mountOutfit(host, getCatalog) {
  host.innerHTML = `
    <section class="outfit-editor" aria-label="Outfit Designer">
      <div class="outfit-toolbar">
        <div role="group" aria-label="Avatar"><button type="button" data-avatar="boy">👦 Boy</button><button type="button" data-avatar="girl">👧 Girl</button></div>
        <div role="group" aria-label="Garment"><button type="button" data-layer="top">👕 Top</button><button type="button" data-layer="bottom">👖 Bottom</button></div>
        <div class="outfit-styles" role="group" aria-label="Garment style"></div>
        <label>Color <input type="color"></label>
        <label>Pattern <select></select></label>
        <label class="outfit-upload">Use an image <input type="file" accept="image/png,image/jpeg,image/webp,image/gif"></label>
        <form class="outfit-search" action="https://www.google.com/search" method="get" target="_blank" rel="noopener">
          <input type="hidden" name="tbm" value="isch"><input name="q" aria-label="Image search query" placeholder="Find a pattern…" required>
          <button type="submit">Search images ↗</button>
        </form>
      </div>
      <canvas tabindex="0" aria-label="3D outfit preview. Arrow keys or WASD to move, Q and E to rotate, plus and minus to zoom."></canvas>
      <div class="outfit-toolbar">
        <button type="button" data-camera="out" aria-label="Zoom out">−</button><button type="button" data-camera="in" aria-label="Zoom in">+</button><button type="button" data-camera="reset">Reset view</button>
        <button type="button" data-export="download">Download PNG</button><button type="button" data-export="share">Share picture</button>
        <small>Drag to orbit · Scroll to zoom · WASD to move</small>
        <small class="outfit-status" role="status"></small>
      </div>
    </section>`;
  const find = selector => host.querySelector(selector);
  const root = find('.outfit-editor');
  const canvas = find('canvas');
  const ctx = canvas.getContext('2d');
  const color = find('[type=color]');
  const source = find('select');
  const upload = find('[type=file]');
  const status = find('.outfit-status');
  const patterns = {
    Bananas:'🍌', Burritos:'🌯', Pizza:'🍕', Donuts:'🍩', Cats:'🐱',
    Frogs:'🐸', Rockets:'🚀', Rainbows:'🌈', Strawberries:'🍓', Dinosaurs:'🦖'
  };
  const styles = {
    top: [['tee','👕 T-shirt'],['hoodie','🧥 Hoodie'],['tank','🎽 Tank']],
    bottom: [['pants','👖 Pants'],['shorts','🩳 Shorts'],['skirt','👗 Skirt'],['leggings','🦵 Leggings']]
  };
  const outfit = {
    top: {style:'tee', color:'#53b99c', pattern:'Bananas'},
    bottom: {style:'pants', color:'#356887', pattern:'Solid'}
  };
  for (const name of ['Solid','Product feed',...Object.keys(patterns),'Uploaded image']) {
    source.add(new Option(name,name));
  }
  let avatar='boy', layer='top', yaw=.36, pitch=.16, zoom=1, offsetX=0, offsetY=0, drag;
  let active=true;

  function makeTexture(state) {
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
    if (['Product feed','Uploaded image'].includes(state.pattern)) {
      const images=state.images?.filter(Boolean) || [];
      for(let i=0;i<16 && images.length;i++) {
        const picture=images[i%images.length];
        const size=Math.min(picture.width,picture.height);
        brush.drawImage(picture,(picture.width-size)/2,(picture.height-size)/2,size,size,
          i%4*32+2,Math.floor(i/4)*32+2,28,28);
      }
    }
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
      return [w/2+(offsetX+side)*scale,h*.54+(offsetY-vertical)*scale,depth*Math.cos(pitch)+y*Math.sin(pitch)];
    };
    ctx.strokeStyle='#a7c9be';
    ctx.lineWidth=1;
    for(let i=-5;i<=5;i++) {
      for(const [a,b] of [[[i,-2,-5],[i,-2,5]],[[-5,-2,i],[5,-2,i]]]) {
        const first=project(a), last=project(b);
        ctx.beginPath();ctx.moveTo(...first.slice(0,2));ctx.lineTo(...last.slice(0,2));ctx.stroke();
      }
    }
    const faces=[];
    const skin='#e8aa80', hair=avatar==='girl'?'#69403c':'#453649';
    const top=makeTexture(outfit.top), bottom=makeTexture(outfit.bottom);
    const box=(x,y,z,a,b,c,material)=>{
      const points=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]
        .map(([i,j,k])=>project([x+i*a/2,y+j*b/2,z+k*c/2]));
      [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]]
        .forEach((indices,index)=>{
          const p=indices.map(i=>points[i]);
          faces.push({p,depth:p.reduce((sum,v)=>sum+v[2],0)/4,material,shade:[.23,.04,.19,.28,0,.35][index]});
        });
    };
    box(0,1.36,0,.83,.78,.76,skin);
    box(0,1.76,0,.91,avatar==='girl'?.33:.25,.86,hair);
    if(avatar==='girl') box(0,1.28,-.38,.94,.94,.24,hair);
    for(const side of [-1,1]) box(side*.16,1.41,.385,.08,.11,.024,'#292938');
    box(0,1.18,.388,.19,.04,.025,'#a75857');
    box(0,.44,0,1.04,1.05,.65,top);
    if(outfit.top.style==='hoodie') box(0,.94,-.23,.75,.39,.56,top);
    const sleeve={tee:.38,hoodie:.91,tank:.08}[outfit.top.style];
    const skirt=outfit.bottom.style==='skirt';
    const legLength={pants:1.31,shorts:.65,leggings:1.37,skirt:0}[outfit.bottom.style];
    if(skirt) box(0,-.39,0,1.18,.71,.76,bottom);
    for(const side of [-1,1]) {
      box(side*.68,.33,0,.30,1.15,.32,skin);
      box(side*.68,.92-sleeve/2,0,.33,sleeve,.36,top);
      box(side*.26,-1,0,.39,1.49,.42,skin);
      if(!skirt) box(side*.26,-.17-legLength/2,0,outfit.bottom.style==='leggings'?.40:.49,legLength,.48,bottom);
      box(side*.26,-1.79,.08,.47,.29,.65,'#243849');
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
    source.value=state.pattern;
    for(const button of root.querySelectorAll('[data-avatar],[data-layer]')) {
      button.setAttribute('aria-pressed',String(button.dataset.avatar===avatar||button.dataset.layer===layer));
    }
    const options=find('.outfit-styles');
    options.replaceChildren(...styles[layer].map(([value,label])=>{
      const button=document.createElement('button');
      button.type='button';button.textContent=label;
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
      image.onload=()=>resolve(image);
      image.onerror=()=>resolve(null);
      image.src=url;
    });
  }

  source.onchange=async ()=>{
    const state=outfit[layer];
    if(source.value==='Uploaded image'){source.value=state.pattern;upload.click();return;}
    state.pattern=source.value;
    draw();
    if(state.pattern!=='Product feed')return;
    status.textContent='Loading product images…';
    try {
      const products=await getCatalog();
      const images=await Promise.all(products.slice(0,12).map(item=>readImage(item.imageUrl)));
      if(!active||state.pattern!=='Product feed')return;
      state.images=images;
      status.textContent=images.some(Boolean)?'':'No usable feed images. Try another pattern or upload an image.';
      draw();
    } catch(error) {
      if(active&&state.pattern==='Product feed')status.textContent=error.message;
    }
  };
  upload.onchange=async ()=>{
    const file=upload.files[0], state=outfit[layer];
    if(!file)return;
    upload.value='';
    const url=URL.createObjectURL(file);
    const picture=await readImage(url);
    URL.revokeObjectURL(url);
    if(!active)return;
    if(!picture){status.textContent='This image could not be opened.';return;}
    state.pattern='Uploaded image';
    state.images=[picture];
    refreshControls();draw();
  };
  color.oninput=()=>{outfit[layer].color=color.value;draw();};

  function changeZoom(delta) {zoom=Math.max(.55,Math.min(2.6,zoom+delta));draw();}
  canvas.onpointerdown=event=>{
    canvas.focus({preventScroll:true});
    canvas.setPointerCapture(event.pointerId);
    drag=[event.clientX,event.clientY];
  };
  canvas.onpointermove=event=>{
    if(!drag)return;
    yaw+=(event.clientX-drag[0])*.012;
    pitch=Math.max(-.6,Math.min(.7,pitch+(event.clientY-drag[1])*.009));
    drag=[event.clientX,event.clientY];
    draw();
  };
  canvas.onlostpointercapture=()=>{drag=null;};
  canvas.addEventListener('wheel',event=>{
    if(event.ctrlKey||event.metaKey)return;
    event.preventDefault();changeZoom(event.deltaY>0?-.1:.1);
  },{passive:false});
  canvas.onkeydown=event=>{
    const actions={
      arrowleft:()=>{offsetX-=.12;},arrowright:()=>{offsetX+=.12;},
      arrowup:()=>{offsetY-=.12;},arrowdown:()=>{offsetY+=.12;},
      q:()=>{yaw-=.12;},e:()=>{yaw+=.12;},'+':()=>changeZoom(.1),'-':()=>changeZoom(-.1)
    };
    const key=event.key.toLowerCase();
    const action=actions[{a:'arrowleft',d:'arrowright',w:'arrowup',s:'arrowdown','=':'+'}[key]||key];
    if(action){event.preventDefault();action();draw();}
  };

  function download(file) {
    const url=URL.createObjectURL(file);
    const link=document.createElement('a');
    link.href=url;link.download=file.name;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  root.onclick=event=>{
    const button=event.target.closest('button');
    if(!button)return;
    const {avatar:person,layer:part,camera,export:format}=button.dataset;
    if(person)avatar=person;
    if(part)layer=part;
    if(person||part){status.textContent='';refreshControls();draw();}
    if(camera==='in'||camera==='out')changeZoom(camera==='in'?.1:-.1);
    if(camera==='reset'){yaw=.36;pitch=.16;zoom=1;offsetX=offsetY=0;draw();}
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
  const resize=new ResizeObserver(()=>{
    const density=Math.min(2,window.devicePixelRatio||1);
    canvas.width=Math.max(1,Math.round(canvas.clientWidth*density));
    canvas.height=Math.max(1,Math.round(canvas.clientHeight*density));
    draw();
  });
  resize.observe(canvas);
  refreshControls();
  return ()=>{active=false;resize.disconnect();};
}
