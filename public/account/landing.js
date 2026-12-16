const gameFrame = document.querySelector('#guest-game');
const gameFrameStatus = document.querySelector('#game-frame-status');
const frameWrap = document.querySelector('.game-frame-wrap');
const heroPanel = document.querySelector('.hero-panel');
let heroSlideImage = document.querySelector('#hero-slide-image');
const heroSlideBackdrop = document.querySelector('#hero-slide-backdrop');
const heroTitle = document.querySelector('#hero-title');
const heroDescription = document.querySelector('.hero-description');
const playButton = document.querySelector('#play-guest');
const playLabel = document.querySelector('#play-label');
const loaderTreeSheet = document.querySelector('#loader-tree-sheet');
const menuButton = document.querySelector('#mobile-menu-open');
const mobileMenu = document.querySelector('#mobile-menu');
const mobileSearch = document.querySelector('#mobile-search');
let loaderTreeFrame = 0;
let loaderTreeFrameRequest = 0;
let loaderTreeLastFrameAt = 0;

function animateLoaderTree(timestamp) {
  if (gameFrameStatus.classList.contains('is-hidden')) {
    loaderTreeFrameRequest = 0;
    return;
  }
  if (!loaderTreeLastFrameAt) loaderTreeLastFrameAt = timestamp;
  if (timestamp - loaderTreeLastFrameAt >= 90) {
    loaderTreeFrame = (loaderTreeFrame + 1) % 70;
    loaderTreeLastFrameAt = timestamp;
    loaderTreeSheet.setAttribute('x', String(107 - (loaderTreeFrame % 10) * 200));
    loaderTreeSheet.setAttribute('y', String(40 - Math.floor(loaderTreeFrame / 10) * 200));
  }
  loaderTreeFrameRequest = window.requestAnimationFrame(animateLoaderTree);
}

