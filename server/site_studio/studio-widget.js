const root = 'https://logotree.basturma.kiev.ua';
const bounded = (value,min,max,fallback) => Number.isFinite(value) ? Math.max(min,Math.min(max,value)) : fallback;
function tileAngle(model,index) {
  if(model.rotation!=='random')return 0;
  const strength=bounded(model.angle,0,15,8);
  return Math.sin((index+1)*127.1+311.7)*strength;
}
const node = (tag, className, text) => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
};

export function publicUrl(value) {
  if (typeof value !== 'string' || !value) return '';
  try {
    const url = new URL(value, root);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

function photo(product) {
  const image = node('img');
  image.alt = '';
  image.src = publicUrl(product.imageUrl) || publicUrl(product.sourceImageUrl);
  image.referrerPolicy = 'no-referrer';
  image.decoding = 'async';
  image.onerror = () => {
    image.onerror = null;
    const fallback = publicUrl(product.sourceImageUrl);
    if (fallback && fallback !== image.src) image.src = fallback;
  };
  return image;
}

function productHints(surface, openProduct) {
  const pop = node('aside', 'product-popover');
  pop.hidden = true;
  pop.setAttribute('aria-label', 'Product details');
  surface.append(pop);
  let timer, active, pinned;
  const hide = () => { pop.hidden = true; active = undefined; pinned = false; };
  const later = () => { if (!pinned) timer = setTimeout(hide, 220); };
  const show = (anchor, product) => {
    clearTimeout(timer);
    if (active === anchor && !pop.hidden) return;
    active = anchor;
    const figure = photo(product);
    const title = node('strong', '', product.title);
    const sku = product.sku && node('small', '', 'SKU: ' + product.sku);
    const price = product.price !== '' && product.price != null && node('strong', '', [product.price, product.currency].filter(Boolean).join(' '));
    pop.replaceChildren(figure, title, ...[sku, price].filter(Boolean));
    const url = publicUrl(product.url);
    if (url) {
      const link = node('a', '', 'Open product ↗');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer sponsored';
      pop.append(link);
    }
    pop.hidden = false;
    const box = anchor.getBoundingClientRect();
    const width = pop.offsetWidth;
    const height = pop.offsetHeight;
    pop.style.left = Math.max(7, Math.min(innerWidth - width - 7, box.left)) + 'px';
    pop.style.top = Math.max(7, Math.min(innerHeight - height - 7, box.bottom + 5 + height <= innerHeight ? box.bottom + 5 : box.top - height - 5)) + 'px';
  };
  const selected = new WeakMap();
  function attach(el, product) {
    selected.set(el, product);
    el.dataset.product = '';
    el.setAttribute('aria-label', product.title);
  }
  function productAt(event) {
    const el = event.target.closest('[data-product]');
    return el && selected.has(el) ? el : undefined;
  }
  surface.addEventListener('pointerover', event => {
    const el = productAt(event);
    const mode = surface.dataset.hints;
    if (el && !pinned && mode !== 'click' && (mode !== 'zoom' || Number(surface.dataset.zoom) >= 160)) {
      show(el, selected.get(el));
    }
  });
  surface.addEventListener('pointerout', event => {
    if (productAt(event)) later();
  });
  surface.addEventListener('focusin', event => {
    const el = productAt(event);
    if (el) show(el, selected.get(el));
  });
  surface.addEventListener('focusout', later);
  surface.addEventListener('click', event => {
    if (pop.contains(event.target)) return;
    const el = productAt(event);
    if (el && openProduct) {hide();openProduct(selected.get(el));return;}
    if (!el || (active === el && pinned)) { hide(); return; }
    show(el, selected.get(el));
    pinned = true;
  });
  surface.addEventListener('keydown', event => {
    if (event.key === 'Escape') hide();
  });
  pop.addEventListener('pointerenter', () => clearTimeout(timer));
  pop.addEventListener('pointerleave', later);
  return attach;
}

function mosaic(model, content, attach) {
  const grid = node('div', 'mosaic');
  grid.style.setProperty('--cols', model.cols);
  grid.style.setProperty('--gap', model.gap + 'px');
  grid.style.setProperty('--strength', model.tint / 100);
  model.cells.forEach(cell => {
    if (!cell) { grid.append(node('span', 'empty-tile')); return; }
    const [index, color] = cell;
    const product = model.products[index];
    if (!product) { grid.append(node('span', 'empty-tile')); return; }
    const tile = node('span', 'photo-tile');
    tile.style.setProperty('--tint', '#' + color);
    const image = photo(product);
    if (model.sharpness === 'crisp') image.style.imageRendering = 'pixelated';
    if (model.rotation === 'random') {
      tile.style.overflow = 'hidden';
      const angle=tileAngle(model,grid.children.length);
      image.style.transform = 'rotate(' + angle + 'deg) scale(' + (1+Math.abs(Math.sin(angle*Math.PI/180))) + ')';
    }
    tile.append(image);
    attach(tile, product);
    grid.append(tile);
  });
  // Keep the keyboard path short while still making each product discoverable.
  const shown = new Set();
  for (const [i, tile] of [...grid.children].entries()) {
    const index = model.cells[i]?.[0];
    if (index !== undefined && !shown.has(index)) {
      tile.tabIndex = 0;
      tile.setAttribute('role', 'button');
      tile.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); tile.click(); }
      });
      shown.add(index);
    }
  }
  content.append(grid);
}

