export async function exportJPEG(surface) {
  const content = surface.querySelector('.widget-content');
  const area = content.getBoundingClientRect();
  if (!area.width || !area.height) throw new Error('Build a preview to export it.');
  const scale=Math.min(2,1500/area.width,1400/area.height);
  const canvas=document.createElement('canvas');
  canvas.width=Math.round(area.width*scale);
  canvas.height=Math.round(area.height*scale)+34;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='white';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  const items=[...content.querySelectorAll('img')].filter(image=>{
    const box=image.getBoundingClientRect();
    return box.width&&box.height;
  });
  const sources=new Map();
  for(const image of items) {
    const url=image.currentSrc||image.src;
    if(!sources.has(url)) sources.set(url,loadExportImage(url));
  }
  await Promise.all(sources.values());
  let missing=0;
  for(const image of items) {
    const box=image.getBoundingClientRect();
    const x=(box.left-area.left)*scale,y=(box.top-area.top)*scale;
    const w=box.width*scale,h=box.height*scale;
    const drawable=await sources.get(image.currentSrc||image.src);
    ctx.fillStyle='#eff3eb';
    ctx.fillRect(x,y,w,h);
    if(drawable) {
      const ratio=Math.min(w/drawable.naturalWidth,h/drawable.naturalHeight);
      const dw=drawable.naturalWidth*ratio,dh=drawable.naturalHeight*ratio;
      ctx.drawImage(drawable,x+(w-dw)/2,y+(h-dh)/2,dw,dh);
    } else missing++;
    const tile=image.parentElement.closest('.photo-tile');
    if(tile) {
      const style=getComputedStyle(tile);
      const tint=style.getPropertyValue('--tint').trim();
      if(tint) {
        ctx.globalAlpha=Number(style.getPropertyValue('--strength'))||0;
        ctx.fillStyle=tint;ctx.fillRect(x,y,w,h);ctx.globalAlpha=1;
      }
    }
  }
  ctx.font='13px system-ui';
  ctx.textAlign='right';
  ctx.fillStyle='#28674b';
  ctx.fillText('Made with Logo Tree',canvas.width-12,canvas.height-11);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.9));
  if(!blob)throw new Error('Could not export the JPEG.');
  return {file:new File([blob],'logo-tree-widget.jpg',{type:'image/jpeg'}),missing};
}

function loadExportImage(url) {
  return new Promise(resolve=>{
    const image=new Image();
    image.crossOrigin='anonymous';
    image.referrerPolicy='no-referrer';
    const timer=setTimeout(()=>resolve(null),2600);
    const finish=value=>{clearTimeout(timer);resolve(value);};
    image.onload=()=>finish(image);
    image.onerror=()=>finish(null);
    image.src=url;
  });
}
