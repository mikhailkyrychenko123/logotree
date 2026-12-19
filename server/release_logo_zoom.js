function popupZoomEnabled() {
  return ['tree','game'].includes(window.logoTreeBoot?.mode) && window.logoTreeBoot.logoZoom !== 'full';
}

let logoZoomDialog;

function logoZoomNode(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function logoZoomUrl(value) {
  if (!value) return '';
  try {
    const url = new URL(value, location.href);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

function logoZoomProduct(product) {
  const card = logoZoomNode('dialog', 'logo-zoom-dialog logo-zoom-product');
  const title = logoZoomNode('h2', '', product.title || 'Product');
  const close = logoZoomNode('button', 'logo-zoom-close', '×');
  close.setAttribute('aria-label', 'Close product');
  close.onclick = () => card.close();
  const photo = logoZoomNode('img');
  photo.src = logoZoomUrl(product.imageUrl);
  photo.alt = '';
  card.setAttribute('aria-label', title.textContent);
  card.append(close, title, photo);
  const price = [product.price, product.currency].filter(Boolean).join(' ');
  if (price) card.append(logoZoomNode('p', '', price));
  const url = logoZoomUrl(product.url);
  if (url) {
    const link = logoZoomNode('a', '', 'View product ↗');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener';
    card.append(link);
  }
  card.addEventListener('close', () => card.remove(), {once:true});
  logoZoomDialog.append(card);
  card.showModal();
}

function enableLogoPopupZoom(body, grid, header, dialog) {
  const controls = logoZoomNode('div', 'logo-zoom-controls');
  const out = logoZoomNode('button', '', '−');
  const reset = logoZoomNode('button', '', '100%');
  const plus = logoZoomNode('button', '', '+');
  out.setAttribute('aria-label', 'Zoom out');
  plus.setAttribute('aria-label', 'Zoom in');
  reset.setAttribute('aria-label', 'Reset zoom');
  controls.append(out, reset, plus);
  header.insertBefore(controls, header.lastElementChild);

  const hint = logoZoomNode('div', 'logo-zoom-hint');
  const photo = logoZoomNode('img');
  const title = logoZoomNode('strong');
  photo.alt = '';
  hint.hidden = true;
  hint.append(photo, title);
  dialog.append(hint);
  const hideHint = () => { hint.hidden = true; };
  body.addEventListener('scroll', hideHint, {passive:true});
  body.addEventListener('pointerleave', hideHint);
  body.addEventListener('pointermove', event => {
    const tile = event.target.closest('.logo-zoom-tile');
    if (!tile || event.pointerType !== 'mouse') return hideHint();
    const image = tile.querySelector('img');
    if (photo.src !== image.src) photo.src = image.src;
    title.textContent = tile.title;
    hint.hidden = false;
    const rect = dialog.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    hint.style.left = Math.max(8, Math.min(rect.width - hint.offsetWidth - 8,
      x + hint.offsetWidth + 16 < rect.width ? x + 16 : x - hint.offsetWidth - 16)) + 'px';
    hint.style.top = Math.max(8, Math.min(rect.height - hint.offsetHeight - 8, y + 16)) + 'px';
  });

  let zoom = 1;
  let drag;
  let suppressClick = false;
  body.addEventListener('dragstart', event => event.preventDefault());
  body.addEventListener('pointerdown', event => {
    suppressClick = false;
    if (event.pointerType !== 'mouse' || event.button !== 0 || zoom <= 1) return;
    drag = {id:event.pointerId, x:event.clientX, y:event.clientY,
      left:body.scrollLeft, top:body.scrollTop};
  });
  body.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!suppressClick && Math.hypot(dx, dy) < 5) return;
    if (!suppressClick) body.setPointerCapture(event.pointerId);
    suppressClick = true;
    hideHint();
    body.classList.add('is-dragging');
    body.scrollLeft = drag.left - dx;
    body.scrollTop = drag.top - dy;
  });
  const endDrag = event => {
    if (drag?.id !== event.pointerId) return;
    drag = undefined;
    body.classList.remove('is-dragging');
  };
  body.addEventListener('pointerup', endDrag);
  body.addEventListener('pointercancel', endDrag);
  body.addEventListener('lostpointercapture', endDrag);
  body.addEventListener('pointerleave', event => {
    if (!suppressClick) endDrag(event);
  });
  body.addEventListener('click', event => {
    if (!suppressClick || event.detail === 0) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    suppressClick = false;
  }, true);
  function setZoom(next, clientX, clientY) {
    const rect = body.getBoundingClientRect();
    const x = clientX ?? rect.left + rect.width / 2;
    const y = clientY ?? rect.top + rect.height / 2;
    const before = grid.getBoundingClientRect();
    const anchorX = (x - before.left) / before.width;
    const anchorY = (y - before.top) / before.height;
    zoom = Math.max(1, Math.min(6, next));
    hideHint();
    grid.style.setProperty('--popup-scale', zoom);
    body.classList.toggle('is-zoomed', zoom > 1);
    const after = grid.getBoundingClientRect();
    body.scrollLeft += after.left + anchorX * after.width - x;
    body.scrollTop += after.top + anchorY * after.height - y;
    reset.textContent = Math.round(zoom * 100) + '%';
    out.disabled = zoom === 1;
    plus.disabled = zoom === 6;
  }
  out.onclick = () => setZoom(zoom / 1.25);
  plus.onclick = () => setZoom(zoom * 1.25);
  reset.onclick = () => setZoom(1);
  out.disabled = true;
  body.addEventListener('wheel', event => {
    if (!event.deltaY) return;
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? body.clientHeight : 1);
    setZoom(zoom * Math.exp(-delta * .002), event.clientX, event.clientY);
  }, {passive:false});
}