function productStrip(model, content, attach) {
  const list = node('div', 'product-list');
  list.setAttribute('aria-label', 'Product carousel');
  for (const [index, product] of model.products.entries()) {
    const tile = node('button', 'product-tile');
    tile.type = 'button';
    if (model.swatches?.[index]) {
      const swatch = node('span', 'swatch');
      swatch.style.backgroundColor = '#' + model.swatches[index];
      tile.append(swatch);
    }
    const image = photo(product);
    image.loading = 'lazy';
    tile.append(image, node('span', '', product.title));
    if (product.price !== '' && product.price != null) {
      tile.append(node('strong', '', [product.price,product.currency].filter(Boolean).join(' ')));
    }
    attach(tile, product);
    list.append(tile);
  }
  if (model.summary) content.append(node('p', 'hint', model.summary));
  content.append(list);
  const controls = node('div', 'widget-buttons');
  for (const [text, direction] of [['‹ Previous', -1], ['Next ›', 1]]) {
    const button = node('button', '', text);
    button.type = 'button';
    button.onclick = () => list.scrollBy({left:direction * list.clientWidth * .75, behavior:'smooth'});
    controls.append(button);
  }
  content.append(controls);
}

function sphere(model, content, attach) {
  const globe = node('div', 'sphere');
  globe.tabIndex = 0;
  globe.setAttribute('aria-label', 'Drag or use the arrow keys to rotate the product sphere');
  const images = model.products.map(product => {
    const image = photo(product);
    image.draggable = false;
    attach(image, product);
    globe.append(image);
    return image;
  });
  let spin = .15, tilt = .21, drag;
  const draw = () => {
    const radius = Math.min(globe.clientHeight, globe.clientWidth) * .36;
    const cos = Math.cos(tilt), sin = Math.sin(tilt);
    images.forEach((image, i) => {
      const y = 1 - (i + .5) * 2 / images.length;
      const a = i * Math.PI * (3 - Math.sqrt(5)) + spin;
      const ring = Math.sqrt(1 - y*y);
      const x = Math.cos(a)*ring, z = Math.sin(a)*ring;
      const depth = y*sin + z*cos;
      const screenY=-(y*cos-z*sin);
      const perspective=700/(700-depth*radius);
      // The card's normal follows the surface normal. CSS rotates the flat
      // image plane in 3D, preserving its rectangular geometry.
      const yaw=Math.atan2(x,depth)*180/Math.PI;
      const pitch=-Math.asin(Math.max(-1,Math.min(1,screenY)))*180/Math.PI;
      image.style.transform = `translate(-50%,-50%) translate(${x*radius*perspective}px,${screenY*radius*perspective}px) scale(${perspective}) rotateY(${yaw}deg) rotateX(${pitch}deg) rotateZ(${tileAngle(model,i)}deg)`;
      image.style.zIndex = String(Math.round((depth+1)*100));
      image.style.visibility=depth>0?'visible':'hidden';
    });
  };
  globe.onpointerdown = event => { drag = [event.clientX, event.clientY, event.pointerId]; };
  globe.onpointermove = event => {
    if (!drag || !event.buttons) return;
    const dx = event.clientX - drag[0], dy = event.clientY - drag[1];
    if (Math.abs(dx) + Math.abs(dy) < 2) return;
    if (!globe.hasPointerCapture(event.pointerId)) globe.setPointerCapture(event.pointerId);
    spin += dx * .014;
    tilt = Math.max(-1.4,Math.min(1.4,tilt+dy*.012));
    drag = [event.clientX, event.clientY, event.pointerId];
    draw();
  };
  globe.onpointerup = globe.onpointercancel = () => { drag = undefined; };
  function turn(x,y) {
    spin += x*.25;
    tilt = Math.max(-1.4,Math.min(1.4,tilt+y*.25));
    draw();
  }
  const directions = [['Left',-1,0],['Right',1,0],['Up',0,-1],['Down',0,1]];
  globe.onkeydown = event => {
    const direction = directions.find(([label]) => 'Arrow'+label === event.key);
    if (!direction) return;
    event.preventDefault();
    turn(...direction.slice(1));
  };
  content.append(globe);
  const controls = node('div', 'widget-buttons');
  for (const [label,x,y] of directions) {
    const button = node('button', '', 'Rotate ' + label.toLowerCase());
    button.onclick = () => turn(x,y);
    controls.append(button);
  }
  content.append(controls);
  const resize = new ResizeObserver(draw);
  resize.observe(globe);
  draw();
  return () => resize.disconnect();
}

