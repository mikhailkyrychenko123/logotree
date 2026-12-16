(() => {
  const { state, signedIn, mode, profile, focusLogo } = window.logoTreeBoot;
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

  if (signedIn) {
    setInterval(() => {
      if (document.hidden) return;
      void fetch('/auth/social/presence', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:'{}',
      }).catch(() => {});
    }, 45000);
  }

  window.addEventListener('pagehide', () => {
    if (!pending.size) return;
    const body = new Blob([JSON.stringify({profile, patch: Object.fromEntries(pending)})], {type: 'application/json'});
    navigator.sendBeacon('/auth/progress', body);
  });

  if (mode) {
    const url = new URL(location.href);
    window.logoTreeOptions = {
      stress: '1', tree: 'svg', labels: '1', layer3: 'products',
      productsFromZoom: '1.7', mosaics: 'server', mode, flight: mode === 'game' && !focusLogo ? '1' : '0'
    };
    const query = url.searchParams.get('query');
    if (query) window.logoTreeOptions.query = query;
    if (url.search) history.replaceState(history.state, '', url.pathname + url.hash);
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (signedIn || (mode && mode !== 'game')) return;
    const link = document.createElement('a');
    link.href = '/account/';
    link.className = 'wb-save-progress';
    link.append('Save my progress');
    const icon = document.createElement('span');
    icon.textContent = '↗';
    icon.setAttribute('aria-hidden', 'true');
    link.append(icon);
    const style = document.createElement('style');
    style.textContent = `
      .wb-save-progress {
        position:fixed;z-index:100;
        right:max(16px,env(safe-area-inset-right));bottom:max(16px,env(safe-area-inset-bottom));
        display:inline-flex;align-items:center;gap:12px;padding:9px 10px 9px 18px;
        background:#d1f45a;color:#193927;border:1px solid #b0d537;border-radius:999px;
        box-shadow:0 6px 22px #163e2940;font:750 15px/1.25 system-ui;text-decoration:none;
      }
      .wb-save-progress span {
        display:grid;place-items:center;width:29px;height:29px;
        border-radius:50%;background:#214d35;color:#e3ff98;font-size:17px;
      }
      .wb-save-progress:hover {background:#e3ff8c;color:#193927;text-decoration:none}
      .wb-save-progress:focus-visible {outline:3px solid #214d35;outline-offset:3px}
      @media (max-width:480px) {.wb-save-progress{padding-left:13px;gap:8px;font-size:13px}}
    `;
    document.head.append(style);
    document.body.append(link);
  });
})();
