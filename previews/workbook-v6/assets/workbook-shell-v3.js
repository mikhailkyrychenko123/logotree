const $ = selector => document.querySelector(selector);
const node = (tag, className, text) => {
  const result = document.createElement(tag);
  if (className) result.className = className;
  if (text) result.textContent = text;
  return result;
};

const icons = {
  logo: '<path d="M12 21V8m0 8C4 16 2 13 2 8c6 0 10 3 10 8Zm0 0c8 0 10-3 10-8-6 0-10 3-10 8Zm0-7c-4-3-4-6 0-9 4 3 4 6 0 9M8 22h8"/>',
  upload: '<path d="M7 17H5a4 4 0 0 1-1-8 6 6 0 0 1 11-2 5 5 0 0 1 2 10h-1m-4 3V10m-4 4 4-4 4 4"/>',
  add: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8m-4-4h8"/>',
  find: '<rect x="9" y="2" width="6" height="6" rx="1.5"/><path d="M12 8v8m-8 0v-4h16v4"/><rect x="1" y="16" width="6" height="5" rx="1.4"/><rect x="9" y="16" width="6" height="5" rx="1.4"/><rect x="17" y="16" width="6" height="5" rx="1.4"/>',
  top: '<circle cx="12" cy="12" r="9"/><path d="M12 17V7m-4 4 4-4 4 4"/>',
  zoom: '<circle cx="10" cy="10" r="7"/><path d="m15.5 15.5 5 5M10 7v6m-3-3h6"/>',
  grid: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18m6-18v18M3 9h18M3 15h18"/>',
  office: '<path d="M3 21V9a2 2 0 0 1 2-2h3V4h8v3h3a2 2 0 0 1 2 2v12H3Zm7 0v-5h4v5M7 11h1m4 0h1m4 0h1M7 15h1m9 0h1"/>',
  training: '<path d="m1 9 11-5 11 5-11 5L1 9Zm5 2v6c4 3 8 3 12 0v-6m4-1v7"/>',
  battle: '<path d="m3 3 5 2 10 10-3 3L5 8 3 3Zm10 6 4-4 4-2-2 5-4 4M4 19l4-4m8 0 4 4m-5-4 4 4m-10-3-4 4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.4"/>',
  stats: '<path d="M3 20h18M6 16v-5m6 5V4m6 12V8"/>',
  league: '<path d="M12 2v11m0-7c-5-6-10-1-8 4 1 3 5 4 8 3m0-7c5-6 10-1 8 4-1 3-5 4-8 3m-3 8h6m-4-3h2"/>',
  fleet: '<path d="m3 13 18-8-8 18-2-8-8-2Zm8 2 5-5"/>',
  economy: '<ellipse cx="8" cy="6" rx="5" ry="2.5"/><path d="M3 6v4c0 1.4 2.2 2.5 5 2.5m-5-2.5v4c0 1.4 2.2 2.5 5 2.5m3-8c0-1.4 2.2-2.5 5-2.5s5 1.1 5 2.5-2.2 2.5-5 2.5c-1 0-1.9-.1-2.7-.4M11 10v4c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5v-4m-10 4v4c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5v-4"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4Zm4 9v5m-4 2h8m-8-14H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4"/>',
  side: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m7-11-3 3 3 3"/>',
  flight: '<path d="M8 17C3 12 3 3 12 3s9 9 4 14l-2 3h-4l-2-3Zm2 3v2h4v-2M12 3c-4 4-4 10 0 14 4-4 4-10 0-14Z"/>',
  search: '<circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/>'
};
const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';

