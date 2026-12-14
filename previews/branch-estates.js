import { mountOfficePatrol } from './office-patrol.js';

const office = '/phaser2/flight-league-preview-20261213-homes/office-map-test/';
const art = office + 'house-map-review/assets/';
const sprites = office + 'units/storyboards/';
const maps = ['48217-summer', '73104-autumn', '25863-fallout', '94612-industrial', '37085-spring', '61549-winter', '80231-lunar'];

function saved(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; }
  catch { return fallback; }
}

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function hash(text) {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619) >>> 0;
  return value;
}

function homeId(owner, home) {
  return home.publicId || 10000 + hash(owner.nickname + ':' + home.id) % 90000;
}

function tile(file, index, columns, rows, className) {
  const node = make('span', className);
  node.style.backgroundImage = 'url("' + file + '")';
  node.style.backgroundSize = (columns * 100) + '% ' + (rows * 100) + '%';
  node.style.backgroundPosition = ((index % columns) * 100 / (columns - 1)) + '% ' +
    (Math.floor(index / columns) * 100 / (rows - 1)) + '%';
  node.ariaHidden = 'true';
  return node;
}

export function portrait(owner) {
  const frame = make('span', 'branch-portrait');
  if (/^data:image\/(?:png|jpeg|webp);base64,/.test(owner.avatarData || '')) {
    const image = make('img', '');
    image.src = owner.avatarData;
    image.alt = '';
    Object.assign(image.style, { width: '100%', height: '100%', objectFit: 'cover' });
    frame.append(image);
    return frame;
  }
  frame.append(tile(sprites + 'traveler-office-avatars-30.png', owner.avatar, 6, 5, 'branch-face'));
  frame.append(make('span', 'branch-portrait-balloon', '🎈'));
  return frame;
}

function estateTile(home, plan = false) {
  return tile(art + (plan ? 'estate-plans-3x3.jpg' : 'estate-thumbnails-3x3.jpg'), home.style, 3, 3, 'branch-estate-art');
}

export function occupiedBranchNumbers(limit) {
  const numbers = [];
  let number = 0;
  while (number < limit) {
    number += 4 + hash('preview-branch-' + number) % 4;
    if (number <= limit) numbers.push(number);
  }
  return numbers;
}

export function ownersOnBranch(branch) {
  const agents = window.LOGOTREE_LEAGUE_DATA?.agents ?? [];
  const index = occupiedBranchNumbers(branch).indexOf(branch);
  const owners = [];
  const raid = saved('logotree.officeRaidState.v1', {});
  const captured = new Map((raid.homes || []).filter(home => home.id.startsWith('conquered-')).map(home => [String(home.publicId), home]));
  const playerHomes = [];
  if (index >= 0 && agents.length) {
    const count = Math.min(agents.length, 1 + hash('residents-' + branch) % 3);
    for (let i = 0; i < count; i++) {
      const owner = agents[(index * 3 + i) % agents.length];
      const home = owner.homes[index % owner.homes.length];
      const conquered = captured.get(String(homeId(owner, home)));
      if (conquered) playerHomes.push({ ...home, ...conquered, own: true, mines: conquered.mine, nets: conquered.net,
        raiders: (Number(raid.advocates) || 0) + (Number(raid.analysts) || 0) });
      else owners.push({ ...owner, homes: [home] });
    }
  }
  const home = saved('logotree.treehouseBuilt.v1', null);
  if (home?.number === branch) {
    const publicId = saved('logotree.playerEstateId.v1', 0);
    if (publicId) {
      const defense = raid.homes?.find(item => item.id === 'player-office');
      playerHomes.unshift({ publicId, style: saved('logotree.playerEstateStyle.v1', 0),
        raiders: (Number(raid.advocates) || 0) + (Number(raid.analysts) || 0),
        mines: defense?.mine ?? raid.mine ?? 0, nets: defense?.net ?? raid.net ?? 0, own: true });
    }
  }
  if (playerHomes.length) owners.unshift({
    nickname: saved('logotree.identitySettings.homesPreview.v1', {}).nickname || 'Your Traveler',
    avatar: saved('logotree.travelerOfficeAvatar.v1', 0), avatarData: saved('logotree.identitySettings.homesPreview.v1', {}).avatarData, homes: playerHomes
  });
  return owners.sort((first, second) => first.nickname.localeCompare(second.nickname));
}

function feature(name, count, file) {
  const item = make('article', 'branch-feature');
  const sprite = make('span', 'branch-sprite');
  sprite.style.backgroundImage = 'url("' + sprites + file + '")';
  sprite.ariaHidden = 'true';
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    sprite.animate(Array.from({ length: 31 }, (_, frame) => {
      const index = frame % 30;
      return { backgroundPosition: (index % 6) * 20 + '% ' + Math.floor(index / 6) * 25 + '%',
        easing: 'steps(1, end)' };
    }), { duration: 3800, iterations: Infinity });
  }
  item.append(sprite, make('strong', '', name), make('small', '', count));
  return item;
}

