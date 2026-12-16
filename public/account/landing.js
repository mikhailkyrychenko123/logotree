const gameFrame = document.querySelector('#guest-game');
const gameFrameStatus = document.querySelector('#game-frame-status');
const frameWrap = document.querySelector('.game-frame-wrap');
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
  gameFrame.focus({preventScroll: true});
  frameWrap.classList.add('is-focused');
  window.setTimeout(() => frameWrap.classList.remove('is-focused'), 1200);
}

document.querySelector('#play-guest').addEventListener('click', focusGuestGame);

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
    title: 'Turn Real Logos<br>into a <em>Living<br>Game World</em>',
    copy: 'Identify companies from real product photos, expand your logo tree, grow your fleet, and build your brand empire — one logo at a time.'
  },
  {
    title: 'Explore the <em>World<br>Behind Every Logo</em>',
    copy: 'Zoom into product photo mosaics, discover familiar brands, and see how the branches of the Logo Tree connect.'
  },
  {
    title: 'Build Your Fleet.<br><em>Grow Your Reach.</em>',
    copy: 'Take a balloon flight, collect supplies, choose a branch, and make a place for your brand on the tree.'
  },
  {
    title: 'Every Product Photo<br>Can Become <em>Art</em>',
    copy: 'Create mosaics, text artwork, 3D product spheres and interactive shopping experiences for your own site.'
  }
];
let activeSlide = 0;

function selectSlide(index) {
  activeSlide = (index + slides.length) % slides.length;
  document.querySelector('#hero-title').innerHTML = slides[activeSlide].title;
  document.querySelector('.hero-description').textContent = slides[activeSlide].copy;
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
    const startupComplete = !initialOverlay || initialOverlay.classList.contains('hidden');
    if (catalogLoaded && startupComplete) reveal();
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