function game(model, content, attach) {
  const width = 12, height = 8, size = width*height;
  const snake = model.mode === 'snake';
  const board = node('div', 'game-board');
  board.classList.add(snake?'snake-board':'tanks-board');
  board.tabIndex = 0;
  board.setAttribute('aria-label', snake ? 'Sale Snake game board' : 'Market Tanks game board');
  const boxes = Array.from({length:size}, () => node('div', 'game-cell'));
  const controls = node('div', 'game-controls');
  const status = node('span', '', '');
  status.setAttribute('role', 'status');
  let trail, direction, next, sale, score, stopped, timer, player, rival, aim, enemyTurns=0;
  const shotTimers = new Set();
  const walls = new Set([28,29,30,41,53,65,67,68,69]);
  const moves = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  function step(index, [dx,dy]) {
    const x=index%width+dx, y=Math.floor(index/width)+dy;
    return x<0||x>=width||y<0||y>=height ? -1 : y*width+x;
  }
  function target() {
    const space = boxes.map((_, i) => i).filter(i => !trail.includes(i));
    return space.length ? space[Math.floor(Math.random()*space.length)] : -1;
  }
  function paint() {
    boxes.forEach((box,i) => {
      const part = snake ? trail.indexOf(i) : i===player ? 0 : i===rival ? 1 : -1;
      const isSale = snake && i===sale;
      const product = part>=0 ? model.products[part%model.products.length] : isSale ? model.products[(score+1)%model.products.length] : null;
      const className = 'game-cell'+(!snake&&walls.has(i)?' wall':'')+(part===0?' player':part===1&&!snake?' rival':snake&&part>0?' snake-tail':'')+(isSale?' sale':'');
      const key = className + (product?.id || product?.title || '');
      if (box.dataset.paint === key) return;
      box.dataset.paint = key;
      box.className = className;
      box.replaceChildren();
      if (product) {
        const image = photo(product);
        image.style.rotate=tileAngle(model,i)+'deg';
        box.append(image);
        attach(image,product);
      }
      if(!snake&&part>=0)box.append(node('span','game-badge',part===0?'YOU':'TANK'));
      if(snake&&part===0)box.append(node('span','snake-face','● ●'));
      if (isSale) box.append(node('span','sale-label','SALE ✦'));
    });
  }
  function clearShots(){
    for(const shotTimer of shotTimers)clearInterval(shotTimer);
    shotTimers.clear();
    board.querySelectorAll('.game-projectile').forEach(projectile=>projectile.remove());
  }
  function end(message) {
    stopped = true;
    clearInterval(timer);
    clearShots();
    status.textContent = message;
  }
  function tick() {
    if (stopped) return;
    direction=next;
    const head=step(trail[0],direction);
    const eats=head===sale;
    if (head<0||trail.slice(0,eats?trail.length:-1).includes(head)) {end('Game over · '+score+' sales');return;}
    trail.unshift(head);
    if (eats) { score++; sale=target(); status.textContent='Sales: '+score; }
    else trail.pop();
    paint();
    if (sale<0) end('You cleared the board!');
  }
  function reset() {
    clearInterval(timer);
    clearShots();
    score=0;player=13;rival=82;aim=moves.ArrowRight;
    enemyTurns=0;
    trail=[40,39,38];direction=next=moves.ArrowRight;sale=target();
    stopped=snake;
    status.textContent=snake?'Press Start, then steer with the arrows.':'Press Start. Move with arrows/WASD; fire with Space or Fire.';
    paint();
  }
  function chaseStep(from,to){
    const queue=[from],previous=new Map([[from,-1]]);
    for(let head=0;head<queue.length;head++){
      const current=queue[head];
      if(current===to)break;
      for(const vector of Object.values(moves)){
        const candidate=step(current,vector);
        if(candidate<0||walls.has(candidate)||previous.has(candidate))continue;
        previous.set(candidate,current);
        queue.push(candidate);
      }
    }
    if(!previous.has(to))return from;
    let first=to;
    while(previous.get(first)!==from&&previous.get(first)!==-1)first=previous.get(first);
    return first;
  }
  function aimAtPlayer(from){
    const dx=player%width-from%width,dy=Math.floor(player/width)-Math.floor(from/width);
    if(Math.abs(dx)>=Math.abs(dy))return [Math.sign(dx)||1,0];
    return [0,Math.sign(dy)||1];
  }
  function shootPicture(from,vector,enemy){
    const product=model.products[(enemy?enemyTurns+3:enemyTurns+7)%model.products.length];
    const projectile=photo(product);
    projectile.className='game-projectile'+(enemy?' enemy-shot':' player-shot');
    projectile.alt='';
    projectile.setAttribute('aria-hidden','true');
    board.append(projectile);
    let cursor=from,travelled=0;
    const orient=vector[0]===0?90:0;
    const place=()=>{
      projectile.style.left=((cursor%width+.5)/width*100)+'%';
      projectile.style.top=((Math.floor(cursor/width)+.5)/height*100)+'%';
      projectile.style.transform=`translate(-50%,-50%) rotate(${orient}deg)`;
    };
    place();
    const shotTimer=setInterval(()=>{
      const nextCell=step(cursor,vector);
      if(nextCell<0||walls.has(nextCell)||travelled++>width+height){clearInterval(shotTimer);shotTimers.delete(shotTimer);projectile.remove();return;}
      cursor=nextCell;
      place();
      if(enemy&&cursor===player){end('The tank hit you. Press Start to try again.');return;}
      if(!enemy&&cursor===rival){end('Tank destroyed! Press Start to play again.');return;}
    },100);
    shotTimers.add(shotTimer);
  }
  function tankTurn(){
    if(stopped)return;
    const nextRival=chaseStep(rival,player);
    if(nextRival===player){end('The tank caught you. Press Start to try again.');return;}
    rival=nextRival;
    enemyTurns++;
    if(enemyTurns%3===0)shootPicture(rival,aimAtPlayer(rival),true);
    paint();
  }
  function move(key) {
    const change=moves[key];
    if (snake) {
      if (!stopped && change[0]!==-direction[0] && change[1]!==-direction[1]) next=change;
      return;
    }
    if (stopped) return;
    aim=change;
    const to=step(player,aim);
    if (to>=0&&!walls.has(to)&&to!==rival) player=to;
    paint();
  }
  function shoot() {
    if (snake||stopped) return;
    shootPicture(player,aim,false);
    status.textContent='Product shot fired. Dodge the tank and fire again!';
  }
  function start() {
    reset();
    if (snake) { stopped=false;status.textContent='Sales: 0 · Collect SALE tiles and avoid your trail.';timer=setInterval(tick,280); }
    else { stopped=false;status.textContent='The tank is chasing you! Move to dodge and fire with Space or Fire.';timer=setInterval(tankTurn,720); }
    board.focus();
  }
  board.onkeydown = event => {
    const wasd={w:'ArrowUp',a:'ArrowLeft',s:'ArrowDown',d:'ArrowRight'};
    const key=wasd[event.key.toLowerCase()]||event.key;
    if (moves[key]) {event.preventDefault();move(key);}
    else if (event.key===' '&&!snake) {event.preventDefault();shoot();}
  };
  board.append(...boxes);
  for (const [label,action] of [
    ['Start / restart',start],['↑',()=>move('ArrowUp')],['←',()=>move('ArrowLeft')],
    ['↓',()=>move('ArrowDown')],['→',()=>move('ArrowRight')],...(!snake?[['Fire',shoot]]:[]),
  ]) {
    const button=node('button','',label);
    button.onclick=action;
    controls.append(button);
  }
  controls.append(status);
  content.append(board,controls);
  reset();
  return () => {clearInterval(timer);clearShots();};
}

