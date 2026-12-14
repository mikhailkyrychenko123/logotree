export function mountTreeCrown(scene, host, game) {
  const badge = document.createElement('figure');
  badge.hidden = true;
  badge.setAttribute('aria-label', 'Logo at the top of the tree');
  Object.assign(badge.style, {
    position: 'absolute', zIndex: '4', margin: '0', left: '0', top: '0', width: '112px',
    padding: '5px', borderRadius: '10px', background: '#fffdf4', border: '1px solid #bbcfb6',
    textAlign: 'center', font: '600 11px system-ui', color: '#315944', pointerEvents: 'none'
  });
  const image = document.createElement('img');
  image.alt = '';
  Object.assign(image.style, { display: 'block', width: '100%', height: '55px', objectFit: 'contain' });
  const caption = document.createElement('figcaption');
  badge.append(image, caption);
  host.append(badge);
  let placement, last;
  const endpoint = '/phaser2/flight-league-preview-20261213-homes/api/state/tree-top';
  async function refresh() {
    try {
      const response = await fetch(endpoint, { cache: 'no-store' });
      if (!response.ok) return;
      placement = (await response.json()).placement;
      if (placement?.logo !== last) {
        last = placement?.logo;
        if (last) image.src = last;
        else image.removeAttribute('src');
      }
      caption.textContent = placement?.label || '';
    } catch { /* Keep the last loaded placement across a temporary connection failure. */ }
  }
  game.events.on('postrender', () => {
    if (!placement || !scene.cameras?.main) { badge.hidden = true; return; }
    const crown = scene.getFlightPathPosition(1);
    if (!crown) { badge.hidden = true; return; }
    const {x,y} = scene.flightWorldToScreen(crown.x,crown.y);
    badge.hidden = x < 0 || x > host.clientWidth || y < 0 || y > host.clientHeight;
    if (!badge.hidden) badge.style.transform = `translate(${Math.round(x+12)}px,${Math.round(Math.max(4,y-78))}px)`;
  });
  void refresh();
  window.addEventListener('focus', refresh);
  window.setInterval(refresh, 20000);
}