let logoGallerySequence = 0;

async function openLogoStorefront(logo) {
  const sequence = ++logoGallerySequence;
  if (window.logoTreeBoot?.feedMosaics?.[logo.id] &&
      window.logoTreeBoot.treeFeeds?.some(feed => feed.id === logo.id && !feed.demo)) {
    Nr(logo);
    return;
  }
  try {
    const entry = (await Ln()).get(logo.id);
    if (!entry?.mappingUrl) throw new Error();
    const response = await fetch(workbookMosaicVersion(entry.mappingUrl), {cache:'force-cache'});
    if (!response.ok) throw new Error();
    const mapping = await response.json();
    if (sequence !== logoGallerySequence) return;
    const products = [...new Set(mapping.cells.map(cell => cell[1]))]
      .map(index => mapping.products[index]).filter(Boolean);
    Nr({...logo, tree:{...logo.tree, galleryProducts:products}});
  } catch {
    if (sequence === logoGallerySequence) Tn('This logo’s storefront is temporarily unavailable.', false);
  }
}

async function openLogoZoom(logo) {
  if (!logo || logo.emptyPlot || logoZoomDialog?.open) return;
  const dialog = logoZoomNode('dialog', 'logo-zoom-dialog');
  logoZoomDialog = dialog;
  const request = new AbortController();
  const {signal} = request;
  const header = logoZoomNode('header');
  const close = logoZoomNode('button', 'logo-zoom-close', '×');
  close.setAttribute('aria-label', 'Close logo zoom');
  close.onclick = () => dialog.close();
  header.append(logoZoomNode('h2', '', logo.name), close);
  const body = logoZoomNode('div', 'logo-zoom-body');
  const status = logoZoomNode('p', '', 'Loading product photos…');
  status.setAttribute('role', 'status');
  body.append(status);
  dialog.setAttribute('aria-label', logo.name);
  dialog.append(header, body);
  document.body.append(dialog);
  dialog.addEventListener('close', () => {
    request.abort();
    dialog.remove();
  }, {once:true});
  dialog.showModal();
  try {
    const entry = (await Ln()).get(logo.id);
    const url = entry?.detailMappingUrl || entry?.mappingUrl;
    if (!url) throw new Error();
    const response = await fetch(workbookMosaicVersion(url), {signal, cache:'force-cache'});
    if (!response.ok) throw new Error();
    const mapping = makeLargerProductTiles(await response.json());
    if (signal.aborted) return;
    const {width, height, cells, products} = mapping;
    if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1 || !cells.length) throw new Error();
    const grid = logoZoomNode('div', 'logo-zoom-grid');
    grid.style.setProperty('--columns', width);
    grid.style.setProperty('--rows', height);
    grid.style.setProperty('--aspect', width / height);
    const tiles = document.createDocumentFragment();
    for (const [offset, index] of cells) {
      const product = products[index];
      const imageUrl = logoZoomUrl(product?.imageUrl);
      if (!imageUrl || offset < 0 || offset >= width * height) continue;
      const title = product.title || 'View product';
      const tile = logoZoomNode('button', 'logo-zoom-tile');
      tile.style.gridColumn = String(offset % width + 1);
      tile.style.gridRow = String(Math.floor(offset / width) + 1);
      tile.title = title;
      tile.setAttribute('aria-label', title);
      tile.onclick = () => logoZoomProduct(product);
      const image = logoZoomNode('img');
      image.loading = 'lazy';
      image.decoding = 'async';
      image.src = imageUrl;
      image.alt = '';
      tile.append(image);
      tiles.append(tile);
    }
    if (!tiles.childElementCount) throw new Error();
    grid.append(tiles);
    body.replaceChildren(grid);
    enableLogoPopupZoom(body, grid, header, dialog);
  } catch {
    if (!signal.aborted) status.textContent = 'Product photos are unavailable for this logo. Close and try again.';
  }
}