function traveler(model, content, attach) {
  const stage = node('div','avatar-stage');
  stage.tabIndex = 0;
  stage.setAttribute('aria-label','Outfit Trail. Use W A S D or the arrow keys to move, Q or E to turn, and plus or minus to zoom.');
  stage.append(node('div','avatar-shadow'));
  const world = node('div','avatar-world');
  const person = node('div','avatar-person');
  world.append(person);
  stage.append(world);
  // Product photographs are mapped to independent wardrobe pieces.
  const wardrobe = [
    ['Torso',0,5,64,64,34,'#286756',0],
    ['Left sleeve',-46,4,23,62,24,'#db9c57',1],
    ['Right sleeve',46,4,23,62,24,'#528ea1',2],
    ['Left trouser leg',-16,62,30,55,30,'#344560',3],
    ['Right trouser leg',16,62,30,55,30,'#536653',4],
    ['Head',0,-48,49,44,44,'#e0ae7d',null],
    ['Hat',0,-75,55,13,50,'#366652',5],
  ];
  let outfit=0,x=0,y=0,angle=-23,tilt=-7,drag,pose=0,cameraZoom=1;
  const garments = [];
  for (const [label,left,top,w,h,d,color,slot] of wardrobe) {
    const part=node('div','avatar-part');
    part.style.cssText='--w:'+w+'px;--h:'+h+'px;--part-color:'+color+';left:'+(left-w/2)+'px;top:'+(top-h/2)+'px';
    const sides=[
      [w,h,0,0,'translateZ('+d/2+'px)'],
      [w,h,0,0,'rotateY(180deg) translateZ('+d/2+'px)'],
      [d,h,(w-d)/2,0,'rotateY(90deg) translateZ('+w/2+'px)'],
      [d,h,(w-d)/2,0,'rotateY(-90deg) translateZ('+w/2+'px)'],
      [w,d,0,(h-d)/2,'rotateX(90deg) translateZ('+h/2+'px)'],
      [w,d,0,(h-d)/2,'rotateX(-90deg) translateZ('+h/2+'px)'],
    ];
    sides.forEach(([fw,fh,fx,fy,transform],face) => {
      const side=node('div','avatar-face'+(label==='Head'&&face===0?' eye':''));
      side.style.cssText='width:'+fw+'px;height:'+fh+'px;left:'+fx+'px;top:'+fy+'px;transform:'+transform;
      part.append(side);
      if (slot!==null) garments.push([side,slot,face]);
    });
    person.append(part);
  }
  function dress() {
    for (const [side,slot,face] of garments) {
      const item=model.products[(slot+outfit)%model.products.length];
      const image=photo(item);
      image.draggable=false;
      image.style.rotate=tileAngle(model,slot)+'deg';
      attach(image,item);
      if (face===0) image.tabIndex=0;
      side.replaceChildren(image);
    }
  }
  function draw() {
    person.style.transform='translate3d('+x+'px,'+y+'px,0) rotateX('+tilt+'deg) rotateY('+angle+'deg) scale('+cameraZoom+')';
    person.children[1].style.transform='rotateX('+pose+'deg)';
    person.children[2].style.transform='rotateX('+(-pose)+'deg)';
    person.children[3].style.transform='rotateX('+(-pose)+'deg)';
    person.children[4].style.transform='rotateX('+pose+'deg)';
  }
  const moves = {arrowleft:[-1,0],a:[-1,0],arrowright:[1,0],d:[1,0],arrowup:[0,-1],w:[0,-1],arrowdown:[0,1],s:[0,1]};
  function move(key) {
    const [dx,dy]=moves[key];
    const limit=Math.max(0, stage.clientWidth/2-75);
    x=Math.max(-limit,Math.min(limit,x+dx*13));
    y=Math.max(-48,Math.min(60,y+dy*9));
    pose=pose>0?-14:14;
    draw();
  }
  function zoomBy(delta) {
    cameraZoom=Math.max(.55,Math.min(2.15,cameraZoom+delta));
    draw();
  }
  function turnBy(delta) {angle+=delta;draw();}
  const cameraKeys={q:()=>turnBy(-20),e:()=>turnBy(20),'+':()=>zoomBy(.15),'=':()=>zoomBy(.15),'-':()=>zoomBy(-.15)};
  stage.onkeydown=event=>{
    const key=event.key.toLowerCase();
    if (!moves[key]&&!cameraKeys[key]) return;
    event.preventDefault();
    if(moves[key])move(key);
    else cameraKeys[key]();
  };
  stage.onpointerdown=event=>{drag=[event.clientX,event.clientY];};
  stage.onpointermove=event=>{
    if (!drag||!event.buttons)return;
    const dx=event.clientX-drag[0],dy=event.clientY-drag[1];
    if (Math.abs(dx)+Math.abs(dy)<3)return;
    if (!stage.hasPointerCapture(event.pointerId))stage.setPointerCapture(event.pointerId);
    angle+=dx*.7;tilt=Math.max(-65,Math.min(65,tilt-dy*.6));
    drag=[event.clientX,event.clientY];draw();
  };
  stage.onpointercancel=stage.onpointerup=()=>{drag=undefined;};
  const tools=node('div','widget-buttons');
  for (const [label,action] of [
    ['←',()=>move('a')],['↑',()=>move('w')],['↓',()=>move('s')],['→',()=>move('d')],
    ['Rotate left',()=>turnBy(-30)],['Rotate right',()=>turnBy(30)],
    ['Zoom in',()=>zoomBy(.15)],['Zoom out',()=>zoomBy(-.15)],['Change outfit',()=>{outfit=(outfit+1)%model.products.length;dress();}],
  ]) {
    const button=node('button','',label);
    button.onclick=action;
    tools.append(button);
  }
  content.append(stage,tools);
  dress();draw();
}