function startLoaderTreeAnimation() {
  if (!loaderTreeSheet || loaderTreeFrameRequest || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  loaderTreeLastFrameAt = 0;
  loaderTreeFrameRequest = window.requestAnimationFrame(animateLoaderTree);
}

startLoaderTreeAnimation();

function focusGuestGame() {
  const slide = slides[activeSlide];
  if (slide.href !== 'guest') {
    window.location.assign(slide.href);
    return;
  }
  gameFrame.focus({preventScroll: true});
  frameWrap.classList.add('is-focused');
  window.setTimeout(() => frameWrap.classList.remove('is-focused'), 1200);
}

playButton.addEventListener('click', focusGuestGame);

menuButton.addEventListener('click', () => {
  const open = menuButton.getAttribute('aria-expanded') !== 'true';
  menuButton.setAttribute('aria-expanded', String(open));
  menuButton.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  mobileMenu.hidden = !open;
  mobileSearch.hidden = true;
});

document.querySelector('#mobile-search-open').addEventListener('click', () => {
  mobileMenu.hidden = true;
  menuButton.setAttribute('aria-expanded', 'false');
  mobileSearch.hidden = !mobileSearch.hidden;
  if (!mobileSearch.hidden) mobileSearch.querySelector('input').focus({preventScroll: true});
});

mobileMenu.addEventListener('click', event => {
  if (event.target.closest('a')) {
    mobileMenu.hidden = true;
    menuButton.setAttribute('aria-expanded', 'false');
  }
});

const slides = [
  {
    image: '/account/landing-slide-01.jpg',
    imageCopy: false,
    href: 'guest',
    button: 'Play Now for Free',
    buttonLabel: 'Play the free guest game',
    title: 'Turn Real Logos<br>into a <em>Living<br>Game World</em>',
    copy: 'Identify companies from real product photos, expand your logo tree, grow your fleet, and build your brand empire — one logo at a time.'
  },
  {
    image: '/account/landing-slide-02.jpg',
    imageCopy: true,
    href: '/free-for-your-site/',
    button: 'Explore Free for Your Site',
    buttonLabel: 'Explore Free for Your Site',
    cta: {x:.022,y:.73,w:.336,h:.10},
    title: 'Turn Product Feeds<br>Into <em>Play</em>',
    copy: 'Build shoppable art and game-ready brand worlds from the products you already sell.'
  },
  {
    image: '/account/landing-slide-03.jpg',
    imageCopy: true,
    href: '/logotree.html',
    button: 'Explore the Tree',
    buttonLabel: 'Explore the Logo Tree',
    cta: {x:.02,y:.475,w:.20,h:.08},
    title: 'Every Logo Opens<br>a <em>New Branch</em>',
    copy: 'Explore real brands, climb the tree, and grow your place in a living game world.'
  },
  {
    image: '/account/landing-slide-04.jpg',
    imageCopy: true,
    href: '/game/?flight=1',
    button: 'Enter the Winter World',
    buttonLabel: 'Enter the Winter World',
    cta: {x:.018,y:.577,w:.258,h:.096},
    title: 'Make Winter a<br>Season <em>to Play</em>',
    copy: 'Bring your brand into a bright winter game world and turn every visit into a discovery.'
  }
];
let activeSlide = 0;

function positionArtButton(slide) {
  if (!slide.imageCopy || window.matchMedia('(max-width: 760px)').matches || !heroSlideImage.naturalWidth) {
    for (const property of ['--art-cta-left','--art-cta-top','--art-cta-width','--art-cta-height']) playButton.style.removeProperty(property);
    return;
  }
  const bounds = heroPanel.getBoundingClientRect();
  const scale = Math.min(bounds.width / heroSlideImage.naturalWidth, bounds.height / heroSlideImage.naturalHeight);
  const imageWidth = heroSlideImage.naturalWidth * scale;
  const imageHeight = heroSlideImage.naturalHeight * scale;
  const imageLeft = (bounds.width - imageWidth) / 2;
  const imageTop = (bounds.height - imageHeight) / 2;
  playButton.style.setProperty('--art-cta-left', `${imageLeft + imageWidth * slide.cta.x}px`);
  playButton.style.setProperty('--art-cta-top', `${imageTop + imageHeight * slide.cta.y}px`);
  playButton.style.setProperty('--art-cta-width', `${imageWidth * slide.cta.w}px`);
  playButton.style.setProperty('--art-cta-height', `${imageHeight * slide.cta.h}px`);
}

let pendingSlide = 0;
async function selectSlide(index) {
  const next = (index + slides.length) % slides.length;
  const slide = slides[next];
  const request = ++pendingSlide;
  if (heroSlideImage.getAttribute('src') !== slide.image) {
    const image = heroSlideImage.cloneNode(false);
    image.src = slide.image;
    try {
      await image.decode();
    } catch {
      return;
    }
    if (request !== pendingSlide) return;
    heroSlideImage.replaceWith(image);
    heroSlideImage = image;
  }
  activeSlide = next;
  autoplayOffset = 1;
  const bakedCopy = slide.imageCopy && !window.matchMedia('(max-width: 760px)').matches;
  heroTitle.innerHTML = slide.title;
  heroDescription.textContent = slide.copy;
  playLabel.textContent = slide.button;
  playButton.setAttribute('aria-label', slide.buttonLabel);
  playButton.classList.toggle('image-cta', bakedCopy);
  heroPanel.dataset.artCopy = String(bakedCopy);
  heroPanel.dataset.activeImage = slide.image;
  positionArtButton(slide);
  document.querySelectorAll('.slide-dot').forEach((dot, dotIndex) => {
    const active = dotIndex === activeSlide;
    dot.classList.toggle('is-active', active);
    dot.toggleAttribute('aria-current', active);
  });
}

document.querySelectorAll('.slide-dot').forEach(button => {
  button.addEventListener('click', () => selectSlide(Number(button.dataset.slide)));
});
document.querySelector('#slide-prev').addEventListener('click', () => selectSlide(activeSlide - 1));
document.querySelector('#slide-next').addEventListener('click', () => selectSlide(activeSlide + 1));
window.addEventListener('resize', () => selectSlide(activeSlide));
heroSlideImage.addEventListener('load', () => positionArtButton(slides[activeSlide]));
let autoplayOffset = 1;
function nextAvailableSlide() {
  return activeSlide + autoplayOffset++;
}
selectSlide(0);
if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  window.setInterval(() => {
    if (!document.hidden && !heroPanel.matches(':hover') && !playButton.matches(':focus')) {
      selectSlide(nextAvailableSlide());
    }
  }, 7200);
}

