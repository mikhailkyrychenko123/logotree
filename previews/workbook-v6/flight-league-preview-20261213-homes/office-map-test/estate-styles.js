export const estateStyles = [
  { name: 'Summer Grove', office: '48217-summer', row: 0, tint: 'transparent' },
  { name: 'Autumn Lodge', office: '73104-autumn', row: 1, tint: '#a8642638' },
  { name: 'Fallout Refuge', office: '25863-fallout', row: 2, tint: '#89724644' },
  { name: 'Industrial Works', office: '94612-industrial', row: 2, tint: '#637b7640' },
  { name: 'Spring Garden', office: '37085-spring', row: 1, tint: '#b8739830' },
  { name: 'Winter Estate', office: '61549-winter', row: 0, tint: '#b9d9ed68' },
  { name: 'Lunar Observatory', office: '80231-lunar', row: 2, tint: '#687cba61' }
].map((style, id) => ({
  ...style,
  id,
  officeMap: 'office-map-' + style.office + '.jpg',
  battleMap: ['river-approach-a', 'garden-court-b', 'stone-plaza-c'][style.row]
}));

export function estateStyle(id) {
  return estateStyles[Number(id)] || estateStyles[0];
}

export function treehouseStyle(record) {
  try {
    const style = JSON.parse(record)?.style;
    return Number.isInteger(style) && estateStyles[style] ? style : undefined;
  } catch {
    return undefined;
  }
}

export function chooseFirstEstate() {
  const existing = document.querySelector('.estate-choice-dialog[open]');
  if (existing) return Promise.resolve(null);
  if (!document.querySelector('link[data-estate-choice]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('./estate-choice.css', import.meta.url);
    link.dataset.estateChoice = '';
    document.head.append(link);
  }
  const dialog = document.createElement('dialog');
  dialog.className = 'estate-choice-dialog';
  dialog.setAttribute('aria-labelledby', 'estate-choice-title');
  dialog.innerHTML = `
    <header><h2 id="estate-choice-title">Choose your first home</h2>
      <button class="estate-choice-close" type="button" aria-label="Close">×</button></header>
    <div class="estate-choice-body">
      <div class="estate-choice-options" aria-label="House styles"></div>
      <h3 class="estate-choice-name"></h3>
      <div class="estate-choice-previews">
        <figure><div class="estate-choice-house"></div><figcaption>House</figcaption></figure>
        <figure><img class="estate-choice-office" alt=""><figcaption>Office map</figcaption></figure>
        <figure><div class="estate-choice-battle"></div><figcaption>Battle map</figcaption></figure>
      </div>
    </div>
    <footer><button class="estate-choice-build" type="button">Build this home</button></footer>`;
  const options = dialog.querySelector('.estate-choice-options');
  const house = dialog.querySelector('.estate-choice-house');
  const office = dialog.querySelector('.estate-choice-office');
  const battle = dialog.querySelector('.estate-choice-battle');
  const art = new URL('./house-map-review/assets/', import.meta.url);
  house.style.backgroundImage = `url("${new URL('estate-thumbnails-3x3.jpg', art)}")`;
  battle.style.backgroundImage = `url("${new URL('./battle/battle-maps-concept.png', import.meta.url)}")`;
  let selected = null;
  const buttons = estateStyles.map(style => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = style.name;
    button.onclick = () => select(style);
    options.append(button);
    return button;
  });
  function select(style) {
    selected = style;
    buttons.forEach((button, id) => button.setAttribute('aria-pressed', String(id === style.id)));
    dialog.querySelector('.estate-choice-name').textContent = style.name;
    house.style.backgroundPosition = `${(style.id % 3) * 50}% ${Math.floor(style.id / 3) * 50}%`;
    office.src = new URL(style.officeMap, art);
    battle.style.backgroundPosition = `center ${style.row * 50}%`;
    battle.style.backgroundColor = style.tint;
  }
  select(estateStyles[0]);
  dialog.querySelector('.estate-choice-close').onclick = () => dialog.close();
  dialog.querySelector('.estate-choice-build').onclick = () => dialog.close('build');
  return new Promise(resolve => {
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(dialog.returnValue === 'build' ? selected.id : null);
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
  });
}