function logoAtZoomPoint(scene, point) {
  for (const id of scene.visibleLogoIds()) {
    const bounds = scene.getLogoBounds(id);
    const logo = scene.logoById.get(id);
    if (logo && !logo.emptyPlot && bounds &&
        Math.abs(point.x - bounds.x) <= bounds.width / 2 &&
        Math.abs(point.y - bounds.y) <= bounds.height / 2) return logo;
  }
}

function limitLogoZoom(scene, requested, point) {
  if (!popupZoomEnabled()) return requested;
  const limit = Math.max(scene.fitZoom, (scene.productZoomStart || 1.7) * .999);
  if (requested > limit) {
    const logo = logoAtZoomPoint(scene, point);
    if (logo) {
      void openLogoZoom(logo);
      return scene.cameras.main.zoom;
    }
  }
  return Math.min(requested, limit);
}

function handleLogoZoomClick(scene, pointer) {
  if (!popupZoomEnabled() || scene.dragMoved || pointer.button > 0 || scene.activeTouches.size) return;
  const point = scene.cameras.main.getWorldPoint(pointer.x, pointer.y);
  const logo = logoAtZoomPoint(scene, point);
  if (logo) void openLogoStorefront(logo);
}

function syncLogoZoomIndicator(scene) {
  if (!popupZoomEnabled()) return;
  const host = Q('gameHost');
  if (!scene.logoZoomIndicator) {
    const button = logoZoomNode('button', 'logo-zoom-indicator');
    button.type = 'button';
    button.hidden = true;
    const open = () => void openLogoZoom(scene.logoById.get(button.dataset.logoId));
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      event.stopPropagation();
      scene.logoZoomPress = {id:event.pointerId, x:event.clientX, y:event.clientY};
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener('pointerup', event => {
      event.stopPropagation();
      const press = scene.logoZoomPress;
      if (press?.id !== event.pointerId) return;
      scene.logoZoomPress = null;
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) <= 8) open();
    });
    button.addEventListener('lostpointercapture', () => { scene.logoZoomPress = null; });
    button.onclick = event => {
      event.stopPropagation();
      if (event.detail === 0) open();
    };
    button.addEventListener('wheel', event => {
      event.preventDefault();
      const camera = scene.cameras.main;
      const rect = scene.game.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = (event.clientX - rect.left) * scene.scale.width / rect.width;
      const y = (event.clientY - rect.top) * scene.scale.height / rect.height;
      const anchor = camera.getWorldPoint(x, y);
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1);
      camera.setZoom(limitLogoZoom(scene, Math.max(scene.fitZoom, camera.zoom * Math.exp(-delta * .0012)), anchor));
      const after = camera.getWorldPoint(x, y);
      camera.scrollX += anchor.x - after.x;
      camera.scrollY += anchor.y - after.y;
    }, {passive:false});
    scene.logoZoomIndicator = host.appendChild(button);
  }
  const indicator = scene.logoZoomIndicator;
  if (scene.logoZoomPress) return;
  const pointer = scene.input.mousePointer;
  const camera = scene.cameras.main;
  const logo = pointer && !pointer.isDown && !scene.dragMoved && !logoZoomDialog?.open &&
    matchMedia('(any-hover: hover)').matches &&
    (indicator.matches(':hover, :focus-visible') ? scene.logoById.get(indicator.dataset.logoId) :
      scene.game.canvas.matches(':hover') && logoAtZoomPoint(scene, camera.getWorldPoint(pointer.x, pointer.y)));
  indicator.hidden = !logo;
  if (!logo) return;
  if (indicator.dataset.logoId !== logo.id) {
    indicator.dataset.logoId = logo.id;
    indicator.setAttribute('aria-label', 'Zoom in on ' + logo.name);
  }
  const bounds = scene.getLogoBounds(logo.id);
  const origin = camera.getWorldPoint(0, 0);
  const x = (bounds.x - origin.x) * camera.zoom;
  const y = (bounds.y - origin.y) * camera.zoom;
  indicator.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px) translate(-50%,-50%)';
}