function adaptGameFrame() {
  try {
    gameFrameStatus.classList.remove('is-hidden');
    startLoaderTreeAnimation();
    const frameDocument = gameFrame.contentDocument;
    if (!frameDocument?.head || !frameDocument.body) return;
    if (!frameDocument.querySelector('#landing-guest-frame-style')) {
      const style = frameDocument.createElement('style');
      style.id = 'landing-guest-frame-style';
      style.textContent = `
        html,body{width:100%!important;height:100%!important;min-width:0!important;min-height:0!important;margin:0!important;padding:0!important;overflow:hidden!important;background:#fff!important}
        body{display:block!important}
        .wb-header,.wb-ribbon,.wb-formula,.wb-sheet-ruler,.wb-book,.wb-save-progress,.topbar,.sidebar,.tree-toolbar,.tree-status,.tree-help,#diagStats{display:none!important}
        body>main.workspace{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;min-height:0!important;margin:0!important;padding:0!important;display:block!important;overflow:hidden!important}
        .tree-panel{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;min-height:0!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;box-shadow:none!important;overflow:hidden!important}
        #gameHost,.game-host{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;min-height:0!important;margin:0!important;padding:0!important}
        #gameHost canvas,.game-host canvas{width:100%!important;height:100%!important;display:block!important;touch-action:none!important}
      `;
      frameDocument.head.append(style);
    }
    gameFrame.contentWindow.dispatchEvent(new Event('resize'));
    window.setTimeout(() => gameFrame.contentWindow.dispatchEvent(new Event('resize')), 100);
    waitForGameReady(frameDocument);
  } catch {
    document.querySelector('#loader-title').textContent = 'Open the full game to begin your flight';
    document.querySelector('#loader-detail').textContent = 'The embedded game could not finish starting here.';
  }
}

let readyTimer;
let readyTimeout;
let readinessObserver;
function waitForGameReady(frameDocument) {
  const reveal = () => {
    if (readinessObserver) readinessObserver.disconnect();
    window.clearInterval(readyTimer);
    window.clearTimeout(readyTimeout);
    document.querySelector('#loader-title').textContent = 'Your tree is ready';
    document.querySelector('#loader-detail').textContent = 'Welcome aboard. Find a branch and start exploring.';
    window.setTimeout(() => gameFrameStatus.classList.add('is-hidden'), 420);
  };
  const check = () => {
    const connection = frameDocument.querySelector('#connectionText')?.textContent || '';
    const catalogLoaded = connection.includes('Catalog connected');
    const initialOverlay = frameDocument.querySelector('#loadingOverlay');
    const startupComplete = !initialOverlay || initialOverlay.matches('.hidden, .ready');
    if (initialOverlay?.classList.contains('ready') || (catalogLoaded && startupComplete)) reveal();
  };
  if (readinessObserver) readinessObserver.disconnect();
  readinessObserver = new MutationObserver(check);
  readinessObserver.observe(frameDocument.body, {subtree: true, childList: true, attributes: true, characterData: true});
  window.clearInterval(readyTimer);
  readyTimer = window.setInterval(check, 250);
  window.clearTimeout(readyTimeout);
  readyTimeout = window.setTimeout(() => {
    if (gameFrameStatus.classList.contains('is-hidden')) return;
    document.querySelector('#loader-title').textContent = 'The tree is taking a little longer';
    document.querySelector('#loader-detail').textContent = 'We are still connecting the product catalog. You can open the full game below.';
  }, 18000);
  check();
}

gameFrame.addEventListener('load', adaptGameFrame);
window.addEventListener('resize', () => gameFrame.contentWindow?.dispatchEvent(new Event('resize')));
if (gameFrame.contentDocument?.readyState === 'complete') adaptGameFrame();