const top = $('.topbar');
const workspace = $('.workspace');
const sidebar = $('.sidebar');
const tree = $('.tree-panel');
const toolbar = $('.tree-toolbar');
const search = $('#searchInput');
const searchWrap = search?.closest('.search-wrap');
const studioMode = document.body.classList.contains('studio-shell');
if (top && workspace && sidebar && tree && toolbar && searchWrap) {
  document.body.classList.add('lo-workbook');
  sidebar.id ||= 'workbook-sidebar';
  const sections = {};
  function fold(key, label, content, open = false) {
    const block = node('details', 'wb-fold');
    block.dataset.section = key;
    block.open = open;
    const summary = node('summary');
    const symbol = ({ overview:'league', upload:'upload', economy:'economy', gallery:'trophy', help:'info', stats:'stats' })[key];
    if (symbol) summary.innerHTML = '<span class="wb-fold-icon">' + icon(symbol) + '</span><span class="wb-fold-title"></span>';
    else summary.append(node('span', 'wb-fold-title'));
    summary.querySelector('.wb-fold-title').textContent = label;
    block.append(summary);
    const body = node('div', 'wb-fold-body');
    body.append(...content);
    block.append(body);
    sidebar.append(block);
    sections[key] = block;
    return block;
  }

  const upload = $('.upload-panel');
  const economy = $('#economyCard');
  const gallery = $('.gallery-panel');
  const metrics = $('.test-panel');
  const reset = $('#resetView');
  if (!studioMode) fold('overview', 'Your tree', [toolbar.firstElementChild], true);
  if (upload) fold('upload', 'Add a logo', [upload]);
  if (economy) fold('economy', 'Tree economics', [economy]);
  if (gallery) fold('gallery', 'Logos on the tree', [gallery]);
  if (!studioMode) {
    const help = node('div', 'wb-help');
    help.append(node('p', '', 'Drag to explore the tree. Zoom in to reveal product images and select a company name to open its showcase.'),
      node('p', '', 'In flight, steer the balloon, collect supplies and use Land to choose a branch.'));
    fold('help', 'Project & help', [help]);
    fold('stats', 'Statistics', [metrics, $('.tree-status'), $('.tree-help'), $('#diagStats')].filter(Boolean));
  }
  toolbar.hidden = true;

  const toggle = node('button', 'wb-side-toggle');
  toggle.type = 'button';
  toggle.setAttribute('aria-controls', sidebar.id);
  function sidebarOpen(open) {
    workspace.classList.toggle('wb-sidebar-closed', !open);
    sidebar.inert = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Collapse sidebar' : 'Expand sidebar');
    const mobileEditor = studioMode && matchMedia('(max-width: 800px)').matches;
    toggle.textContent = mobileEditor ? (open ? 'Close settings' : 'Edit widget') : (open ? '‹' : '›');
  }
  sidebarOpen(!matchMedia('(max-width: 800px)').matches);
  toggle.onclick = () => sidebarOpen(workspace.classList.contains('wb-sidebar-closed'));
  workspace.append(toggle);
  function reveal(key) {
    sidebarOpen(true);
    if (sections[key]) {
      sections[key].open = true;
      sections[key].scrollIntoView({ block: 'nearest' });
    } else if (studioMode) {
      const target=key==='stats'?$('.metrics')?.closest('details'):key==='upload'?'#mode':'#fine-settings';
      const details=typeof target==='string'?$(target)?.closest('details'):target;
      if(details)details.open=true;
      const field=key==='upload'?$('#mode'):key==='help'?$('#hints'):$('.metrics')?.closest('details')?.querySelector('summary');
      field?.focus({preventScroll:true});
    }
  }

  const header = node('header', 'wb-header');
  const brand = node('div', 'wb-brand');
  brand.innerHTML = '<img src="/account/brand-logo.png?v=2" alt="Logo Tree">';
  const tabs = node('nav', 'wb-tabs');
  tabs.setAttribute('aria-label', 'Command groups');
  const upperSearch = node('input', '');
  upperSearch.type = 'search';
  upperSearch.placeholder = 'Search Logo Tree';
  upperSearch.setAttribute('aria-label', 'Search Logo Tree');
  const upper = node('label', 'wb-header-search');
  upper.innerHTML = icon('search');
  upper.append(upperSearch);
  const collapsedSearch = node('div', 'wb-header-search wb-primary-search');
  collapsedSearch.innerHTML = icon('search');
  const accountLink=node('a','site-account-link');
  accountLink.href='/account/?open=login';
  accountLink.setAttribute('aria-label','Account');
  accountLink.title='Account';
  const accountFace=node('span','site-account-avatar');
  let accountAvatar=0,identity={};
  try{
    accountAvatar=Number.parseInt(localStorage.getItem('logotree.travelerOfficeAvatar.v1')||'0',10);
    if(!Number.isInteger(accountAvatar)||accountAvatar<0||accountAvatar>=30)accountAvatar=0;
    identity=JSON.parse(localStorage.getItem('logotree.identitySettings.homesPreview.v1')||'{}');
  }catch{}
  if(/^data:image\/(?:png|jpeg|webp);base64,/.test(identity.avatarData||'')){
    const face=node('img','site-account-avatar-image');face.alt='';face.src=identity.avatarData;accountFace.append(face);
  }else{
    accountFace.classList.add('site-account-avatar-sprite');
    accountFace.style.backgroundImage='url("/release-assets/flight-league-preview-20261213-homes/office-map-test/units/storyboards/traveler-office-avatars-30.png")';
    accountFace.style.backgroundPosition=`${(accountAvatar%6)*20}% ${Math.floor(accountAvatar/6)*25}%`;
  }
  accountFace.setAttribute('aria-hidden','true');
  accountLink.append(accountFace);
  header.append(brand, tabs, upper, collapsedSearch, accountLink);

  const ribbon = node('nav', 'wb-ribbon');
  ribbon.setAttribute('aria-label', 'Tree commands');
  const formula = node('div', 'wb-formula');
  const field = node('span', 'wb-namebox', 'Tree');
  const fx = node('span', 'wb-fx', 'ƒx');
  search.placeholder = 'Find a company';
  search.setAttribute('aria-label', 'Find a company');
  formula.append(field, fx, searchWrap);
  top.replaceWith(header, ribbon, formula);
  const ruler = node('div', 'wb-sheet-ruler');
  ruler.setAttribute('aria-hidden', 'true');
  workspace.prepend(ruler);
  const connection = top.querySelector('.top-status');

  upperSearch.addEventListener('input', () => {
    search.value = upperSearch.value;
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  upperSearch.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    event.preventDefault();
    search.focus({ preventScroll: true });
    search.dispatchEvent(new KeyboardEvent('keydown', { key: event.key, bubbles: true }));
  });
  search.addEventListener('input', () => { upperSearch.value = search.value; });

  const office = new URL('/game/office/', location.origin);
  function officeCommand(query = '') {
    const url = new URL(office);
    url.search = query;
    location.assign(url);
  }
  function flight() {
    if(studioMode){location.assign('/game/?flight=1');return;}
    const url = new URL(location.href);
    url.searchParams.set('flight', '1');
    location.assign(url);
  }
  function zoom(direction) {
    const canvas = $('#gameHost canvas');
    if (!canvas) return;
    const box = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: direction * 170, clientX: box.left + box.width / 2,
      clientY: box.top + box.height / 2, bubbles: true, cancelable: true }));
  }
  function studioZoom(direction) {
    const input=$('#zoom');
    if(!input)return;
    input.value=String(Math.max(Number(input.min),Math.min(Number(input.max),Number(input.value)+direction*10)));
    input.dispatchEvent(new Event('input',{bubbles:true}));
  }
  const commands = {
    upload: ['Upload', 'upload', () => { if(studioMode){reveal('upload');$('#image').click();}else{reveal('upload');$('#uploadBox').click();} }],
    add: ['Add', 'add', () => { if(studioMode){reveal('upload');$('#mode').focus({preventScroll:true});}else{reveal('upload');$('#logoName').focus({ preventScroll: true });} }],
    find: ['Find company', 'find', () => {if(studioMode)location.assign('/logotree.html');else search.focus();}],
    top: ['Tree top', 'top', () => {if(studioMode)window.scrollTo({top:0,behavior:'smooth'});else reset.click();}],
    zoom: ['Zoom', 'zoom', [['Zoom in', () => studioMode?studioZoom(1):zoom(-1)], ['Zoom out', () => studioMode?studioZoom(-1):zoom(1)], ['Tree top', () => studioMode?window.scrollTo({top:0,behavior:'smooth'}):reset.click()]]],
    grid: ['Grid', 'grid', button => { const hidden = document.body.classList.toggle('wb-grid-off'); button.setAttribute('aria-pressed', String(!hidden)); }],
    office: ['Office', 'office', () => officeCommand()],
    training: ['Training', 'training', () => officeCommand('training=1')],
    battle: ['Battle', 'battle', () => officeCommand('raid=choose')],
    flight: ['Flight', 'flight', flight],
    help: ['Help', 'info', () => reveal('help')],
    stats: ['Statistics', 'stats', () => reveal('stats')],
    economy: ['Economy', 'stats', () => reveal('economy')],
    gallery: ['Logos', 'find', () => studioMode?reveal('upload'):reveal('gallery')],
    side: ['Sidebar', 'side', () => toggle.click()]
  };
  const groupSets = {
    Home: [['Logos', 'upload', 'add'], ['Tree', 'find', 'top'], ['View', 'zoom', 'grid'], ['Game', 'office', 'training', 'battle']],
    Tree: [['Navigate', 'find', 'top'], ['View', 'zoom', 'grid', 'side'], ['Collection', 'gallery']],
    Game: [['Balloon', 'flight'], ['Office & raids', 'office', 'training', 'battle']],
    Data: [['Tree data', 'economy', 'stats', 'gallery']],
    Settings: [['Workspace', 'side', 'grid'], ['Support', 'help']]
  };
  ribbon.id = 'workbook-commands';
  let selectedTab;
  function collapseRibbon() {
    selectedTab = undefined;
    for (const child of tabs.children) child.setAttribute('aria-expanded', 'false');
    ribbon.hidden = true;
    formula.hidden = true;
    upper.hidden = true;
    collapsedSearch.hidden = false;
    collapsedSearch.append(searchWrap);
  }
  function selectTab(name) {
    if (selectedTab === name) { collapseRibbon(); return; }
    selectedTab = name;
    for (const child of tabs.children) child.setAttribute('aria-expanded', String(child.textContent === name));
    ribbon.hidden = false;
    formula.hidden = false;
    upper.hidden = false;
    collapsedSearch.hidden = true;
    formula.append(searchWrap);
    upperSearch.value = search.value;
    ribbon.replaceChildren();
    for (const [label, ...keys] of groupSets[name]) {
      const group = node('section', 'wb-group');
      group.setAttribute('aria-label', label);
      const row = node('div', 'wb-command-row');
      for (const key of keys) {
        const [title, symbol, action] = commands[key];
        const button = node('button', 'wb-command');
        button.type = 'button';
        button.innerHTML = icon(symbol);
        button.append(node('span', '', title));
        if (key === 'grid') button.setAttribute('aria-pressed', String(!document.body.classList.contains('wb-grid-off')));
        if (Array.isArray(action)) {
          const menu = node('details', 'wb-command-menu');
          const summary = node('summary', 'wb-command');
          summary.append(...button.childNodes);
          summary.lastElementChild.textContent += ' ▾';
          const options = node('div', 'wb-command-options');
          for (const [option, run] of action) {
            const item = node('button', '', option);
            item.type = 'button';
            item.onclick = () => { menu.open = false; run(); };
            options.append(item);
          }
          menu.append(summary, options);
          row.append(menu);
        } else {
          button.onclick = () => action(button);
          row.append(button);
        }
      }
      group.append(row, node('span', 'wb-group-label', label));
      ribbon.append(group);
    }
  }
  for (const name of Object.keys(groupSets)) {
    const tab = node('button', '', name);
    tab.type = 'button';
    tab.setAttribute('aria-controls', ribbon.id);
    tab.onclick = () => selectTab(name);
    tabs.append(tab);
  }
  collapseRibbon();

  const footer = node('footer', 'wb-book');
  const pages = node('nav', 'wb-pages');
  pages.setAttribute('aria-label', 'Workbook pages');
  for (const [name, action] of [
    ['Tree', () => studioMode?tree.scrollIntoView({block:'nearest',behavior:'smooth'}):tree.scrollIntoView({ block: 'nearest' })],
    ['Logos', () => studioMode?reveal('upload'):reveal('gallery')],
    ['Economics', () => studioMode?reveal('stats'):reveal('economy')],
    ['Statistics', () => reveal('stats')],
    ['Help', () => studioMode?reveal('help'):reveal('help')]
  ]) {
    const tab = node('button', '', name);
    tab.type = 'button';
    if (name === 'Tree') tab.setAttribute('aria-current', 'page');
    tab.onclick = () => {
      for (const other of pages.children) other.removeAttribute('aria-current');
      tab.setAttribute('aria-current', 'page');
      action();
    };
    pages.append(tab);
  }
  footer.append(pages);
  if (connection) footer.append(connection);
  workspace.after(footer);
  if(studioMode){
    $('#uploadBox').onclick=()=>$('#image').click();
    search.addEventListener('keydown',event=>{
      if(event.key==='Enter'&&search.value.trim()){
        event.preventDefault();
        location.assign('/logotree.html?query='+encodeURIComponent(search.value.trim()));
      }
    });
  }
}
