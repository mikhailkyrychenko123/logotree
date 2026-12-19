"""Build independent production copies of Workbook v6 and its office maps."""
import argparse
import json
import re
import shutil
from pathlib import Path

SOURCE = Path(__file__).resolve().parents[1] / "previews" / "workbook-v6"
OFFICE = "flight-league-preview-20261213-homes/office-map-test"
ROUTES = {"game": "/game/", "tree": "/logotree.html", "make": "/free-for-your-site/"}


def rewrite(source, relative):
    if relative.name == "tree-flight-workbook-v6.html":
        source = source.replace("year-end-desktop.jpg?v=20261216", "year-end-desktop.jpg?v=20261217-ground")
        source = source.replace("year-end-mobile.jpg?v=20261216", "year-end-mobile.jpg?v=20261217-ground")
    source = re.sub(r"(?<![\w.])(?:window\.)?localStorage(?=\.(?:getItem|setItem|removeItem)\b)",
                    "window.logoTreeStorage", source)
    if relative.name in {"index-workbook-v6-modes-v13.js", "workbook-modes-v13.js",
                         "balloon-flight-workbook-v6-edge-menu.js"}:
        source = source.replace("new URLSearchParams(location.search)", "new URLSearchParams(window.logoTreeOptions)")
    if relative.name == "index-workbook-v6-modes-v13.js":
        source = source.replace("treeSvgWorker;treeSvgImage;treeLabelSvg;",
                                "treeSvgWorker;treeSvgImage;treeLabelSvg;treeGroundArt;treeGroundArtMode=``;treeGroundArtWorldX=0;treeGroundArtWorldY=0;treeGroundArtWidth=0;treeGroundArtHeight=0;", 1)
        create_anchor = "this.input.mouse?.disableContextMenu()"
        if create_anchor not in source:
            raise ValueError("Workbook scene creation anchor changed.")
        source = source.replace(create_anchor, """{
const host=document.getElementById('gameHost');
if(host){
  const art=document.createElement('img');
  art.className='tree-ground-art';
  art.alt='';art.draggable=false;art.decoding='async';art.loading='lazy';
  art.style.display='none';
  const anchor=host.querySelector('.tree-svg-layer')||host.querySelector('canvas');
  anchor?host.insertBefore(art,anchor):host.prepend(art);
  this.treeGroundArt=art;
}
}
this.input.mouse?.disableContextMenu()""", 1)
        ground_art_methods = """treeGroundAspect(){return this.scale.width<=640?770/850:633/1900}
treeGroundRootFraction(){return this.scale.width<=640?.10:.08}
treeGroundHeight(){return this.worldWidth*this.treeGroundAspect()}
frameTreeGround(){
  const camera=this.cameras?.main;
  const width=this.treeGroundArtWidth,height=this.treeGroundArtHeight;
  if(!camera||!width||!height||camera.width<=24||camera.height<=24)return false;
  const zoom=Math.min((camera.width-24)/width,(camera.height-24)/height);
  const x=this.treeGroundArtWorldX+width/2,y=this.treeGroundArtWorldY+height/2;
  const halfWidth=camera.width/(2*zoom),halfHeight=camera.height/(2*zoom);
  const left=Math.min(0,x-halfWidth),top=Math.min(0,y-halfHeight);
  camera.setBounds(left,top,Math.max(this.worldWidth,x+halfWidth)-left,Math.max(this.worldHeight,y+halfHeight)-top);
  camera.setZoom(zoom).centerOn(x,y);
  return true;
}
updateTreeGroundViewport(){
  const image=this.treeGroundArt,camera=this.cameras?.main;
  if(!image||!camera||image.style.display==='none')return;
  const top=camera.getWorldPoint(0,0),zoom=camera.zoom;
  const transform=`translate3d(${(this.treeGroundArtWorldX-top.x)*zoom}px,${(this.treeGroundArtWorldY-top.y)*zoom}px,0) scale(${zoom})`;
  if(image.style.transform!==transform)image.style.transform=transform;
}
ensureTreeGroundArt(rootY){
  if(rootY===null||this.diagnosticMode==='empty'||!this.treeGroundArt||!this.cameras?.main)return;
  const mobile=this.scale.width<=640,mode=mobile?'mobile':'desktop';
  const source=mobile?'/release-assets/assets/year-end-mobile.jpg?v=20261217-ground':'/release-assets/assets/year-end-desktop.jpg?v=20261217-ground';
  const image=this.treeGroundArt;
  this.treeGroundArtWidth=this.worldWidth;
  this.treeGroundArtHeight=this.treeGroundHeight();
  const rootsY=this.treeGroundRootFraction(),rootsX=.5;
  this.treeGroundArtWorldX=this.lastTreeRootX-this.treeGroundArtWidth*rootsX;
  this.treeGroundArtWorldY=rootY-this.treeGroundArtHeight*rootsY;
  const width=`${this.treeGroundArtWidth}px`,height=`${this.treeGroundArtHeight}px`;
  if(image.style.width!==width)image.style.width=width;
  if(image.style.height!==height)image.style.height=height;
  if(image.style.display==='none')image.style.display='block';
  if(this.treeGroundArtMode!==mode){
    this.treeGroundArtMode=mode;
    image.onload=()=>this.updateTreeGroundViewport();
    image.src=source;
  }
  this.updateTreeGroundViewport();
}
"""
        source = source.replace("showTreeSvg(e,t,n,r,i=0,a=0){let o=",
                                ground_art_methods+"showTreeSvg(e,t,n,r,i=0,a=0){let o=", 1)
        source = source.replace("e.style.transform=i,this.treeLabelSvg&&",
                                "e.style.transform=i,this.updateTreeGroundViewport(),this.treeLabelSvg&&", 1)
        source = source.replace("update(e,t){if(!this.logos.length||this.diagnosticMode===`empty`)return;this.cullingElapsed+=t;",
                                "update(e,t){if(!this.logos.length||this.diagnosticMode===`empty`)return;this.ensureTreeGroundArt(this.lastTreeRootY);this.updateTreeGroundViewport();this.cullingElapsed+=t;", 1)
        source = source.replace("getFlightPathPosition(e){", """getFlightPathPosition(e){
  if(e<0&&Number.isFinite(this.lastTreeRootY)){
    const root=this.getFlightPathPosition(0);
    if(root){
      const blend=Math.min(1,-e/.035);
      return {...root,x:root.x+(this.lastTreeRootX-root.x)*blend,
        y:root.y+(this.lastTreeRootY+this.treeGroundHeight()*.18-root.y)*blend};
    }
  }
""", 1)
        canvas_background = "backgroundColor:`#ffffff`,transparent:Ye!==`tiles`"
        if canvas_background not in source:
            raise ValueError("Workbook canvas transparency setting changed.")
        source = source.replace(canvas_background,
                                "backgroundColor:`#ffffff`,transparent:!0", 1)
        world_height = "Math.max(d,this.scale.height/this.fitZoom)"
        extended_height = "Math.max(d,this.scale.height/this.fitZoom,this.diagnosticMode!==`empty`?u+this.treeGroundHeight()*(1-this.treeGroundRootFraction())+48:0)"
        if source.count(world_height) < 2:
            raise ValueError("Workbook tree world height anchor changed.")
        source = source.replace(world_height, extended_height, 2)
        root_anchor = "this.lastTreeRootY=b.y,this.lastTreeRootX=b.x;"
        if root_anchor not in source:
            raise ValueError("Workbook tree root anchor changed.")
        source = source.replace(root_anchor, root_anchor+"this.ensureTreeGroundArt(b.y);", 1)
        resize_observer = (
            "if(t&&typeof ResizeObserver<`u`){let e=t.clientWidth,n=t.clientHeight,r=new ResizeObserver(t=>"
            "{let r=t[0]?.contentRect;if(!r)return;let i=Math.round(r.width),a=Math.round(r.height);"
            "(i!==e||a!==n)&&(e=i,n=a,this.drawTree(!1))});r.observe(t),"
            "this.events.once(J.Scenes.Events.SHUTDOWN,()=>r.disconnect())}"
        )
        if resize_observer not in source:
            raise ValueError("Workbook viewport resize handler changed.")
        source = source.replace(resize_observer, """if(t&&typeof ResizeObserver!=='undefined'){
  const syncViewport=()=>{
    const width=t.clientWidth,height=t.clientHeight;
    if(!width||!height)return;
    if(Math.abs(this.scale.width-width)<1&&Math.abs(this.scale.height-height)<1)return;
    this.scale.setParentSize(width,height);
    if(Math.abs(this.scale.width-width)>=1||Math.abs(this.scale.height-height)>=1){
      this.scale.resize(width,height);
    }
    this.drawTree(false);
  };
  const observer=new ResizeObserver(syncViewport);
  observer.observe(t);
  syncViewport();
  this.events.once(J.Scenes.Events.SHUTDOWN,()=>observer.disconnect());
}""", 1)
        source = source.replace("return[...e,...t]}var Fe=", """
const all=[...e,...t],active=window.logoTreeBoot?.demoFeeds;
const registry=window.logoTreeBoot?.treeFeeds;
const originals=new Map(all.map(item=>[item.id,item]));
const visible=Array.isArray(registry)?registry.map(({id,name})=>{
  const item=originals.get(id);
  if(item)return {...item,name};
  const canvas=document.createElement('canvas');
  canvas.width=360;canvas.height=240;
  return {id,name,canvas,stress:true};
}):Array.isArray(active)?all.filter(item=>active.includes(item.id)):all;
await Promise.all(visible.map(async item=>{
  const replacement=window.logoTreeBoot?.feedMosaics?.[item.id];
  if(!replacement)return;
  const image=new Image();image.src=replacement.layers.overview.url+'?v=1';
  try {
    await waitForLogoStartup(image.decode(),9000,'Published mosaic timed out');
    const scale=Math.min(1,720/Math.max(image.naturalWidth,image.naturalHeight));
    item.canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
    item.canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    const context=item.canvas.getContext('2d');
    context.imageSmoothingQuality='high';
    context.drawImage(image,0,0,item.canvas.width,item.canvas.height);
  } catch(error) { console.warn(error); }
}));
return visible}var Fe=""", 1)
        # Scene geometry uses permanent plots. Only visible logos enter the catalog
        # and fill those plots, in their existing feed order.
        source = source.replace("usesFixedStressTreeSvg(){", """permanentPlotCount(){
  return Array.isArray(window.logoTreeBoot?.demoFeeds)?Math.max(ae,window.logoTreeBoot.plotCapacity||0,this.logos.length):this.logos.length;
}
hasPermanentSvgLayout(){
  return this.treeRenderMode!=='tiles'&&Array.isArray(window.logoTreeBoot?.treeFeeds);
}
treeLayoutKey(){
  if(this.hasPermanentSvgLayout())return 'permanent-svg-plots-v2-'+this.permanentPlotCount();
  return 'scenic-base-v2-'+ge(this.logos)+'-'+(this.birdSprites.length?'birds':'no-birds');
}
usesFixedStressTreeSvg(){""", 1)
        # The worker SVG already contains every branch. Use the same lightweight
        # draw path as the prebuilt SVG instead of tracing each mosaic outline.
        source = source.replace('this.treeRenderMode===`svg`&&this.usesFixedStressTreeSvg()),O=',
                                'this.treeRenderMode===`svg`&&(this.usesFixedStressTreeSvg()||this.hasPermanentSvgLayout())),O=', 1)
        source = source.replace("showTreeSvg(e,t,n,r,i=0,a=0){let o=",
                                """showTreeSvg(e,t,n,r,i=0,a=0){
if(this.pendingTreeImage===t)return;
this.pendingTreeImage=t;
let o=""", 1)
        source = source.replace("this.treeSvgObjectUrl=s,this.treeSvgDisplayWidth=n",
                                "this.pendingTreeImage=undefined,this.treeSvgObjectUrl=s,this.treeSvgDisplayWidth=n", 1)
        source = source.replace("o.onerror=()=>URL.revokeObjectURL(s),o.src=s",
                                "o.onerror=()=>{this.pendingTreeImage=undefined;URL.revokeObjectURL(s)},o.src=s", 1)
        source = source.replace("`${ge(this.logos)}-${this.birdSprites.length?`birds`:`no-birds`}`",
                                "this.treeLayoutKey()")
        source = source.replace("this.logoIndexById=new Map(e.map((e,t)=>[e.id,t]));",
                                """this.logoIndexById=new Map(e.map((e,t)=>[e.id,t]));
if(this.hasPermanentSvgLayout())this.plotLabelKey=JSON.stringify(e.map(({id,name,displayAspect})=>[id,name,displayAspect]));""", 1)
        source = source.replace("this.logos.length===ae&&this.logos.every(e=>e.stress===!0)",
                                "false /* The fixed image has no scenic branches. */", 1)
        source = source.replace("let c=Math.max(1,Math.ceil(this.logos.length/ie)),l=1180", """
// Two physical branches at the base have no plot identity or landing anchor.
const scenicBranches=2;
const plotCount=this.permanentPlotCount()+scenicBranches;
const plotLogos=Array.from({length:plotCount},(_,index)=>this.logos[index-scenicBranches]??{
  scenicBranch:index<scenicBranches,
  id:'empty-plot-'+(index+1),width:120,height:72,stress:true,emptyPlot:true,shapeCells:new Uint8Array(120*72)
});
let c=Math.max(1,Math.ceil(plotCount/ie)),l=1180""", 1)
        source = source.replace("Math.max(0,this.logos.length-1),n=b.y", "Math.max(0,plotCount-1),n=b.y", 1)
        source = source.replace("let oe=this.logos.map", "let oe=plotLogos.map", 1)
        source = source.replace("f=250*(e.height/e.width),p=s[r]",
                                "aspect=this.hasPermanentSvgLayout()?(window.logoTreeBoot?.feedMosaics?.[e.id]?.aspect||e.displayAspect||0.6):e.height/e.width,"
                                "logoWidth=this.hasPermanentSvgLayout()?Math.min(250,190/aspect):250,f=logoWidth*aspect,p=s[r]", 1)
        source = source.replace("n.currentImage=r,n.currentLayer=t,a.tree.mosaicImage=r",
                                "n.currentImage=r,n.currentLayer=t,a.tree.displayAspect??=r.naturalHeight/r.naturalWidth,a.tree.mosaicImage=r", 1)
        source = source.replace("this.flightBranchAnchors.push({x:d.x+", "if(!e.scenicBranch)this.flightBranchAnchors.push({x:d.x+", 1)
        source = source.replace("number:this.flightBranchAnchors.length+1}",
                                "number:t-scenicBranches+1,plotId:'plot-'+(t-scenicBranches+1)}", 1)
        source = source.replace("let g=Math.abs(m-d.x)+250+190",
                                "if(e.emptyPlot)return {logo:e,index:t,side:a,attach:d,width:250,height:f,x:m,y:h};let g=Math.abs(m-d.x)+250+190", 1)
        source = source.replace("this.positions.set(e.id,{x:m,y:h,width:250,height:f",
                                "this.positions.set(e.id,{x:m,y:h,width:logoWidth,height:f", 1)
        source = source.replace("{logo:e,index:t,side:a,attach:d,width:250,height:f,x:m,y:h}});",
                                "{logo:e,index:t,side:a,attach:d,width:logoWidth,height:f,x:m,y:h}});", 1)
        start = source.index("async function yn(e)")
        finish = source.index("function bn(e)", start)
        source = source[:start] + """function drawProductContained(context,image,x,y,width,height){
  const ratio=Math.min(width/image.width,height/image.height);
  const w=image.width*ratio,h=image.height*ratio;
  context.drawImage(image,x+(width-w)/2,y+(height-h)/2,w,h);
}
async function yn(blob){
  const bitmap=await createImageBitmap(blob);
  const scale=Math.min(1,vt/Math.max(bitmap.width,bitmap.height));
  if(scale===1)return bitmap;
  const width=Math.max(1,Math.round(bitmap.width*scale)),height=Math.max(1,Math.round(bitmap.height*scale));
  try{
    try{return await createImageBitmap(bitmap,{resizeWidth:width,resizeHeight:height,resizeQuality:'high'});}
    catch{
      const canvas=document.createElement('canvas');
      canvas.width=width;canvas.height=height;
      const context=canvas.getContext('2d');
      if(!context)throw Error('2D canvas is unavailable');
      context.imageSmoothingQuality='high';
      context.drawImage(bitmap,0,0,width,height);
      return await createImageBitmap(canvas);
    }
  }finally{bitmap.close();}
}
""" + source[finish:]
        source = source.replace("y.drawImage(i.bitmap,-d/2,-f/2,d,f)", "drawProductContained(y,i.bitmap,-d/2,-f/2,d,f)")
        source = source.replace("y.drawImage(i.bitmap,s+l,c+u,d,f)", "drawProductContained(y,i.bitmap,s+l,c+u,d,f)")
        source = source.replace("v.drawImage(w.item.bitmap,-s/2,-s/2,s,s)", "drawProductContained(v,w.item.bitmap,-s/2,-s/2,s,s)")
        source = source.replace("v.drawImage(w.item.bitmap,t+a,r+a,s,s)", "drawProductContained(v,w.item.bitmap,t+a,r+a,s,s)")
        source = source.replace("b.drawImage(w.item.bitmap,-d/2,-d/2,d,d)", "drawProductContained(b,w.item.bitmap,-d/2,-d/2,d,d)")
        source = source.replace("b.drawImage(w.item.bitmap,m+u,_+u,d,d)", "drawProductContained(b,w.item.bitmap,m+u,_+u,d,d)")
        source = source.replace("updateTreeLabelSvg(oe,this.worldWidth", "updateTreeLabelSvg(oe.filter(({logo})=>!logo.emptyPlot),this.worldWidth", 1)
        source = source.replace("updateTreeLabelSvg(e,t,n){let r=this.treeLabelSvg;if(!r)return;",
                                """updateTreeLabelSvg(e,t,n){let r=this.treeLabelSvg;if(!r)return;
if(this.hasPermanentSvgLayout()){
  const revision=t+'x'+n+':'+this.plotLabelKey;
  if(revision===this.permanentLabelRevision)return;
  this.permanentLabelRevision=revision;
}
""", 1)
        source = source.replace("let c=e.map(({logo:e,index:t,side:n,attach:r,width:i,height:a,x:o,y:s})",
                                """const plotGeometry=Array.isArray(window.logoTreeBoot?.treeFeeds)
  ?e.map(plot=>({...plot,width:250,height:150,logo:{width:120,height:72,stress:true,shapeCells:[]}})):e;
let c=plotGeometry.map(({logo:e,index:t,side:n,attach:r,width:i,height:a,x:o,y:s})""", 1)
        source = source.replace("let c=se.has(e.id),u=(r.x+o)/2", "if(e.emptyPlot)return;let c=se.has(e.id),u=(r.x+o)/2", 1)
        source = source.replace("t=e.searchParams.get(`l`)||e.searchParams.get(`logo`);return t?Zn",
                                "t=window.logoTreeBoot?.focusLogo||e.searchParams.get(`l`)||e.searchParams.get(`logo`);return t?Zn", 1)
        source = source.replace("fetch(workbookMosaicVersion(n.mappingUrl),{cache:`force-cache`})",
                                "fetch(workbookMosaicVersion(n.detailMappingUrl||n.mappingUrl),{cache:`force-cache`})", 1)
        detail_grid = Path(__file__).with_name("release_detail_grid.js").read_text(encoding="utf-8")
        source = source.replace("function Hn(e){", detail_grid + "\nfunction Hn(e){", 1)
        source = source.replace("if(!t.retained)return;if(t.mapping=i,dn()",
                                "if(!t.retained)return;i=makeLargerProductTiles(i);if(t.mapping=i,dn()", 1)
        source = source.replace("e.tree={...e.tree,cellSize:t.cellSize,productsByCell:i",
                                "e.tree={...e.tree,galleryProducts:t.galleryProducts,cellSize:t.cellSize,productsByCell:i", 1)
        source = source.replace("let t=[...new Map([...e.tree.productsByCell.values()].map(e=>[e.key,e])).values()]",
                                "let t=[...new Map((e.tree.galleryProducts||[...e.tree.productsByCell.values()]).map(e=>[e.key,e])).values()]", 1)
        source = source.replace("tileTintColors:Nn(t.tileTintColors),tileTintAlpha:Nn(t.tileTintAlpha)",
                                "tileTintColors:t.tileTintColors instanceof Uint8Array?t.tileTintColors:Nn(t.tileTintColors),"
                                "tileTintAlpha:t.tileTintAlpha instanceof Uint8Array?t.tileTintAlpha:Nn(t.tileTintAlpha)", 1)
        popup_zoom = Path(__file__).with_name("release_logo_zoom.js").read_text(encoding="utf-8")
        zoom_hooks = {
            "function Hn(e){if(!Lt)return;": popup_zoom + "\nfunction Hn(e){if(popupZoomEnabled()||!Lt)return;",
            "function Un(e,t,n){if(!Lt)return;": "function Un(e,t,n){if(!Lt)return;if(popupZoomEnabled()){t=Math.min(t,1);n=false;}",
            "productDetailActive(){return ": "productDetailActive(){return !popupZoomEnabled()&&",
            "if(this.treeRenderMode!==`tiles`)this.updateTreeSvgViewport()};this.game.events.on": (
                "if(this.treeRenderMode!==`tiles`)this.updateTreeSvgViewport();syncLogoZoomIndicator(this)};this.game.events.on"),
            '()=>this.game.events.off("postrender",syncSvgFrame)': (
                '()=>{this.game.events.off("postrender",syncSvgFrame);this.logoZoomIndicator?.remove();'
                'this.logoZoomIndicator=null}'),
            'this.input.on(`pointerup`,e),this.input.on(`pointerupoutside`,e)': (
                'this.input.on(`pointerup`,pointer=>{handleLogoZoomClick(this,pointer);e(pointer)}),'
                'this.input.on(`pointerupoutside`,e)'),
            "activate:(e,t,n,r,i)=>{let a=$.logos.find(t=>t.id===e.id);": (
                "activate:(e,t,n,r,i)=>{let a=$.logos.find(t=>t.id===e.id);"
                "if(popupZoomEnabled()){if(!logoAtZoomPoint($.scene,{x:t,y:n})&&a)void openLogoStorefront(a);return;}"),
            "i.setZoom(o);let s=i.getWorldPoint(e.x,e.y)": (
                "i.setZoom(limitLogoZoom(this,o,a));let s=i.getWorldPoint(e.x,e.y)"),
            "a.setZoom(J.Math.Clamp(a.zoom*n/this.pinchDistance,this.fitZoom,40))": (
                "a.setZoom(limitLogoZoom(this,J.Math.Clamp(a.zoom*n/this.pinchDistance,this.fitZoom,40),o))"),
        }
        for original, patched in zoom_hooks.items():
            if original not in source:
                raise ValueError(f"Workbook popup zoom hook changed: {original}")
            source = source.replace(original, patched, 1)
        # Inspecting a tile opens a modal while keeping its detailed logo focused.
        # Clearing focus here also evicts the detailed thumbnails at the same zoom.
        tile_click = "this.clearFocusForClick(t.id);let n=this.cameras.main.getWorldPoint(e.x,e.y);this.callbacks.activate(t,n.x,n.y,this.cameras.main.zoom,`tile`)"
        if tile_click not in source:
            raise ValueError("Workbook product tile click handler changed.")
        source = source.replace(tile_click, tile_click.removeprefix("this.clearFocusForClick(t.id);"), 1)
        background_click = "requestAnimationFrame(()=>{this.dragMoved||this.clearFocusForClick(e)})"
        if background_click not in source:
            raise ValueError("Workbook background click handler changed.")
        source = source.replace(background_click, """requestAnimationFrame(()=>{
  if(!this.dragMoved&&!document.getElementById('productModal')?.classList.contains('open')){
    this.clearFocusForClick(e);
  }
})""", 1)
        # A late WebP load must not overwrite the product mapping's grid dimensions.
        source = source.replace("a.tree.width=Math.max(1,Math.round(r.naturalWidth/o)),a.tree.height=Math.max(1,Math.round(r.naturalHeight/o))",
                                "a.tree.width=n.mapping?.width??Math.max(1,Math.round(r.naturalWidth/o)),"
                                "a.tree.height=n.mapping?.height??Math.max(1,Math.round(r.naturalHeight/o))", 1)
        source = source.replace('n.setAttribute(`aria-hidden`,`true`),n.style.display=`none`,e.insertBefore(n,t||null),this.treeLabelSvg=n',
                                """n.style.zIndex='2',
n.addEventListener('click',event=>{const id=event.target.closest('[data-logo-id]')?.dataset.logoId;if(id)Pr(id);}),
n.addEventListener('keydown',event=>{const id=event.target.dataset.logoId;if(id&&(event.key==='Enter'||event.key===' ')){event.preventDefault();Pr(id);}}),
n.style.display=`none`,e.insertBefore(n,t||null),this.treeLabelSvg=n""", 1)
        source = source.replace('return`<text x="${a.toFixed(1)}" y="${o.toFixed(1)}" text-anchor="start"',
                                'return`<text data-logo-id="${pe(e.id)}" tabindex="0" role="link" pointer-events="all" cursor="pointer" x="${a.toFixed(1)}" y="${o.toFixed(1)}" text-anchor="start"', 1)
        source = source.replace("function Pr(e){let t=$.logos.find(t=>t.id===e);if(t){if(Lt)",
                                """function Pr(e){let t=$.logos.find(t=>t.id===e);if(t){
if(popupZoomEnabled())return void openLogoStorefront(t);
if(t.tree&&window.logoTreeBoot?.treeFeeds?.some(feed=>feed.id===e&&!feed.demo))return Nr(t);
if(Lt)""", 1)
        source = source.replace("new Map((t.items||[]).map(e=>[e.id,e]))",
                                "new Map([...(t.items||[]).map(e=>[e.id,e]),...Object.entries(window.logoTreeBoot?.feedMosaics||{})])", 1)
        source = source.replace("function Mr(e){", """function formatProductPrice(product){
  const {price,currency}=product;
  return price==null||price===''?'':[price,currency].filter(value=>value!=null&&value!=='').join(' ');
}
function formatProductSku(product){return product.sku?'SKU: '+product.sku:'';}
function validFeedImage(url){
  return typeof url==='string'&&(url.startsWith('https://')||/^\\/product-thumbs\\/[a-f0-9]{2}\\/[a-f0-9]{64}\\.webp$/.test(url));
}
function loadFeedImage(image,product){
  image.referrerPolicy='no-referrer';
  image.hidden=false;
  image.onerror=()=>{
    const fallback=product.sourceImageUrl;
    image.onerror=()=>{image.hidden=true;};
    if(validFeedImage(fallback)&&fallback!==product.imageUrl)image.src=fallback;
    else image.hidden=true;
  };
  image.src=product.imageUrl;
}
function Mr(e){""", 1)
        source = source.replace('t.src=e.imageUrl,t.alt=e.title,Q(`productPrice`)',
                                'loadFeedImage(t,e),t.alt=e.title,Q(`productPrice`)', 1)
        source = source.replace("[e.merchantId,e.category].filter(Boolean).join(` · `)",
                                "[e.merchantId,e.category,formatProductSku(e)].filter(Boolean).join(` · `)", 1)
        source = source.replace('Q(`productPrice`).textContent=e.price?`${e.price} ${e.currency||``}`:``',
                                'Q(`productPrice`).textContent=formatProductPrice(e)', 1)
        source = source.replace("s.price?[s.price,s.currency].filter(Boolean).join(` `):``",
                                "formatProductPrice(s)", 1)
        source = source.replace("Or(s.merchantId||``)+`</small><p class=\"tooltip-price\">",
                                "Or([s.merchantId,formatProductSku(s)].filter(Boolean).join(` · `))+`</small><p class=\"tooltip-price\">", 1)
        source = source.replace('$e(`candidateLimit`,100,1e3,50)', '$e(`candidateLimit`,10,500,10)')
        source = source.replace('"./workbook-modes-v13.js"', '"./workbook-modes-v13.js?v=9"')
        source = source.replace('./balloon-flight-workbook-v6-edge-menu.js', './balloon-flight-workbook-v6-edge-menu.js?v=44')
        source = source.replace(
            'i.replaceChildren();for(let[t,n]of e.slice(0,jt).entries())',
            'i.replaceChildren();const listed=window.logoTreeBoot?.mode==="tree"?e.slice(-jt).reverse():e.slice(0,jt);'
            'for(let[t,n]of listed.entries())', 1)
        source = source.replace('let a=n.tree?.placeholder?`Mosaic queued · focus to load`',
                                'const mosaic=window.logoTreeBoot?.feedMosaics?.[n.id]?.layers.overview.url;'
                                'let a=mosaic?"":n.tree?.placeholder?`Mosaic queued · focus to load`', 1)
        source = source.replace(
            '<img class="logo-thumb" alt="" src="`+(n.galleryPreview||=En(n.canvas,72))+`"><span><strong>`+Or(n.name)+`</strong><small>`+a+`</small>',
            '<img class="logo-thumb" alt="" loading="lazy" decoding="async" src="`+'
            '(mosaic?mosaic+"?v=1":(n.galleryPreview||=En(n.canvas,72)))+'
            '`"><span><strong>`+Or(n.name)+`</strong>`+(a?`<small>`+a+`</small>`:"")+`', 1)
        source = source.replace(
            "getLogos(){return $.logos.slice(0,20).map(logo=>({id:logo.id,name:logo.name,thumb:logo.galleryPreview||=En(logo.canvas,72)}));},",
            """getLogos(){
   return $.logos.slice(-20).reverse().map(logo=>{
     const published=window.logoTreeBoot?.feedMosaics?.[logo.id]?.layers.overview.url;
     return {id:logo.id,name:logo.name,thumb:published||(logo.galleryPreview||=En(logo.canvas,72))};
   });
 },""", 1)
        original = 'n.replaceChildren();for(let e of t.slice(0,80)){'
        replacement = '''n.replaceChildren();const pageSize=24, more=document.createElement("button");
more.type="button";more.className="search-more";let shown=0;
if(window.logoTreeBoot?.treeFeeds?.some(feed=>feed.id===e.id&&!feed.demo)){
  const description=Q('brandDescription'), preview=Q('brandMosaic');
  description.textContent='Loading feed products…';
  preview.src=window.logoTreeBoot.feedMosaics[e.id].original;
  const heading=document.createElement('h3');heading.textContent='Feed products';
  n.before(heading);
  const legacyHeading=heading.previousElementSibling;
  if(legacyHeading?.textContent.trim()==='Products used in this logo')legacyHeading.hidden=true;
  let cursor=0;
  const load=async ()=>{
    more.disabled=true;
    try {
      const response=await fetch('/feed-mosaic/catalog?'+new URLSearchParams({feed:e.id,after:cursor}));
      if(!response.ok)throw new Error('Feed products are unavailable.');
      const page=await response.json();
      if(n.dataset.currentFeed!==e.id)return;
      Q('brandTitle').textContent=page.name;
      Q('brandSubtitle').textContent=Number(page.products).toLocaleString()+' products';
      description.textContent=page.description||'';
      if(page.site?.startsWith('https://')){
        const link=document.createElement('a');link.href=page.site;link.textContent=page.site;
        link.target='_blank';link.rel='noopener noreferrer';description.append(document.createElement('br'),link);
      }
      more.remove();
      for(const product of page.items){
        const tile=document.createElement('button');tile.type='button';tile.className='product-tile';
        if(validFeedImage(product.imageUrl)){
          const image=document.createElement('img');image.loading='lazy';image.alt='';loadFeedImage(image,product);
          tile.append(image);
        }
        const title=document.createElement('b');title.textContent=product.title;tile.append(title);
        const details=[formatProductPrice(product),formatProductSku(product)].filter(Boolean);
        if(details.length){
          const meta=document.createElement('small');meta.textContent=details.join(' · ');tile.append(meta);
        }
        if(validFeedImage(product.imageUrl)){
          tile.onclick=()=>Mr({...product,url:product.url?.startsWith('https://')?product.url:product.imageUrl});
        }else{
          tile.disabled=true;
        }
        n.append(tile);
      }
      cursor=page.next;
      if(cursor!==null){more.textContent='Load more';n.append(more);}
    }catch(error){
      if(n.dataset.currentFeed===e.id){description.textContent=error.message;more.textContent='Retry';n.append(more);}
    }finally{more.disabled=false;}
  };
  n.dataset.currentFeed=e.id;
  heading.dataset.feedGalleryHeading='';
  more.onclick=load;Yn('brandModal');void load();return;
}
n.dataset.currentFeed='';
const appendPage=()=>{more.remove();for(let e of t.slice(shown,shown+pageSize)){'''
        replacement = replacement.replace("n.replaceChildren();", """document.querySelector('[data-feed-gallery-heading]')?.remove();
if(n.previousElementSibling?.textContent.trim()==='Products used in this logo')n.previousElementSibling.hidden=false;
n.replaceChildren();""", 1)
        if original not in source:
            raise ValueError("Workbook product gallery changed; update the pagination patch.")
        source = source.replace(original, replacement, 1)
        source = source.replace('<img decoding="async" src="${Or(e.imageUrl)}"', '<img loading="lazy" decoding="async" src="${Or(e.imageUrl)}"', 1)
        source = source.replace('Mr(e),n.append(t)}Yn(`brandModal`)',
            '''Mr(e),n.append(t)}
shown=Math.min(shown+pageSize,t.length);
if(shown<t.length){more.textContent="Load more · "+shown+" of "+t.length;n.append(more);}
};more.onclick=appendPage;appendPage();Yn(`brandModal`)''', 1)
    if relative.name == "balloon-flight-workbook-v6-edge-menu.js":
        source = source.replace('./branch-estates-workbook-v6-profile2.js',
                                './branch-estates-workbook-v6-profile2.js?v=2', 1)
        battle_icon = re.search(r'<button data-battle[^>]*><span[^>]*>(<svg[^<]*<path[^>]*></svg>)', source)
        if not battle_icon:
            raise ValueError("Battle menu icon was not found.")
        source = source.replace(
            "pin.title='Moor at occupied branch '+anchor.number;",
            "pin.title='Moor at occupied branch '+anchor.number+' · Battle';", 1)
        source = source.replace(
            "      pin.addEventListener('click',()=>this.stopAndMoor(anchors.find",
            f"""      pin.insertAdjacentHTML('beforeend','<span class="branch-battle-badge" aria-hidden="true">{battle_icon[1]}</span>');
      pin.addEventListener('click',()=>this.stopAndMoor(anchors.find""", 1)
        source = source.replace(
            "crowEnabled=new URLSearchParams(window.logoTreeOptions).get('crows')==='1';",
            """crowEnabled=window.logoTreeBoot?.mode==='game';
setFlightObjectsVisible(visible){
  this.giftsRoot.hidden=!visible;
  if(this.flyingCrow)this.flyingCrow.node.hidden=!visible;
}""", 1)
        source = source.replace("  this.stage='choosing';",
                                "  this.stage='choosing';\n  this.setFlightObjectsVisible(false);", 1)
        source = source.replace("    this.stage='flying';",
                                "    this.stage='flying';\n    this.setFlightObjectsVisible(true);", 1)
        source = source.replace("  this.stage='flying';\n  this.lastAnchorScreen",
                                "  this.stage='flying';\n  this.setFlightObjectsVisible(true);\n  this.lastAnchorScreen", 1)
        source = source.replace("(Math.random()-.5)*92", "(Math.random()-.5)*56", 1)
        source = source.replace('<button class="flight-exit" type="button">Exit flight</button>',
                                '<button class="flight-control flight-step-up" type="button">↑ Up</button>'
                                '<button class="flight-control flight-step-down" type="button">↓ Down</button>', 1)
        source = source.replace(
            'this.layer.querySelector(`.flight-exit`).addEventListener(`click`,()=>this.onExit()),', '', 1)
        source = source.replace("  this.steeringPad=pad;", """  this.steeringPad=pad;
  for(const [name,endpoint] of [['up',1],['down',0]]){
    this.controls.querySelector('.flight-step-'+name).addEventListener('click',()=>{
      if(this.stage==='parked'||this.stage==='choosing')this.resumeFlight();
      if(this.stage!=='flying')return;
      this.treeJourney={from:this.progress,to:endpoint===0?-.035:1,started:performance.now()};
      this.lateral=this.verticalOffset=0;
    });
  }
""", 1)
        source = source.replace("resumeFlight(){\n  if(this.destroyed)return;",
                                "resumeFlight(){\n  if(this.destroyed)return;\n  this.treeJourney=null;", 1)
        source = source.replace("progress=.015", "progress=-.035", 1)
        source = source.replace("this.progress+=e*(this.thrustHeld?.027:.009);",
                                 """this.updateTreeTravel(e);
""", 1)
        source = source.replace("upHeld=false;downHeld=false;verticalOffset=0;updateFlight(e)", """
treeJourney=null;
updateTreeTravel(seconds){
  if(!this.treeJourney){
    this.progress+=seconds*(this.thrustHeld?.027:.009);
    return;
  }
  const {from,to,started}=this.treeJourney;
  const t=Math.min(1,(performance.now()-started)/1600);
  this.progress=from+(to-from)*(t*t*(3-2*t));
}
upHeld=false;downHeld=false;verticalOffset=0;updateFlight(e)""", 1)
        source = source.replace("this.scene.setFlightCamera(a.x,a.y,.68);",
            "if(!(this.treeJourney?.to<0&&this.progress<=this.treeJourney.to&&this.scene.frameTreeGround?.()))this.scene.setFlightCamera(a.x,a.y,.68);", 1)
        source = source.replace("if(this.progress>=1){", "if(this.progress>=1&&!this.treeJourney){", 1)
        source = source.replace(
            "JSON.parse(localStorage.getItem('logotree.treehouseBuilt.v1')||'null')?.number",
            "homePlotId(JSON.parse(localStorage.getItem('logotree.treehouseBuilt.v1')||'null'))")
        source = source.replace("own!==anchor.number", "own!==anchor.plotId")
        source = source.replace("anchor.number===own", "anchor.plotId===own")
        source = """function homePlotId(home) {
  return home?.plotId ?? (Number.isInteger(home?.number) ? 'plot-'+home.number : null);
}
""" + source
        source = source.replace("    fallback.append(close,direct);",
            """    const status=document.createElement('span');
    status.setAttribute('role','status');
    status.textContent='Loading your profile…';
    fallback.append(status);
    const slowLoad=setTimeout(()=>{
      status.textContent='The profile is taking longer than expected.';
      fallback.append(close,direct);
    },5000);""")
        source = source.replace("if(event.data?.type==='traveler-overlay-ready')fallback.hidden=true;",
                                "if(event.data?.type==='traveler-overlay-ready'){clearTimeout(slowLoad);fallback.hidden=true;}")
        source = source.replace("      window.removeEventListener('message',listener);\n      overlay.remove();",
                                "      clearTimeout(slowLoad);\n      window.removeEventListener('message',listener);\n      overlay.remove();")
    if relative.name == "workbook-shell-v3.js":
        source = source.replace("  workspace.after(footer);", """  workspace.after(footer);
  const destination = {logos:'gallery',economics:'economy',statistics:'stats',help:'help'}[location.hash.slice(1)];
  if(destination) reveal(destination);
  const company = new URLSearchParams(location.search).get('query');
  if(company){
    search.value=company;
    search.dispatchEvent(new Event('input',{bubbles:true}));
  }""", 1)
        source = source.replace("    help: ['Help'", "    account: ['Account settings', 'info', () => location.assign('/account/')],\n    help: ['Help'")
        source = source.replace("Settings: [['Workspace'", "Settings: [['Account', 'account'], ['Workspace'")
        source = source.replace("  function sidebarOpen(open) {",
                                "  const mobile = matchMedia('(max-width: 800px), (max-width: 960px) and (pointer: coarse)');\n"
                                "  function sidebarOpen(open) {", 1)
        source = source.replace("    toggle.textContent = open ? '‹' : '›';",
                                "    toggle.textContent = mobile.matches ? (open ? '×' : '☰') : (open ? '‹' : '›');", 1)
        source = source.replace("  header.append(brand, tabs, upper, collapsedSearch);", """  header.append(brand, tabs, upper, collapsedSearch);
  function positionSidebarToggle() {
    if (mobile.matches) header.insertBefore(toggle,tabs);
    else workspace.append(toggle);
    sidebarOpen(studioMode || !mobile.matches);
  }
  positionSidebarToggle();
  mobile.addEventListener('change',positionSidebarToggle);""", 1)
    if relative.name == "branch-estates-workbook-v6-profile2.js":
        source = source.replace("if (home?.number === branch) {",
                                "if ((home?.plotId ?? (home ? 'plot-'+home.number : null)) === 'plot-'+branch) {")
        source = source.replace("  const list = make('div', 'branch-owned-list');",
            """  const community = make('a', '', 'Office activity and messages');
  community.href = '/game/office/?profile=1&profileTab=messages&view=offices';
  body.append(community);
  fetch('/auth/social/offices',{cache:'no-store'}).then(response=>response.ok?response.json():null).then(data=>{
    if(!data||!dialog.open)return;
    homes.forEach((home,index)=>{
      const captured=data.items.find(office=>office.id===home.id)?.captor;
      if(!captured)return;
      const row=make('div','branch-owned-office captured');
      row.style.cssText='background:#f3e8e4;border-color:#dcc2ba;display:block;padding:9px';
      row.append(make('strong','','Estate #'+home.publicId));
      row.append(make('p','','Captured by '+captured.name+(captured.branch?' · Branch '+captured.branch:'')));
      for(const [label,url] of [
        ['Reclaim your office','/game/office/?profile=1&profileTab=messages&view=offices'],
        ['See captor’s offices','/game/office/?profile=1&profileTab=messages&view=offices&rival='+encodeURIComponent(captured.id)],
        ['Write a message','/game/office/?profile=1&profileTab=messages&peer='+encodeURIComponent(captured.id)],
      ]){
        const link=make('a','',label);
        link.href=url;link.style.marginRight='12px';row.append(link);
      }
      cards[index]=row;
    });
    renderPage();
  }).catch(()=>{});
  const list = make('div', 'branch-owned-list');""", 1)
    old_office = "/phaser2/" + OFFICE
    source = source.replace(old_office + "/battle/index.html", "/game/raid/")
    source = source.replace(old_office + "/index.html", "/game/office/")
    source = source.replace(old_office + "/'", "/game/office/'")
    source = source.replace(old_office + "/estate-styles.js", "/release-assets/" + OFFICE + "/estate-styles.js")
    source = source.replace(old_office + "/tree-crown.js", "/release-assets/" + OFFICE + "/tree-crown.js")
    source = source.replace("office + 'house-map-review/assets/'", repr("/release-assets/" + OFFICE + "/house-map-review/assets/"))
    source = source.replace("office + 'units/storyboards/'", repr("/release-assets/" + OFFICE + "/units/storyboards/"))
    source = source.replace("mountOfficePatrol(mapFrame, new URL(office, location.origin)",
                            f"mountOfficePatrol(mapFrame, new URL('/release-assets/{OFFICE}/', location.origin)")
    source = source.replace("/phaser2/tree-flight-workbook-v6.html", "/game/")
    source = source.replace('new URL("battle/index.html", document.baseURI)', 'new URL("/game/raid/", location.origin)')
    source = source.replace("new URL('./" + OFFICE + "/index.html', location.href)",
                            "new URL('/game/office/', location.origin)")
    if relative.name == "workbook-modes-v13.js":
        source = source.replace("  let mode;", """  const flightRequestedAtEntry=new URLSearchParams(window.logoTreeOptions).get('flight')!=='0';
  window.logoTreeFlightStarted=false;
  window.logoTreeFlightRequested=false;
  const launchButton=element('button','wb-flight-launch','Start flight  →');
  launchButton.type='button';launchButton.hidden=true;
  const loadingMessage=document.querySelector('#loadingOverlay .loading-message');
  loadingMessage?.append(launchButton);
  function showFlightReady(){
    const overlay=document.getElementById('loadingOverlay');
    if(!overlay||!window.logoTreeFlightRequested||window.logoTreeFlightStarted)return;
    overlay.classList.remove('hidden','inline');overlay.classList.add('ready');
    const spinner=overlay.querySelector('.spinner');if(spinner)spinner.hidden=true;
    const title=overlay.querySelector('strong');if(title)title.textContent='Your flight is ready';
    const note=document.getElementById('loadingText');if(note)note.textContent='Take a moment to explore the tree, then start when you are ready.';
    launchButton.hidden=false;
  }
  window.addEventListener('logo-tree-flight-ready',showFlightReady);
  launchButton.addEventListener('click',()=>{
    window.logoTreeFlightStarted=true;
    document.body.classList.add('wb-flight-launched');
    api.setGame(true);
    document.getElementById('loadingOverlay')?.classList.add('hidden');
  });
  let mode;""", 1)
        source = source.replace("    if(mode===next) return;",
                                "    if(clicked&&next==='make'){location.assign('/free-for-your-site/');return;}\n"
                                "    if(mode===next) return;", 1)
        source = source.replace("    mode=next;", "    mode=next;\n    window.logoTreeFlightRequested=next==='game'&&!window.logoTreeBoot?.focusLogo&&(clicked||flightRequestedAtEntry);", 1)
        source = source.replace("    updateGame();\n  }", "    updateGame();\n    if(window.logoTreeLoadReady&&window.logoTreeFlightRequested)showFlightReady();\n  }", 1)
        source = source.replace("  function clearSteering()", """  let treeJourney, settledEndpoint;
  for(const [label,endpoint] of [['↑ Up',1],['↓ Down',0]]){
    const button=element('button','wb-inline-action',label);
    button.type='button';
    button.onclick=()=>{
      const camera=scene.cameras?.main;
      if(!camera)return;
      let point=scene.getFlightPathPosition(endpoint), zoom=camera.zoom;
      if(endpoint===0&&scene.treeGroundArtWidth>0&&scene.treeGroundArtHeight>0){
        const width=scene.treeGroundArtWidth,height=scene.treeGroundArtHeight;
        const rect=host.getBoundingClientRect();
        const screenScale=camera.height/Math.max(1,rect.height);
        const visibleTop=Math.max(0,-rect.top)*screenScale;
        const visibleBottom=Math.min(rect.height,window.innerHeight-rect.top)*screenScale;
        const visibleHeight=visibleBottom-visibleTop;
        const viewHeight=visibleHeight>80?visibleHeight:camera.height;
        const screenCenter=visibleHeight>80?(visibleTop+visibleBottom)/2:camera.height/2;
        zoom=Math.min((camera.width-24)/width,(viewHeight-24)/height);
        point={
          x:scene.treeGroundArtWorldX+width/2,
          y:scene.treeGroundArtWorldY+height/2+(camera.height/2-screenCenter)/zoom
        };
        // Keep the camera bounds wide enough for the centered artwork and its margin.
        const halfWidth=camera.width/(2*zoom),halfHeight=camera.height/(2*zoom);
        const left=Math.min(0,point.x-halfWidth),top=Math.min(0,point.y-halfHeight);
        camera.setBounds(left,top,Math.max(scene.worldWidth,point.x+halfWidth)-left,
          Math.max(scene.worldHeight,point.y+halfHeight)-top);
      }
      if(!point)return;
      const center=camera.getWorldPoint(camera.width/2,camera.height/2);
      takeControl();
      cursor=undefined;
      clearSteering();
      treeJourney={started:performance.now(),x:center.x,y:center.y,
        initialZoom:camera.zoom,zoom,point,endpoint};
    };
    panel.insertBefore(button,controls);
  }
  function clearSteering()""", 1)
        source = source.replace("function stop(){enabled=false", "function stop(){treeJourney=settledEndpoint=undefined;enabled=false", 1)
        source = source.replace("auto.onclick=()=>{automatic=true", "auto.onclick=()=>{treeJourney=settledEndpoint=undefined;automatic=true", 1)
        source = source.replace("function takeControl(){if(enabled", "function takeControl(){settledEndpoint=undefined;if(enabled", 1)
        source = source.replace("      progress=Math.min(1,Math.max(0,(center.y-start.y)/(end.y-start.y)));",
                                "      if(cursor||horizontal||vertical)settledEndpoint=undefined;\n"
                                "      progress=settledEndpoint??Math.min(1,Math.max(0,(center.y-start.y)/(end.y-start.y)));", 1)
        source = source.replace("    if(!enabled||!scene.cameras?.main)return;", """    if(!scene.cameras?.main)return;
    if(treeJourney){
      const {started,x,y,initialZoom,zoom,point,endpoint}=treeJourney;
      const t=Math.min(1,(performance.now()-started)/1600);
      const blend=t*t*(3-2*t);
      scene.cameras.main.setZoom(initialZoom+(zoom-initialZoom)*blend);
      scene.cameras.main.centerOn(x+(point.x-x)*blend,y+(point.y-y)*blend);
      if(enabled){
        balloon.style.transform=`translate(${host.clientWidth/2}px,${host.clientHeight/2}px) translate(10px,-90%)`;
        meter.value=Math.round(endpoint*100);
      }
      if(t===1){
        progress=settledEndpoint=endpoint;
        then=0;
        treeJourney=undefined;
      }
      return;
    }
    if(!enabled)return;""", 1)
        source = source.replace("url.searchParams.set('mode',next);\n    if(next!=='game')url.searchParams.set('flight','0');\n    else if(clicked)url.searchParams.set('flight','1');",
                                f"if(clicked||!window.logoTreeBoot?.focusLogo)url.pathname=({ROUTES!r})[next];\n"
                                "    window.logoTreeOptions.mode=next;\n"
                                "    window.logoTreeOptions.flight=next==='game'&&(clicked||!window.logoTreeBoot?.focusLogo)?'1':'0';")
        source = source.replace("url.searchParams.get('flight')==='1'", "window.logoTreeOptions.flight==='1'")
        source = source.replace("...(window.LOGOTREE_LEAGUE_DATA?.agents||[])",
                                "...(window.LOGOTREE_LEAGUE_DATA?.agents||[]),...window.logoTreeBoot.league")
    if relative.suffix == ".html":
        base = "/release-assets/" + (relative.parent.as_posix().strip(".") + "/" if relative.parent != Path(".") else "")
        source = re.sub(r"<head\b[^>]*>", lambda match: match[0] + f'\n<base href="{base}">\n<!-- RELEASE_BOOT -->', source, count=1)
        source = source.replace('src="/phaser2/assets/index-workbook-v6-modes-v13.js"',
                                'src="/release-assets/assets/index-workbook-v6-modes-v13.js?v=51"')
        source = source.replace('href="./assets/workbook-shell-v3.css"',
                                'href="./assets/workbook-shell-v3.css?v=10"')
        source = source.replace('src="./assets/workbook-shell-v3.js"', 'src="./assets/workbook-shell-v3.js?v=11"')
        source = re.sub(r'href="\./assets/workbook-modes-v15\.css(?:\?v=\d+)?"',
                        'href="./assets/workbook-modes-v15.css?v=20"', source)
        source = source.replace('id="candidateLimit" type="range" min="100" max="1000" step="50"',
                                'id="candidateLimit" type="range" min="10" max="500" step="10"')
    if relative.as_posix() == "tree-flight-workbook-v6.html":
        source = source.replace('<details class="fine-tuning">',
            """<style>.studio-fine-link{display:none}body[data-workbook-mode="tree"] .fine-tuning{display:none}
body[data-workbook-mode="tree"] .studio-fine-link{display:block;margin:8px 0}</style>
          <a class="studio-fine-link" href="/free-for-your-site/">Fine tuning in Free for Your Site</a>
          <details class="fine-tuning">""", 1)
    if relative.as_posix() == OFFICE + "/traveler-profile-v6.css":
        source = source.replace("grid-template-columns: repeat(3, minmax(0, 1fr))",
                                "grid-template-columns: repeat(5, minmax(0, 1fr))", 1)
    if relative.as_posix() == OFFICE + "/index.html":
        source = source.replace('grid-template-columns:repeat(4,minmax(0,1fr))',
                                'grid-template-columns:repeat(5,minmax(0,1fr))', 1)
        source = source.replace('const embeddedProfile=document.documentElement.classList.contains("embedded-traveler");',
                                'const embeddedProfile=document.documentElement.classList.contains("embedded-traveler")||new URLSearchParams(location.search).get("profile")==="1";', 1)
        source = source.replace('openIdentity(panel==="logo"?"identityPanelLogo":"identityPanelName");',
                                'openIdentity(panel==="logo"?"identityPanelLogo":panel==="messages"?"identityPanelMessages":"identityPanelName");', 1)
        source = source.replace('const homes=document.createElement("div");homes.className="branch-homes league-homes";',
            """const homes=document.createElement("div");homes.className="branch-homes league-homes";
          if(/^[0-9a-f-]{36}$/.test(entry.id)){
            const link=document.createElement('a');link.textContent='Offices and raids';
            link.href='/game/office/?profile=1&profileTab=messages&view=offices&rival='+encodeURIComponent(entry.id);link.target='_top';
            homes.append(link);
          }""", 1)
        source = source.replace('href="./traveler-profile-v6.css"',
                                'href="./traveler-profile-v6.css?v=2"', 1)
        source = source.replace('</head>', '<link rel="stylesheet" href="/release-assets/profile-community.css?v=2">\n</head>', 1)
        source = source.replace('<details class="profile-access"><summary>Have an access code?</summary>',
                                '<details class="profile-access" id="profileCodeEntry"><summary>Have an access code?</summary>', 1)
        source = source.replace('Use a personal access code to unlock avatar uploads and manage an approved logo.',
                                'Enter the code you received by email to unlock logo submissions and top placements.', 1)
        source = source.replace('</nav>\n      <section id="identityPanelName"', '''  <button class="identity-tab" id="identityTabSupport" type="button" role="tab" aria-controls="identityPanelSupport" aria-selected="false" data-panel="identityPanelSupport">DONATE</button>
      <button class="identity-tab" id="identityTabMessages" type="button" role="tab" aria-controls="identityPanelMessages" aria-selected="false" data-panel="identityPanelMessages"><span>MESSAGES</span><span id="identityMessagesUnread" hidden></span></button>
      </nav>
      <section id="identityPanelSupport" class="identity-panel" role="tabpanel" aria-labelledby="identityTabSupport" hidden>
        <h3>Support Logo Tree and unlock your logo</h3>
        <p><a href="https://www.privat24.ua/send/k4hk0" target="_blank" rel="noopener noreferrer">Donate $9.89 via Privat24</a>, then email a screenshot of your receipt to
          <a href="mailto:basturmakievua@gmail.com?subject=Logo%20Tree%20donation">basturmakievua@gmail.com</a>. Include the email address you use for Logo Tree so we can send you a code for your account.</p>
        <p>Your code lets you submit and replace your logo and includes two moves to the top of the tree. You choose when to use them.</p>
        <button class="identity-small-button primary" type="button" onclick="const entry=document.getElementById('profileCodeEntry');entry.open=true;document.getElementById('identityCodeInput').focus()">I have a code</button>
      </section>
      <section id="identityPanelMessages" class="identity-panel" role="tabpanel" aria-labelledby="identityTabMessages" hidden>
        <h3>Traveler messages</h3>
        <p>Keep up with travelers and contact Logo Tree support here.</p>
        <nav class="profile-social-nav" aria-label="Messages and support">
          <button type="button" data-social-view="messages" aria-pressed="true">Messages</button>
          <button type="button" data-social-view="offices" aria-pressed="false">Offices</button>
          <button type="button" data-social-view="support" aria-pressed="false">Contact support</button>
        </nav>
        <p id="socialStatus" role="status" aria-live="polite"></p>
        <div id="socialInbox" class="profile-social-layout">
          <aside id="socialContactList"><h4>Travelers</h4><input id="socialFindTraveler" class="identity-input" type="search" maxlength="40" placeholder="Find a traveler"><div id="socialContacts" class="profile-social-contacts"></div></aside>
          <section><div class="profile-social-thread-head"><h4 id="socialThreadTitle">Choose a traveler</h4><button id="socialBlock" class="identity-small-button" type="button" hidden>Block</button></div>
            <p id="socialPresence" class="profile-social-presence"></p><ol id="socialThread" class="profile-social-thread" aria-label="Messages"></ol>
            <form id="socialSend" class="profile-social-send" hidden><label class="identity-label" for="socialMessage">Message</label><textarea id="socialMessage" maxlength="1500" required placeholder="Text only. No images or emoji."></textarea><button class="identity-small-button primary" type="submit">SEND MESSAGE</button></form>
          </section>
        </div>
        <section id="socialOffices" hidden><h4 id="socialOfficeTitle">Your offices</h4><div id="socialOfficeList"></div></section>
      </section>
      <section id="identityPanelName"''', 1)
        source = source.replace('Your brand logo as a separate PNG or SVG, or a direct link to it.',
                                'Your brand logo as a separate PNG, JPEG or WebP, or a direct link to it.', 1)
        source = source.replace('</ul></div>\n        <div id="profileFeedRequest"', '''</ul>
          <img src="/release-assets/profile-feed-example.png" width="920" height="166" style="width:100%;height:auto" alt="Sample CSV columns: product_id, title, image_url, product_url, price, currency, sku. The last four columns are optional.">
          <p><a href="/release-assets/profile-feed-sample.csv" download="logo-tree-feed-sample.csv">Download the sample CSV</a></p>
        </div>
        <div id="profileFeedRequest"''', 1)
        source = source.replace('mikhail.kyrychenko@gmail.com', 'basturmakievua@gmail.com')
        source = source.replace('<button id="identityBoostButton" class="identity-small-button primary" type="button">',
                                '<p id="profileBoostAvailability"></p><button id="identityBoostButton" class="identity-small-button primary" type="button" disabled>', 1)
        source = source.replace('<p id="identityBoostMessage" class="identity-message" role="status"></p>',
                                '<p id="identityBoostMessage" class="identity-message" role="status"></p>\n'
                                '        <a id="profileViewPromotedLogo" target="_top" hidden>View your logo on the tree</a>', 1)
        source = source.replace('Avatar changes unlock at 300 LP, or instantly with your personal access code.',
                                'Avatar changes unlock at 300 LP.', 1)
        source = re.sub(r'\n        const feedRequest=document\.getElementById\("profileFeedRequest"\);.*?\n        document\.getElementById\("identityNameInput"\)',
                        '\n        document.getElementById("identityNameInput")', source, count=1, flags=re.S)
        source = re.sub(r'\n        document\.getElementById\("identityBoostButton"\)\.disabled=.*?\n        document\.getElementById\("profileEntry"\)\.setAttribute\("title"',
                        '\n        document.getElementById("profileEntry").setAttribute("title"', source, count=1, flags=re.S)
        source = re.sub(r'\n      function applyIdentityCode\(event\).*?\n      function setAvatarTile',
                        '\n      function setAvatarTile', source, count=1, flags=re.S)
        source = re.sub(r'^.*const PROFILE_ACCESS_CODE = .*;\n', '', source, count=1, flags=re.M)
        source = source.replace('      document.getElementById("identityCodeForm").addEventListener("submit",applyIdentityCode);\n', '', 1)
        source = source.replace('      document.getElementById("identityBoostButton").addEventListener("click",placeIdentityLogo);\n', '', 1)
        source = source.replace('</body>', '<script src="/release-assets/profile-logo.js?v=1"></script>\n<script src="/release-assets/profile-community.js?v=2"></script>\n</body>', 1)
        source = source.replace('<form id="identityNameForm">', '''<div class="identity-account-links">
        <a class="identity-small-button" href="/account/" target="_top">ACCOUNT SETTINGS</a>
        <button class="identity-small-button" id="identityOpenMessages" type="button">MESSAGES</button>
        <button class="identity-small-button" id="identityOpenSupport" type="button">CONTACT SUPPORT</button>
        <button class="identity-small-button primary" id="identityLogout" type="button" hidden>LOG OUT</button>
        </div>
        <form id="identityNameForm">''')
        source = source.replace("      async function loadRegistrationEmail(){", """      const logoutButton=document.getElementById("identityLogout");
      logoutButton.onclick=async ()=>{
        logoutButton.disabled=true;
        try {
          const response=await fetch("/auth/logout",{method:"POST"});
          if(!response.ok)throw new Error();
          window.top.location.href="/account/";
        } catch {
          logoutButton.disabled=false;
          showToast("Could not log out. Please try again.");
        }
      };
      async function loadRegistrationEmail(){""")
        source = source.replace("if(account.signedIn&&typeof account.email", "logoutButton.hidden=!account.signedIn;\n          if(account.signedIn&&typeof account.email")
        source = source.replace("      loadRegistrationEmail();\n", "")
        source = source.replace("function openIdentity(panelId){",
                                "function openIdentity(panelId){\n        void loadRegistrationEmail();")
        source = source.replace("const gameSessionId=getGameSessionId();", 'const gameSessionId="";')
        source = source.replace("...LEAGUE_DATA.agents.map(agent=>({...agent,isPlayer:false})),player",
                                "...LEAGUE_DATA.agents.map(agent=>({...agent,isPlayer:false})),...window.logoTreeBoot.league,player")
    if relative.name == "index-workbook-v6-modes-v13.js":
        source = source.replace("Preparing 130 test logos…", "Preparing 130 logos…")
        source = re.sub(r'(workbook-modes-v13\.js)(?:\?v=\d+)?(?=["`])', r'\1?v=43', source)
        source = source.replace("function ft(){Ue", "function ft(){if(window.logoTreeFlightRequested&&!window.logoTreeFlightStarted)return;Ue", 1)
        source = source.replace("function Kn(e,t,n=!1){let r", "function Kn(e,t,n=!1){if(window.logoTreeFlightRequested&&!window.logoTreeFlightStarted&&window.logoTreeLoadReady)return;let r", 1)
        source = source.replace("./balloon-flight-workbook-v6-edge-menu.js`", "./balloon-flight-workbook-v6-edge-menu.js?v=44`")
        tree_batch = "for(let e of $.logos)e.tree=vr(e);"
        if tree_batch not in source:
            raise ValueError("Workbook logo tree startup loop changed.")
        source = source.replace(tree_batch,
            "for(let i=0;i<$.logos.length;i++){$.logos[i].tree=vr($.logos[i]);if((i+1)%12===0)await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))}", 1)
        loader_hide = "function qn(){let e=Q(`loadingOverlay`);e.classList.add(`hidden`),e.classList.remove(`inline`)}"
        if loader_hide not in source:
            raise ValueError("Workbook loading overlay handler changed.")
        source = source.replace(loader_hide, """function qn(){
  let e=Q(`loadingOverlay`);
  window.logoTreeLoadReady=true;
  if(window.logoTreeFlightRequested&&!window.logoTreeFlightStarted){
    e.classList.remove(`hidden`,`inline`);e.classList.add(`ready`);
    e.querySelector(`.spinner`)?.setAttribute(`hidden`,``);
    e.querySelector(`strong`).textContent=`Your flight is ready`;
    Q(`loadingText`).textContent=`Take a moment to explore the tree, then start when you are ready.`;
    window.dispatchEvent(new Event(`logo-tree-flight-ready`));
    return;
  }
  e.classList.add(`hidden`);e.classList.remove(`inline`,`ready`);
}""", 1)
        start_flight_api = "setGame(enabled){\n   Ue=enabled;\n   if(enabled)ft();"
        if start_flight_api not in source:
            raise ValueError("Workbook flight startup API changed.")
        source = source.replace(start_flight_api,
            "setGame(enabled){\n   Ue=enabled;\n   if(enabled&&!(window.logoTreeFlightRequested&&!window.logoTreeFlightStarted))ft();", 1)
    return source


