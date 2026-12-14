const site='https://logotree.basturma.kiev.ua/';
const format=/^image\/(png|jpeg|webp|gif|avif|bmp)$/;
const loadImage=src=>new Promise((resolve,reject)=>{
  const image=new Image();
  image.onload=()=>resolve(image);
  image.onerror=reject;
  image.src=src;
});

export function createBuilder(sidebar) {
  const panel=document.createElement('section');
  panel.className='wb-image-maker';
  panel.innerHTML=`
    <h2>Product Mosaic</h2>
    <p class="wb-maker-status" role="status">Choose an image to preview a mosaic made from catalog photos.</p>
    <figure hidden><canvas aria-label="Your product mosaic"></canvas>
      <figcaption>Made with <a href="${site}" target="_blank" rel="noopener">Logo Tree</a></figcaption>
    </figure>
    <details hidden><summary>Embed on your site</summary>
      <textarea readonly aria-label="Website embed code"></textarea>
      <button class="wb-inline-action" type="button">Copy embed code</button>
    </details>`;
  sidebar.innerHTML='<label class="wb-maker-upload">Choose an image<input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp"></label><p>Up to 1 MB. The image is processed in your browser.</p>';
  const status=panel.querySelector('[role="status"]');
  const figure=panel.querySelector('figure');
  const canvas=panel.querySelector('canvas');
  const embed=panel.querySelector('details');
  const code=panel.querySelector('textarea');
  let generation=0;
  let palettes;
  sidebar.querySelector('input').onchange=async event=>{
    const file=event.currentTarget.files[0];
    const revision=++generation;
    figure.hidden=embed.hidden=true;
    if(!file)return;
    if(file.size>1_000_000||!format.test(file.type)){
      status.textContent='Choose an image up to 1 MB in PNG, JPEG, WebP, GIF, AVIF or BMP format.';
      return;
    }
    status.textContent='Matching catalog photos…';
    try{
      const image=await createImageBitmap(file);
      const scale=34/Math.max(image.width,image.height);
      const sample=document.createElement('canvas');
      sample.width=Math.max(1,Math.round(image.width*scale));
      sample.height=Math.max(1,Math.round(image.height*scale));
      const sampleContext=sample.getContext('2d',{willReadFrequently:true});
      sampleContext.drawImage(image,0,0,sample.width,sample.height);
      image.close();
      const pixels=sampleContext.getImageData(0,0,sample.width,sample.height).data;
      palettes??=fetch('/api/palettes').then(response=>{
        if(!response.ok)throw Error('Catalog unavailable');
        return response.json();
      }).then(data=>data.items).catch(error=>{palettes=undefined;throw error;});
      const candidates=await palettes;
      if(revision!==generation)return;
      const buckets=new Map();
      for(let i=0;i<pixels.length;i+=4){
        if(pixels[i+3]<48)continue;
        const rgb=[pixels[i],pixels[i+1],pixels[i+2]];
        const key=rgb.map(value=>value>>6).join('');
        const bucket=buckets.get(key)||{color:[0,0,0],count:0};
        rgb.forEach((value,channel)=>bucket.color[channel]+=value);
        bucket.count++;
        buckets.set(key,bucket);
      }
      const colors=[...buckets.entries()].sort((a,b)=>b[1].count-a[1].count).slice(0,24).map(([key,bucket])=>{
        const rgb=bucket.color.map(total=>total/bucket.count);
        let distance=Infinity, best;
        for(const item of candidates){
          const color=item.colors[0];
          if(!color)continue;
          const score=(color[0]-rgb[0])**2+(color[1]-rgb[1])**2+(color[2]-rgb[2])**2;
          if(score<distance){distance=score;best=item.key;}
        }
        return {key,rgb,best};
      });
      if(!colors.length)throw Error('The image has no visible pixels.');
      const response=await fetch('/api/products/thumbnails',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({keys:[...new Set(colors.map(color=>color.best).filter(Boolean))]})
      });
      if(!response.ok)throw Error('Catalog thumbnails are unavailable.');
      const thumbs=new Map(await Promise.all((await response.json()).items.filter(item=>item.url).map(async item=>{
        try{return [item.key,await loadImage(item.url)];}
        catch{return [item.key,null];}
      })));
      if(revision!==generation)return;
      if(![...thumbs.values()].some(Boolean))throw Error('The catalog did not return any product photos.');
      const tile=14;
      canvas.width=sample.width*tile;canvas.height=sample.height*tile;
      const context=canvas.getContext('2d');
      const lookup=new Map(colors.map(color=>[color.key,color]));
      for(let i=0;i<pixels.length;i+=4){
        if(pixels[i+3]<48)continue;
        const rgb=[pixels[i],pixels[i+1],pixels[i+2]];
        const key=rgb.map(value=>value>>6).join('');
        const color=lookup.get(key)||colors.reduce((best,item)=>{
          const distance=item.rgb.reduce((sum,value,channel)=>sum+(value-rgb[channel])**2,0);
          return distance<best.distance?{item,distance}:best;
        },{distance:Infinity}).item;
        const thumb=thumbs.get(color.best);
        const x=(i/4%sample.width)*tile,y=Math.floor(i/4/sample.width)*tile;
        context.fillStyle=`rgb(${rgb.join(' ')})`;
        context.fillRect(x,y,tile,tile);
        if(thumb){
          const size=Math.min(thumb.naturalWidth,thumb.naturalHeight);
          context.drawImage(thumb,(thumb.naturalWidth-size)/2,(thumb.naturalHeight-size)/2,size,size,x,y,tile,tile);
          context.globalAlpha=.25;
          context.fillRect(x,y,tile,tile);
          context.globalAlpha=1;
        }
      }
      const png=canvas.toDataURL();
      code.value=`<script>(()=>{const wrap=document.createElement('figure'),img=new Image(),credit=document.createElement('a');img.src=${JSON.stringify(png)};img.alt='Product mosaic';img.style.maxWidth='100%';credit.href=${JSON.stringify(site)};credit.textContent='Made with Logo Tree';wrap.append(img,document.createElement('br'),credit);document.currentScript.after(wrap);})()<\x2fscript>`;
      figure.hidden=embed.hidden=false;
      status.textContent='';
    }catch(error){
      if(revision===generation)status.textContent=error.message||'Could not build the preview.';
    }
  };
  embed.querySelector('button').onclick=async event=>{
    const button=event.currentTarget;
    try{await navigator.clipboard.writeText(code.value);button.textContent='Copied';}
    catch{code.focus();code.select();}
  };
  return {panel};
}