function catalogCarousel(products) {
  const unique=[...new Map(products.map(product=>[product.id||product.imageUrl,product])).values()];
  if(!unique.length)return null;
  const section=node('section','widget-catalog');
  section.setAttribute('aria-label','Products in this widget');
  const heading=node('h2','','Products in this widget');
  const controls=node('div','widget-catalog-controls');
  const list=node('ul','widget-catalog-track');
  list.tabIndex=0;
  list.setAttribute('aria-label','Product cards');
  for(const [direction,label] of [[-1,'Previous products'],[1,'Next products']]){
    const button=node('button','',direction<0?'‹':'›');
    button.type='button';
    button.setAttribute('aria-label',label);
    button.onclick=()=>list.scrollBy({left:direction*Math.max(150,list.clientWidth*.82),behavior:'auto'});
    controls.append(button);
  }
  unique.forEach(product=>{
    const card=node('li','widget-catalog-card');
    const url=publicUrl(product.url);
    const body=node(url?'a':'div','widget-catalog-item');
    if(url){body.href=url;body.target='_blank';body.rel='noopener noreferrer sponsored';}
    const picture=photo(product);
    picture.loading='lazy';
    body.append(picture,node('strong','',product.title));
    if(product.price)body.append(node('span','',[product.price,product.currency].filter(Boolean).join(' ')));
    card.append(body);
    list.append(card);
  });
  const head=node('div','widget-catalog-head');
  head.append(heading,controls);
  section.append(head,list);
  return section;
}

