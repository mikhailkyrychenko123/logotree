(() => {
  const { state, signedIn, mode, profile } = window.logoTreeBoot;
  if (window.parent !== window && window.parent.location.origin === location.origin && window.parent.logoTreeStorage) {
    window.logoTreeStorage = window.parent.logoTreeStorage;
    return;
  }
  const values = new Map(Object.entries(state));
  const pending = new Map();
  let timer;
  let saving = false;

  async function flush() {
    if (saving || !pending.size) return;
    saving = true;
    const batch = Object.fromEntries(pending);
    pending.clear();
    try {
      const response = await fetch('/auth/progress', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({profile, patch: batch})
      });
      if (response.status === 409) {
        pending.clear();
        return;
      }
      if (!response.ok) throw new Error('Save failed');
    } catch {
      for (const [key, value] of Object.entries(batch)) {
        if (!pending.has(key)) pending.set(key, value);
      }
    } finally {
      saving = false;
      if (pending.size) timer = setTimeout(flush, 1000);
    }
  }

  function change(key, value) {
    if (!key.startsWith('logotree.') || (values.get(key) ?? null) === value) return;
    if (value === null) values.delete(key);
    else values.set(key, value);
    pending.set(key, value);
    clearTimeout(timer);
    timer = setTimeout(flush, 200);
  }

  window.logoTreeStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => change(key, String(value)),
    removeItem: key => change(key, null)
  };

  window.addEventListener('pagehide', () => {
    if (!pending.size) return;
    const body = new Blob([JSON.stringify({profile, patch: Object.fromEntries(pending)})], {type: 'application/json'});
    navigator.sendBeacon('/auth/progress', body);
  });

  if (mode) {
    const url = new URL(location.href);
    window.logoTreeOptions = {
      stress: '1', tree: 'svg', labels: '1', layer3: 'products',
      productsFromZoom: '1.7', mosaics: 'server', mode, flight: mode === 'game' ? '1' : '0'
    };
    if (url.search) history.replaceState(history.state, '', url.pathname + url.hash);
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (signedIn || (mode && mode !== 'game')) return;
    const link = document.createElement('a');
    link.href = '/account/';
    link.textContent = 'Save my progress';
    Object.assign(link.style, {
      position: 'fixed', zIndex: '100', right: '12px', bottom: '12px', padding: '8px 12px',
      background: '#fffdf2', color: '#234b38', border: '1px solid #b8cdbd', borderRadius: '8px'
    });
    document.body.append(link);
  });
})();