function raidAction(owner, home, options) {
  const actions = make('div', 'branch-raid-action');
  const button = make('button', '', '⚔ Attack');
  const state = saved('logotree.officeRaidState.v1', {});
  const count = value => Math.max(0, Math.floor(Number(value) || 0));
  const advocates = count(state.advocates);
  const analysts = count(state.analysts);
  button.disabled = Boolean(home.own || owner.isPlayer) || !(options.canAttack?.() ?? (advocates + analysts > 0));
  button.title = (home.own || owner.isPlayer) ? 'This is your estate' : button.disabled ? 'Train an Advocate or Case Analyst in the Office' : '';
  button.onclick = () => options.onAttack ? options.onAttack(home, owner) : openRaidOverlay(button, homeId(owner, home));
  actions.append(button);
  if (button.disabled) actions.append(make('small', '', button.title));
  return actions;
}

function openRaidOverlay(button, estateId) {
  if (document.querySelector('.branch-raid-dialog[open]')) return;
  const estate = button.closest('dialog');
  const dialog = make('dialog', 'branch-raid-dialog');
  dialog.setAttribute('aria-label', 'Office raid');
  const frame = make('iframe', 'branch-raid-frame');
  frame.title = 'Office raid';
  const target = new URL(office + 'index.html', location.origin);
  target.searchParams.set('overlayRaid', estateId);
  const loading = make('div', 'branch-raid-loading');
  const status = make('span', '', 'Preparing raid…');
  status.setAttribute('role', 'status');
  const close = make('button', '', 'Cancel');
  close.type = 'button';
  close.onclick = () => dialog.close();
  loading.append(status, close);
  dialog.append(frame, loading);

  const animations = estate?.getAnimations({ subtree: true }).filter(item => item.playState === 'running') || [];
  if (estate) estate.dataset.patrolPaused = 'true';
  for (const animation of animations) animation.pause();
  const listener = event => {
    if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
    if (event.data?.type === 'estate-raid-ready') loading.hidden = true;
    if (event.data?.type === 'estate-raid-close') dialog.close();
    if (event.data?.type === 'estate-raid-unavailable') status.textContent = 'Raid unavailable. Check your raid team.';
  };
  window.addEventListener('message', listener);
  dialog.addEventListener('close', () => {
    window.removeEventListener('message', listener);
    if (estate) delete estate.dataset.patrolPaused;
    for (const animation of animations) if (animation.playState === 'paused') animation.play();
    dialog.remove();
    try {
      const state = saved('logotree.officeRaidState.v1', {});
      button.disabled = !(Number(state.advocates) + Number(state.analysts) > 0) ||
        (state.homes || []).some(home => String(home.publicId) === String(estateId));
      if (!button.disabled) button.focus({ preventScroll: true });
    } catch { /* Leave returning focus to the browser. */ }
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
  frame.src = target.href;
}

export function showEstateDetails(owner, home, options = {}) {
  return showBranchEstates(null, { ...options, owner, home });
}

export function showBranchEstates(branch, options = {}) {
  if ((!options.home && !Number.isInteger(branch)) || document.querySelector('.branch-estates-dialog[open]')) return;
  const dialog = make('dialog', 'branch-estates-dialog');
  dialog.setAttribute('aria-labelledby', 'branch-estates-title');
  const header = make('header', 'branch-estates-header');
  const title = make('h2', '', 'Branch ' + branch);
  title.id = 'branch-estates-title';
  const back = make('button', '', '← Branch ' + branch);
  const close = make('button', '', '×');
  close.setAttribute('aria-label', options.home ? 'Close estate' : 'Close branch');
  header.append(title, back, close);
  const body = make('div', 'branch-estates-body');
  let stopPatrol;
  dialog.append(header, body);
  document.body.append(dialog);
  close.onclick = () => dialog.close();
  dialog.addEventListener('close', () => { stopPatrol?.(); dialog.remove(); }, { once: true });
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  const owners = options.owner ? [options.owner] : ownersOnBranch(branch);

  function list() {
    stopPatrol?.();
    stopPatrol = undefined;
    title.textContent = 'Branch ' + branch;
    back.hidden = true;
    body.replaceChildren();
    if (!owners.length) body.append(make('p', '', 'There are no estates on this branch yet.'));
    for (const owner of owners) {
      const row = make('article', 'branch-owner');
      const info = make('div', '');
      const homes = make('div', 'branch-homes');
      for (const home of owner.homes) {
        const button = make('button', 'branch-home');
        button.append(estateTile(home), make('span', '', '#' + homeId(owner, home)));
        button.onclick = () => detail(owner, home);
        homes.append(button);
      }
      info.append(make('h3', '', owner.nickname), homes);
      row.append(portrait(owner), info);
      body.append(row);
    }
  }

  function detail(owner, home) {
    title.textContent = 'Estate · #' + homeId(owner, home);
    back.hidden = Boolean(options.home);
    const layout = make('div', 'branch-estate-layout');
    const info = make('section', 'branch-estate-info');
    const images = make('div', 'branch-estate-images');
    for (const [caption, plan] of [['Exterior', false], ['Estate plan', true]]) {
      const figure = make('figure', '');
      figure.append(estateTile(home, plan), make('figcaption', '', caption));
      images.append(figure);
    }
    const stats = make('div', 'branch-estate-stats');
    if (home.strength) stats.append(make('span', '', 'Strength ' + home.strength));
    stats.append(make('span', '', 'Raid team · ' + home.raiders));
    const features = make('div', 'branch-features');
    features.append(
      feature('Laser mine', home.mines ? 'Installed ×' + home.mines : 'Not installed', 'laser-mine-strip-30f.png'),
      feature('Capture net', home.nets ? 'Installed ×' + home.nets : 'Not installed', 'capture-net-strip-30f.png'),
      feature('Raid crew', home.raiders + ' units', 'trial-advocate-30f.png')
    );
    info.append(make('h3', '', owner.nickname), images, stats, features, raidAction(owner, home, options));
    const mapFrame = make('div', 'estate-patrol-map');
    const map = make('img', 'branch-office-map');
    map.src = art + 'office-map-' + maps[home.style] + '.jpg';
    map.alt = 'Office map for estate #' + homeId(owner, home);
    mapFrame.append(map);
    layout.append(info, mapFrame);
    body.replaceChildren(layout);
    stopPatrol = mountOfficePatrol(mapFrame, new URL(office, location.origin),
      options.roster ?? (home.own ? saved('logotree.estatePatrolRoster.v1', undefined) : undefined));
    body.scrollTop = 0;
  }
  back.onclick = list;
  if (options.home) detail(options.owner, options.home);
  else list();
  dialog.showModal();
}

export function showSupplyPickup(layer, kind) {
  layer.querySelector('.branch-pickup')?.remove();
  const icons = { leaf: '🍃', coin: '●', crystal: '✦' };
  const toast = make('div', 'branch-pickup', '+1 ' + (icons[kind] || '') + '  ' + kind);
  toast.setAttribute('role', 'status');
  layer.append(toast);
  const frames = [{ opacity: 0, transform: 'translateY(7px)' }, { opacity: 1, offset: .18 },
    { opacity: 1, offset: .65 }, { opacity: 0, transform: 'translateY(-16px)' }];
  const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1250;
  toast.animate(frames, { duration }).finished.then(() => toast.remove(), () => toast.remove());
}

export function showOwnedOffices() {
  if (document.querySelector('.branch-owned-dialog[open]')) return;
  const state = saved('logotree.officeRaidState.v1', {});
  const homes = state.homes?.length ? state.homes : [{
    id: 'player-office', publicId: saved('logotree.playerEstateId.v1', '—'),
    style: saved('logotree.playerEstateStyle.v1', 0), guards: state.homeGuards || 0,
    mine: state.mine || 0, net: state.net || 0
  }];
  const dialog = make('dialog', 'branch-estates-dialog branch-owned-dialog');
  dialog.setAttribute('aria-label', 'Your offices');
  const header = make('header', 'branch-estates-header');
  const close = make('button', '', '×');
  close.setAttribute('aria-label', 'Close offices');
  close.onclick = () => dialog.close();
  header.append(make('h2', '', 'Your offices'), close);
  const body = make('div', 'branch-estates-body');
  body.append(make('p', 'branch-owned-army', 'Shared raid team · ' +
    (Number(state.advocates) || 0) + ' Advocates · ' + (Number(state.analysts) || 0) + ' Analysts'));
  const cards = homes.map(home => {
    const button = make('button', 'branch-owned-office');
    const copy = make('span', '');
    copy.append(make('strong', '', 'Estate #' + home.publicId),
      make('small', '', (home.guards || 0) + ' guards · ' + (home.mine || 0) + ' laser mines · ' + (home.net || 0) + ' capture nets'));
    button.append(estateTile(home), copy);
    button.onclick = () => {
      const target = new URL(office + 'index.html', location.origin);
      if (home.id.startsWith('conquered-')) target.searchParams.set('estate', home.id.slice('conquered-'.length));
      location.assign(target.href);
    };
    return button;
  });
  const list = make('div', 'branch-owned-list');
  body.append(list);
  const pageSize = 2;
  const pageCount = Math.ceil(cards.length / pageSize);
  let page = 0;
  const pager = make('nav', 'branch-owned-pager');
  pager.setAttribute('aria-label', 'Office pages');
  const previous = make('button', '', '‹');
  const next = make('button', '', '›');
  previous.setAttribute('aria-label', 'Previous offices');
  next.setAttribute('aria-label', 'Next offices');
  const count = make('span', '');
  count.setAttribute('aria-live', 'polite');
  function renderPage() {
    const offset = page * pageSize;
    list.replaceChildren(...cards.slice(offset, offset + pageSize));
    count.textContent = (page + 1) + ' / ' + pageCount;
    previous.disabled = page === 0;
    next.disabled = page === pageCount - 1;
  }
  previous.onclick = () => { page--; renderPage(); if (previous.disabled) next.focus(); };
  next.onclick = () => { page++; renderPage(); if (next.disabled) previous.focus(); };
  if (pageCount > 1) {
    pager.append(previous, count, next);
    body.append(pager);
  }
  renderPage();
  dialog.append(header, body);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
}