export function renderWidget(model, parent, {openProduct,showCatalog=false}={}) {
  const surface = node('section', 'widget-surface');
  const content = node('div','widget-content');
  surface.style.setProperty('--image-border',bounded(model.border,0,5,1)+'px');
  surface.style.setProperty('--image-radius',bounded(model.corners,0,16,6)+'px');
  surface.style.setProperty('--photo-filter',`contrast(${bounded(model.contrast,75,150,100)}%) saturate(${bounded(model.saturation,50,150,100)}%) brightness(${bounded(model.brightness,70,130,100)}%)`);
  surface.dataset.hints = model.hints || 'always';
  surface.dataset.zoom = String(model.zoom || 100);
  content.style.setProperty('--widget-zoom',(model.zoom || 100)/100);
  surface.append(content);
  const credit = node('a', 'widget-credit', 'Made with Logo Tree ↗');
  credit.href = root + '/free-for-your-site/';
  credit.target = '_blank';
  credit.rel = 'noopener';
  if(showCatalog){
    const used=model.cells?Array.from(new Set(model.cells.filter(Boolean).map(cell=>cell[0])),index=>model.products[index]):model.products;
    const carousel=catalogCarousel(used);
    if(carousel)surface.append(carousel);
  }
  surface.append(credit);
  parent.replaceChildren(surface);
  const attach = productHints(surface, openProduct);
  let cleanup;
  if(model.mode==='outfit-snapshot'){
    const image=node('img','widget-outfit-image');
    image.alt='Designed Logo Tree outfit';
    image.src=model.snapshot;
    content.append(image);
  }
  else if (model.cells) mosaic(model, content, attach);
  else if (model.mode==='sphere') cleanup=sphere(model,content,attach);
  else if (model.mode==='traveler') cleanup=traveler(model,content,attach);
  else if (model.mode==='snake'||model.mode==='tanks') cleanup=game(model,content,attach);
  else productStrip(model,content,attach);
  if(!model.cells&&model.mode!=='sphere'&&model.rotation==='random') {
    content.querySelectorAll('img').forEach((image,index)=>{
      image.style.rotate=tileAngle(model,index)+'deg';
    });
  }
  return () => cleanup?.();
}