def build(output):
    for item in SOURCE.rglob("*"):
        if not item.is_file() or item.name in {"SHA256SUMS", "README.md", ".gitattributes"}:
            continue
        relative = item.relative_to(SOURCE)
        target = output / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        if item.suffix in {".html", ".js"}:
            target.write_text(rewrite(item.read_text(encoding="utf-8"), relative), encoding="utf-8")
        elif relative.as_posix() == OFFICE + "/traveler-profile-v6.css":
            target.write_bytes(rewrite(item.read_bytes().decode("utf-8"), relative).encode("utf-8"))
        elif relative.as_posix() == "assets/workbook-modes-v15.css":
            css = item.read_text(encoding="utf-8")
            mobile_css = Path(__file__).with_name("release_mobile.css").read_text(encoding="utf-8")
            target.write_text(css + """
.wb-mini-league li { grid-template-columns:25px 32px minmax(0,1fr) auto; }
.wb-mini-avatar { position:relative; width:32px; background-image:none; background-color:#f4ebd6; }
.wb-mini-avatar:not(:has(img))::before {
  content:"";
  position:absolute;
  inset:0;
  background-image:url('../flight-league-preview-20261213-homes/office-map-test/units/storyboards/traveler-office-avatars-30.png');
  background-size:600% 500%;
  background-position:inherit;
  background-repeat:no-repeat;
  transform:translateY(11%) scale(1.55);
  transform-origin:45% 33%;
}
""" + """
.game-host>.tree-ground-art {
  position:absolute;top:0;left:0;z-index:0;display:block;max-width:none;max-height:none;
  transform-origin:0 0;pointer-events:none;user-select:none;-webkit-user-select:none;
  will-change:transform;object-fit:cover;object-position:center bottom;
  -webkit-mask-image:linear-gradient(to bottom,transparent 0%,#000 4%);
  mask-image:linear-gradient(to bottom,transparent 0%,#000 4%);
}
.game-host .loading-overlay { overflow:hidden; background:transparent; -webkit-backdrop-filter:none; backdrop-filter:none; }
.game-host #loadingOverlay:not(.hidden):not(.inline), body:not(.wb-flight-launched) .game-host #loadingOverlay:not(.hidden) { opacity:1; pointer-events:auto; background:#fff; z-index:50; }
.game-host .loading-balloon { position:absolute; z-index:1; left:55%; top:50%; width:clamp(40px,9vh,78px); transform:translate(-50%,-90%); filter:drop-shadow(0 5px 6px #183a3744); pointer-events:none; }
.game-host .wb-flight-launch { padding:10px 18px; border:1px solid #cca444; border-radius:999px; background:#ffe28a; color:#173d2b; font-weight:800; cursor:pointer; }
.game-host #loadingOverlay.ready .loading-message { white-space:normal; width:max-content; border-radius:18px; }
.game-host #loadingOverlay [hidden] { display:none!important; }
body.wb-flight-launched .game-host .loading-art, body.wb-flight-launched .game-host .loading-balloon { display:none; }
.game-host .loading-art { position:absolute; inset:0; display:block; width:100%; height:100%; }
.game-host .loading-art img { display:block; width:100%; height:100%; object-fit:contain; object-position:center; }
.game-host .loading-message { position:absolute; z-index:1; left:50%; bottom:clamp(14px,4%,38px); transform:translateX(-50%); display:flex; align-items:center; gap:10px; max-width:calc(100% - 24px); padding:8px 13px; color:#31583c; border:1px solid #d7e5d5; border-radius:999px; background:#fffffff0; box-shadow:0 4px 16px #20352b18; white-space:nowrap; }
.game-host { background:#fff; }
""" + mobile_css, encoding="utf-8")
        else:
            shutil.copyfile(item, target)
    shutil.copyfile(Path(__file__).with_name("release_logo_zoom.css"), output / "logo-zoom.css")
    shutil.copyfile(Path(__file__).with_name("release_progress.js"), output / "progress.js")
    shutil.copyfile(Path(__file__).with_name("release_profile_logo.js"), output / "profile-logo.js")
    for name in ("profile-feed-sample.csv", "profile-feed-example.png"):
        shutil.copyfile(Path(__file__).with_name(name), output / name)
    for asset in Path(__file__).with_name("site_studio").iterdir():
        shutil.copyfile(asset, output / asset.name)
    bundle = (SOURCE / "assets/index-workbook-v6-modes-v13.js").read_text(encoding="utf-8")
    start = bundle.index(",Te=`IBM.") + 1
    end = bundle.index("var Fe=", start)
    original = bundle[start:end].split("async function Pe()", 1)[0]
    names = re.search(r"Te=`([^`]+)`.split\(`\.`\),Ee=`([^`]+)`.split\(`,`\)", original)
    if not names:
        raise ValueError("Workbook demo logo inventory changed.")
    demos = [
        {"id": f"demo-stress-{kind}-{index}", "name": name,
         "enabled": True}
        for kind, labels in (("sheet", names[1].split(".")), ("generated", names[2].split(",")))
        for index, name in enumerate(labels)
    ]
    (output / "demo-feeds.json").write_text(json.dumps(demos), encoding="utf-8")
    (output / "demo-art.js").write_text(
        "const " + original + """
export async function originalDemoLogo(id) {
  const match=/^demo-stress-(sheet|generated)-(\\d+)$/.exec(id);
  if(!match)return null;
  const index=Number(match[2]);
  if(match[1]==='generated' && Ee[index])return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(je(Ee[index],index));
  const images=await (originalDemoLogo.sheet ??= Ne());
  return images[index]?.canvas.toDataURL('image/png') ?? null;
}
""", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    build(parser.parse_args().output)
