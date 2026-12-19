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
  } catch {
    if (!signal.aborted) status.textContent = 'Product photos are unavailable for this logo. Close and try again.';
  }
}

function limitLogoZoom(scene, requested, point) {
  if (!popupZoomEnabled()) return requested;
  const limit = Math.max(scene.fitZoom, (scene.productZoomStart || 1.7) * .999);
  if (requested > limit) {
    const ids = scene.visibleLogoIds();
    const target = ids.find(id => {
      const bounds = scene.getLogoBounds(id);
      return bounds && Math.abs(point.x - bounds.x) <= bounds.width / 2 &&
        Math.abs(point.y - bounds.y) <= bounds.height / 2 && !scene.logoById.get(id)?.emptyPlot;
    });
    if (target) {
      void openLogoZoom(scene.logoById.get(target));
      return scene.cameras.main.zoom;
    }
  }
  return Math.min(requested, limit);
}

function syncLogoZoomButtons(scene) {
  if (!popupZoomEnabled()) return;
  const host = Q('gameHost');
  const overlay = scene.logoZoomOverlay ??= host.appendChild(logoZoomNode('div', 'logo-zoom-buttons'));
  const buttons = scene.logoZoomButtons ??= new Map();
  const camera = scene.cameras.main;
  const origin = camera.getWorldPoint(0, 0);
  const visible = new Set();
  for (const id of scene.visibleLogoIds()) {
    const logo = scene.logoById.get(id);
    const bounds = scene.getLogoBounds(id);
    if (!logo || logo.emptyPlot || !bounds) continue;
    const x = (bounds.x + bounds.width / 2 - origin.x) * camera.zoom;
    const y = (bounds.y + bounds.height / 2 - origin.y) * camera.zoom;
    if (x < 0 || y < 0 || x + 30 > scene.scale.width || y + 30 > scene.scale.height) continue;
    visible.add(id);
    let button = buttons.get(id);
    if (!button) {
      button = logoZoomNode('button', 'logo-zoom-button');
      button.type = 'button';
      button.setAttribute('aria-label', 'Zoom in on ' + logo.name);
      button.title = 'Zoom in on ' + logo.name;
      button.onclick = () => void openLogoZoom(scene.logoById.get(id));
      overlay.append(button);
      buttons.set(id, button);
    }
    button.style.transform = 'translate(' + Math.round(x + 3) + 'px,' + Math.round(y + 3) + 'px)';
  }
  for (const [id, button] of buttons) {
    if (!visible.has(id)) {
      button.remove();
      buttons.delete(id);
    }
  }
}
