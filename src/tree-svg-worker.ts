type Point = { x: number; y: number };
type CurvePoint = Point & { t: number };
type LogoBranch = { index: number; side: number; attach: Point; edge: Point; name?:string; logoX?:number; logoY?:number; logoWidth?:number; logoHeight?:number; labelX?:number; labelY?:number };
type BuildRequest = {
  token: number;
  layout: string;
  width: number;
  height: number;
  treeWidth: number;
  tierCount: number;
  mode?: 'organic'|'lines';
  logos: LogoBranch[];
};
type BuildResponse = { token: number; layout: string; width: number; height: number; svg: string; buildMs: number };

const PITCH = 520;
const number = (value: number) => Number.isFinite(value) ? String(Math.round(value * 100) / 100) : '0';
const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
const xml = (value:string) => value.replace(/[&<>"']/g,character=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;' }[character]||character));

function buildLineTree(request:BuildRequest):BuildResponse{
  const started=performance.now(),paths:string[]=[];
  const {width,height,treeWidth,tierCount}=request,centerX=width/2;
  const path=(d:string,stroke:string,strokeWidth:number,dash='')=>paths.push(`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${number(strokeWidth)}" stroke-linecap="round" stroke-linejoin="round"${dash?` stroke-dasharray="${dash}"`:''}/>`);
  const curve=(p0:Point,p1:Point,p2:Point,p3:Point,weight:number,color='#70432f',highlight=true)=>{
    const d=`M${number(p0.x)} ${number(p0.y)}C${number(p1.x)} ${number(p1.y)} ${number(p2.x)} ${number(p2.y)} ${number(p3.x)} ${number(p3.y)}`;
    path(d,color,weight);
    if(highlight&&weight>3)path(d,'#b57d52',Math.max(1,weight*.36));
    if(highlight&&weight>7)path(d,'#e0b37a',1.15);
  };
  const rootY=700+(tierCount-1)*PITCH;
  const knots:Point[]=Array.from({length:tierCount+1},(_,depth)=>{
    const bend=.19*Math.sin(depth*1.5)+.045*Math.sin(depth*2.3)+.025*Math.sin(depth*.5);
    return{x:centerX+treeWidth*Math.max(-.29,Math.min(.29,bend+(depth===0?.018:0))),y:rootY-depth*PITCH};
  });
  const segments=knots.slice(0,-1).map((start,index)=>{
    const end=knots[index+1],before=knots[Math.max(0,index-1)],after=knots[Math.min(knots.length-1,index+2)];
    return{start,c1:{x:start.x+(end.x-before.x)*.17,y:start.y+(end.y-before.y)*.17},c2:{x:end.x-(after.x-start.x)*.17,y:end.y-(after.y-start.y)*.17},end};
  });
  const trunk=segments.map((segment,index)=>`${index?'':'M'+number(segment.start.x)+' '+number(segment.start.y)}C${number(segment.c1.x)} ${number(segment.c1.y)} ${number(segment.c2.x)} ${number(segment.c2.y)} ${number(segment.end.x)} ${number(segment.end.y)}`).join('');
  path(trunk,'#70432f',42);path(trunk,'#a56840',27);path(trunk,'#e2b37a',2);
  const trunkAt=(depth:number):Point=>{
    const scaled=Math.max(0,Math.min(depth/PITCH,Math.max(0,segments.length-.000001))),index=Math.floor(scaled),t=scaled-index,s=segments[index];
    return cubic(s.start,s.c1,s.c2,s.end,t);
  };
  const rootCurves:[number,number,number,number,number,number,number,number][]=[
    [-.045,.035,-.13,.055,-.29,.04,-4,24],[-.055,.04,-.105,.07,-.17,.05,0,13],[.055,.04,.125,.075,.29,.05,-2,21],[.07,.025,.11,.065,.18,.07,2,9],[-.065,.02,-.15,.035,-.21,.06,4,7]
  ];
  for(const [c1x,c1y,c2x,c2y,endX,endY,sy,weight] of rootCurves){
    curve({x:centerX,y:rootY+sy},{x:centerX+treeWidth*c1x,y:rootY+treeWidth*c1y},{x:centerX+treeWidth*c2x,y:rootY+treeWidth*c2y},{x:centerX+treeWidth*endX,y:rootY+treeWidth*endY},weight);
  }
  for(let tier=0;tier<tierCount;tier++){
    const p=trunkAt(tier*PITCH+PITCH*.5),wave=Math.sin(tier*1.71+.4),side=(tier%5===1||tier%7===4)?-1:Math.sign(Math.sin((tier+1)*2.399963229728653))||1;
    const reach=.16+.085*(.5+.5*Math.sin(tier*1.13)),lift=96+54*(.5+.5*Math.sin(tier*1.87));
    const end={x:p.x+side*treeWidth*reach,y:p.y-lift},c1={x:p.x+side*treeWidth*reach*.31,y:p.y-lift*.08},c2={x:end.x-side*treeWidth*.055,y:end.y+lift*.12};
    curve(p,c1,c2,end,8.5);
    if(tier%3===1){
      const node=cubic(p,c1,c2,end,.67),splitSide=wave>.2?-side:side,splitEnd={x:node.x+splitSide*treeWidth*(.038+.02*Math.abs(wave)),y:node.y-(68+28*Math.abs(wave))};
      curve(node,{x:node.x+splitSide*treeWidth*.014,y:node.y-12},{x:splitEnd.x-splitSide*treeWidth*.01,y:splitEnd.y+12},splitEnd,3.2,'#87563d');
    }
    if(tier%4===0){
      const opposite=-side,twig={x:p.x+opposite*treeWidth*(.075+.025*Math.sin(tier*1.4)),y:p.y-42-18*Math.cos(tier*1.2)};
      curve(p,{x:p.x+opposite*treeWidth*.025,y:p.y-7},{x:twig.x-opposite*treeWidth*.02,y:twig.y+16},twig,3.5,'#87563d');
    }
  }
  for(const logo of request.logos){
    const {index,side,attach,edge}=logo,span=Math.abs(edge.x-attach.x),p1={x:attach.x+side*span*.30,y:attach.y-20},p2={x:edge.x-side*span*.28,y:edge.y-22};
    curve(attach,p1,p2,edge,8);
    const forkStart=cubic(attach,p1,p2,edge,.55),forkLift=74+22*(.5+.5*Math.sin(index*1.93)),forkTip={x:forkStart.x+side*treeWidth*.075,y:forkStart.y-forkLift};
    curve(forkStart,{x:forkStart.x+side*treeWidth*.035,y:forkStart.y-30},{x:forkTip.x-side*treeWidth*.018,y:forkTip.y+19},forkTip,4.4,'#87563d');
    const forkNode=cubic(forkStart,{x:forkStart.x+side*treeWidth*.035,y:forkStart.y-30},{x:forkTip.x-side*treeWidth*.018,y:forkTip.y+19},forkTip,.64);
    const splitTip={x:forkNode.x+side*treeWidth*.045,y:forkNode.y-(44+18*(.5+.5*Math.sin(index*1.23)))};
    if(index%2===0)curve(forkNode,{x:forkNode.x+side*treeWidth*.025,y:forkNode.y-17},{x:splitTip.x-side*treeWidth*.012,y:splitTip.y+12},splitTip,2.8,'#87563d');
    const lowerStart=cubic(attach,p1,p2,edge,.24),lowerTip={x:lowerStart.x-side*treeWidth*.05,y:lowerStart.y-(42+12*(.5+.5*Math.sin(index*2.31)))};
    curve(lowerStart,{x:lowerStart.x-side*treeWidth*.022,y:lowerStart.y-10},{x:lowerTip.x+side*treeWidth*.016,y:lowerTip.y+12},lowerTip,3.2,'#87563d');
    const logoX=logo.logoX??edge.x,logoY=logo.logoY??edge.y,logoHeight=logo.logoHeight??100,labelX=logo.labelX??logoX,labelY=logo.labelY??logoY-logoHeight/2-30;
    const startY=logoY-logoHeight/2-7,endY=labelY+8,bend=Math.max(14,Math.min(34,Math.abs(endY-startY)*.45));
    const connector=`M${number(logoX)} ${number(startY)}C${number(logoX+side*bend)} ${number(startY-8)} ${number(labelX-side*bend)} ${number(endY+8)} ${number(labelX)} ${number(endY)}`;
    path(connector,'#82917c',2.2,'3 7');
    paths.push(`<text x="${number(labelX)}" y="${number(labelY)}" text-anchor="middle" fill="#294c3e" stroke="#fff" stroke-width="5" stroke-linejoin="round" paint-order="stroke" font-family="Arial,sans-serif" font-size="24" font-weight="700">${xml(logo.name||'')}</text>`);
  }
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${number(width)}" height="${number(height)}" viewBox="0 0 ${number(width)} ${number(height)}">${paths.join('')}</svg>`;
  return{token:request.token,layout:request.layout,width,height,svg,buildMs:performance.now()-started};
}

function cubic(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  return {
    x: u*u*u*p0.x + 3*u*u*t*p1.x + 3*u*t*t*p2.x + t*t*t*p3.x,
    y: u*u*u*p0.y + 3*u*u*t*p1.y + 3*u*t*t*p2.y + t*t*t*p3.y
  };
}

function sample(p0: Point, p1: Point, p2: Point, p3: Point, steps = 48): CurvePoint[] {
  return Array.from({ length: steps + 1 }, (_, index) => ({ ...cubic(p0, p1, p2, p3, index / steps), t: index / steps }));
}

function buildTree(request: BuildRequest): BuildResponse {
  if(request.mode==='lines')return buildLineTree(request);
  const started = performance.now();
  const paths: string[] = [];
  const { width, height, treeWidth, tierCount } = request;
  const centerX = width / 2;
  const rootY = 700 + (tierCount - 1) * PITCH;
  const formatPolygon = (points: Point[]) => {
    if (points.length < 3) return '';
    return `M${number(points[0].x)} ${number(points[0].y)}${points.slice(1).map(point => `L${number(point.x)} ${number(point.y)}`).join('')}Z`;
  };
  const ribbon = (points: CurvePoint[], halfWidth: (t: number) => number, color: number, offset = 0) => {
    if (points.length < 2) return;
    const left: Point[] = [], right: Point[] = [];
    for (let index = 0; index < points.length; index++) {
      const before = points[Math.max(0, index - 1)], after = points[Math.min(points.length - 1, index + 1)];
      const dx = after.x - before.x, dy = after.y - before.y, length = Math.max(.001, Math.hypot(dx, dy));
      const nx = -dy / length, ny = dx / length, point = points[index], half = Math.max(.35, halfWidth(point.t));
      left.push({ x: point.x + nx * (offset + half), y: point.y + ny * (offset + half) });
      right.push({ x: point.x + nx * (offset - half), y: point.y + ny * (offset - half) });
    }
    const d = formatPolygon([...left, ...right.reverse()]);
    if (d) paths.push(`<path d="${d}" fill="${hex(color)}"/>`);
  };
  const organic = (p0: Point, p1: Point, p2: Point, p3: Point, base: number, tip: number) => {
    const points = sample(p0, p1, p2, p3);
    const widthAt = (t: number) => tip + (base - tip) * Math.pow(1 - t, 1.2);
    ribbon(points, widthAt, 0x70432f);
    ribbon(points, t => Math.max(.3, widthAt(t) * .64), 0xa26742);
    ribbon(points, t => Math.max(.2, widthAt(t) * .13), 0xd39a60, -base * .16);
  };
  const leaf = (x: number, y: number, angle: number, size: number) => {
    const origin = { x: 0, y: 0 }, tip = { x: -22, y: -4 };
    const upper = sample(origin, { x: -5, y: -10 }, { x: -17, y: -14 }, tip, 8);
    const lower = sample(tip, { x: -18, y: 4 }, { x: -7, y: 7 }, origin, 8);
    const points = [...upper, ...lower].map(point => ({
      x: x + (point.x * Math.cos(angle) - point.y * Math.sin(angle)) * size,
      y: y + (point.x * Math.sin(angle) + point.y * Math.cos(angle)) * size
    }));
    const d = formatPolygon(points);
    paths.push(`<path d="${d}" fill="#82935f" fill-opacity=".9" stroke="#64784c" stroke-opacity=".82" stroke-width="1"/>`);
    paths.push(`<path d="M${number(x)} ${number(y)}L${number(x + (-18*Math.cos(angle)+4*Math.sin(angle))*size)} ${number(y + (-18*Math.sin(angle)-4*Math.cos(angle))*size)}" fill="none" stroke="#64784c" stroke-opacity=".82" stroke-width="1"/>`);
  };

  const trunkRoot: Point = { x: centerX + treeWidth * .018, y: rootY };
  const knots: Point[] = Array.from({ length: tierCount + 1 }, (_, depth) => {
    const bend = .19 * Math.sin(depth * 1.5) + .045 * Math.sin(depth * 2.3) + .025 * Math.sin(depth * .5);
    return { x: centerX + treeWidth * Math.max(-.29, Math.min(.29, bend + (depth === 0 ? .018 : 0))), y: trunkRoot.y - depth * PITCH };
  });
  const segments = knots.slice(0, -1).map((start, index) => {
    const end = knots[index + 1], before = knots[Math.max(0, index - 1)], after = knots[Math.min(knots.length - 1, index + 2)];
    return {
      start,
      c1: { x: start.x + (end.x - before.x) * .17, y: start.y + (end.y - before.y) * .17 },
      c2: { x: end.x - (after.x - start.x) * .17, y: end.y - (after.y - start.y) * .17 },
      end
    };
  });
  const trunkAtDepth = (depth: number): Point => {
    const scaled = Math.max(0, Math.min(depth / PITCH, Math.max(0, segments.length - .000001)));
    const index = Math.floor(scaled), local = scaled - index, segment = segments[index];
    return cubic(segment.start, segment.c1, segment.c2, segment.end, local);
  };

  const roots: Array<[number,number,number,number,number,number,number,number,number,number]> = [
    [0,-4,-.045,.035,-.13,.055,-.29,.04,24,1.1], [0,0,-.055,.04,-.105,.07,-.17,.05,13,.7],
    [0,-2,.055,.04,.125,.075,.29,.05,21,1], [0,2,.07,.025,.11,.065,.18,.07,9,.55], [0,4,-.065,.02,-.15,.035,-.21,.06,7,.45]
  ];
  for (const [sx,sy,c1x,c1y,c2x,c2y,ex,ey,base,tip] of roots) {
    organic({x:centerX+sx,y:rootY+sy},{x:centerX+treeWidth*c1x,y:rootY+treeWidth*c1y},
      {x:centerX+treeWidth*c2x,y:rootY+treeWidth*c2y},{x:centerX+treeWidth*ex,y:rootY+treeWidth*ey},base,tip);
  }

  for (let tier = 0; tier < tierCount; tier++) {
    const depth = tier * PITCH + PITCH * .5, point = trunkAtDepth(depth);
    const wave = Math.sin(tier * 1.71 + .4), side = (tier % 5 === 1 || tier % 7 === 4) ? -1 : Math.sign(Math.sin((tier + 1) * 2.399963229728653)) || 1;
    const reach = .16 + .085 * (.5 + .5 * Math.sin(tier * 1.13)), lift = 96 + 54 * (.5 + .5 * Math.sin(tier * 1.87));
    const end = { x: point.x + side * treeWidth * reach, y: point.y - lift };
    const c1 = { x: point.x + side * treeWidth * reach * .31, y: point.y - lift * .08 };
    const c2 = { x: end.x - side * treeWidth * .055, y: end.y + lift * .12 };
    organic(point,c1,c2,end,11+Math.max(0,Math.sin(tier*.83))*2,.65);
    if (tier % 3 === 1) {
      const node = cubic(point,c1,c2,end,.67), splitSide = wave > .2 ? -side : side;
      const splitEnd = { x: node.x + splitSide * treeWidth * (.038 + .02 * Math.abs(wave)), y: node.y - (68 + 28 * Math.abs(wave)) };
      organic(node,{x:node.x+splitSide*treeWidth*.014,y:node.y-12},{x:splitEnd.x-splitSide*treeWidth*.01,y:splitEnd.y+12},splitEnd,4.2,.3);
      if (tier % 6 === 1) leaf(splitEnd.x,splitEnd.y,splitSide<0?-.55:Math.PI-.55,.58);
    }
    if (tier % 4 === 0) {
      const opposite = -side, twig = { x: point.x + opposite * treeWidth * (.075 + .025 * Math.sin(tier * 1.4)), y: point.y - 42 - 18 * Math.cos(tier * 1.2) };
      organic(point,{x:point.x+opposite*treeWidth*.025,y:point.y-7},{x:twig.x-opposite*treeWidth*.02,y:twig.y+16},twig,5.4,.4);
    }
  }

  request.logos.forEach(({ index, side, attach, edge }) => {
    const span = Math.abs(edge.x - attach.x), p1 = { x: attach.x + side * span * .30, y: attach.y - 20 };
    const p2 = { x: edge.x - side * span * .28, y: edge.y - 22 };
    organic(attach,p1,p2,edge,14,1);
    const forkStart = cubic(attach,p1,p2,edge,.55), forkLift = 74 + 22 * (.5 + .5 * Math.sin(index * 1.93));
    const forkTip = { x: forkStart.x + side * treeWidth * .075, y: forkStart.y - forkLift };
    const forkP1 = { x: forkStart.x + side * treeWidth * .035, y: forkStart.y - 30 };
    const forkP2 = { x: forkTip.x - side * treeWidth * .018, y: forkTip.y + 19 };
    organic(forkStart,forkP1,forkP2,forkTip,7.8,.55);
    const forkNode = cubic(forkStart,forkP1,forkP2,forkTip,.64);
    const splitTip = { x: forkNode.x + side * treeWidth * .045, y: forkNode.y - (44 + 18 * (.5 + .5 * Math.sin(index * 1.23))) };
    if (index % 2 === 0) organic(forkNode,{x:forkNode.x+side*treeWidth*.025,y:forkNode.y-17},
      {x:splitTip.x-side*treeWidth*.012,y:splitTip.y+12},splitTip,4.4,.3);
    const lowerStart = cubic(attach,p1,p2,edge,.24), lowerTip = { x: lowerStart.x - side * treeWidth * .05, y: lowerStart.y - (42 + 12 * (.5 + .5 * Math.sin(index * 2.31))) };
    organic(lowerStart,{x:lowerStart.x-side*treeWidth*.022,y:lowerStart.y-10},
      {x:lowerTip.x+side*treeWidth*.016,y:lowerTip.y+12},lowerTip,4.8,.35);
    if (index % 3 === 0) leaf(forkTip.x,forkTip.y,side<0?-.45:Math.PI-.45,.95);
    if (index % 4 === 2) leaf(lowerTip.x,lowerTip.y,side<0?-.38:Math.PI-.38,.72);
  });

  const trunkPoints: CurvePoint[] = [];
  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index];
    for (let step = 0; step <= 24; step++) {
      if (index > 0 && step === 0) continue;
      const local = step / 24;
      trunkPoints.push({ ...cubic(segment.start,segment.c1,segment.c2,segment.end,local), t: (index + local) / tierCount });
    }
  }
  const trunkWidth = (t: number) => 9 + 34 * Math.pow(1-t,.82) + 7 * Math.exp(-Math.pow(t/.085,2));
  ribbon(trunkPoints,t=>trunkWidth(t),0x70432f);
  ribbon(trunkPoints,t=>trunkWidth(t)*.72,0xa56840);
  ribbon(trunkPoints,t=>Math.max(.8,(9+34*Math.pow(1-t,.82))*.12),0xd79a5b,-12);
  ribbon(trunkPoints,t=>Math.max(.5,(9+34*Math.pow(1-t,.82))*.035),0xd79a5b,-18);
  ribbon(trunkPoints,t=>Math.max(.5,(9+34*Math.pow(1-t,.82))*.027),0xe3b277,17);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${number(width)}" height="${number(height)}" viewBox="0 0 ${number(width)} ${number(height)}">${paths.join('')}</svg>`;
  return { token: request.token, layout: request.layout, width, height, svg, buildMs: performance.now() - started };
}

const workerContext = self as unknown as { onmessage: ((event: MessageEvent<BuildRequest>) => void) | null; postMessage: (message: BuildResponse) => void };
workerContext.onmessage = event => workerContext.postMessage(buildTree(event.data));
