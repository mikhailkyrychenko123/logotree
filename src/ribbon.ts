import './ribbon.css';

const layouts = {
  ribbon: 'Ribbon',
  compact: 'Compact',
  sidebar: 'Sidebar',
  sheets: 'Tabs'
} as const;
type Layout = keyof typeof layouts;

const menu = document.createElement('nav');
menu.className = 'logo-ribbon';
menu.setAttribute('aria-label', 'Logo Tree commands');
menu.innerHTML = `
  <div class="lr-heading"><strong>Logo Tree</strong>
    <label>Menu layout <select>${Object.entries(layouts).map(([value, label]) =>
      `<option value="${value}">${label}</option>`).join('')}</select></label>
  </div>
  <div class="lr-tools">
    <section aria-label="Logos">
      <span class="lr-label">Logos</span>
      <button type="button" data-command="uploadBox"><span aria-hidden="true">↥</span> Upload logo</button>
      <button type="button" data-command="logoName"><span aria-hidden="true">＋</span> Company name</button>
    </section>
    <section aria-label="Tree">
      <span class="lr-label">Tree</span>
      <button type="button" data-command="searchInput"><span aria-hidden="true">⌕</span> Find company</button>
      <button type="button" data-command="resetView"><span aria-hidden="true">↑</span> Tree top</button>
    </section>
    <section aria-label="Game">
      <span class="lr-label">Game</span>
      <a href="./office-map-test/"><span aria-hidden="true">▦</span> Office &amp; training</a>
      <a href="./office-map-test/battle/"><span aria-hidden="true">⚑</span> Battle</a>
    </section>
  </div>`;

document.querySelector('.topbar')?.after(menu);

const select = menu.querySelector('select')!;
function setLayout(layout: Layout) {
  document.body.dataset.ribbonLayout = layout;
  select.value = layout;
}
let saved = 'ribbon';
try { saved = localStorage.getItem('logo-tree-menu-layout') ?? saved; } catch { /* Storage may be unavailable. */ }
setLayout(Object.hasOwn(layouts, saved) ? saved as Layout : 'ribbon');

select.addEventListener('change', () => {
  setLayout(select.value as Layout);
  try { localStorage.setItem('logo-tree-menu-layout', select.value); } catch { /* Layout still applies. */ }
});

menu.addEventListener('click', event => {
  if (!(event.target instanceof Element)) return;
  const command = event.target.closest<HTMLButtonElement>('button[data-command]')?.dataset.command;
  if (!command) return;
  const target = document.getElementById(command);
  if (!target) return;
  if (target instanceof HTMLInputElement) {
    target.scrollIntoView({ block: 'center' });
    target.focus({ preventScroll: true });
  } else {
    target.click();
  }
});