export function encodeWidget(model) {
  const bytes = new TextEncoder().encode(JSON.stringify(model));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}

export function decodeWidget(value) {
  if (!value || value.length>240000 || !/^[\w-]+$/.test(value)) throw new Error('Widget data is invalid.');
  const bytes = Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')), ch=>ch.charCodeAt(0));
  const model = JSON.parse(new TextDecoder().decode(bytes));
  if (!['photo','text','sphere','occasion','silhouette','palette','snake','tanks','traveler','outfit-snapshot'].includes(model.mode) ||
      !Array.isArray(model.products) || (!model.products.length&&model.mode!=='outfit-snapshot') || model.products.length>80 ||
      model.products.some(p=>!p||typeof p.title!=='string'||!publicUrl(p.imageUrl))) throw new Error('Widget data is invalid.');
  if(model.mode==='outfit-snapshot'&&
      (typeof model.snapshot!=='string'||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(model.snapshot))){
    throw new Error('The outfit image is invalid.');
  }
  if (['photo','text','silhouette'].includes(model.mode)) {
    if (!Number.isInteger(model.cols)||model.cols<1||model.cols>64||
        !Array.isArray(model.cells)||!model.cells.length||model.cells.length>4096||
        model.cells.length%model.cols!==0||![model.gap,model.tint].every(Number.isFinite)||
        model.gap<0||model.gap>4||model.tint<0||model.tint>75||
        model.cells.some(p=>p&&(!Number.isInteger(p[0])||p[0]<0||p[0]>=model.products.length||!/^[\da-f]{6}$/i.test(p[1]))))
      throw new Error('Widget layout is invalid.');
  } else if (model.cells) throw new Error('Widget layout is invalid.');
  if (model.swatches && (!Array.isArray(model.swatches)||model.swatches.length>80||model.swatches.some(p=>!/^[\da-f]{6}$/i.test(p)))) throw new Error('Widget palette is invalid.');
  return model;
}
