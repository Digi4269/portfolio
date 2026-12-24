/* a-bediening: small page glue. Components live in shared/components. */

import './menu.js?v=7e36e30f';
import './header.js?v=7e36e30f';
import './scroll.js?v=7e36e30f';

const reduce = matchMedia('(prefers-reduced-motion: reduce)');

/* "Pak mijn kaartje": on the first scroll down the photo card tips from left
   to right with a small wiggle and stays that way. Back at the top it resets.
   On a short screen it waits until the card is in view. */
function initHeroCard() {
  const card = document.querySelector('.hero__card');
  if (!card) return;
  let queued = false;
  const update = () => {
    queued = false;
    if (scrollY <= 2) { card.classList.remove('is-om'); return; }
    if (scrollY < 12 || card.classList.contains('is-om')) return;
    const r = card.getBoundingClientRect();
    if (r.top > 60 && r.bottom < innerHeight) card.classList.add('is-om');
  };
  addEventListener('scroll', () => {
    if (!queued) { queued = true; requestAnimationFrame(update); }
  }, { passive: true });
  addEventListener('pageshow', (e) => {
    if (e.persisted) card.classList.remove('is-om');
  });
}

/* Videos marked data-inview-play: muted autoplay while on screen, but only
   on a large screen with a mouse, without Save-Data and without a request
   for less motion. Everywhere else the poster stays, with the controls. */
const bigPointer = matchMedia('(hover: hover) and (min-width: 900px)');
const mayAutoplay = () =>
  bigPointer.matches && !reduce.matches && !(navigator.connection && navigator.connection.saveData === true);

function initVideos() {
  const vids = document.querySelectorAll('video[data-inview-play]');
  if (!vids.length || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const v = e.target;
      if (e.isIntersecting && e.intersectionRatio >= 0.6) {
        if (!mayAutoplay() || v.dataset.userPaused === '1' || v.ended) continue;
        v.muted = true;
        v.play().catch(() => {});
      } else if (!v.paused) {
        v.dataset.autoPaused = '1';
        v.pause();
      }
    }
  }, { threshold: [0, 0.6] });
  vids.forEach((v) => {
    v.addEventListener('pause', () => {
      if (v.dataset.autoPaused === '1') { v.dataset.autoPaused = ''; return; }
      if (!v.ended && document.visibilityState === 'visible') v.dataset.userPaused = '1';
    });
    v.addEventListener('play', () => { v.dataset.userPaused = ''; });
    io.observe(v);
  });
}

/* Page-to-page morph (cross-document view transitions, CSS in
   shared/components/transitions.css and css/motion.css). A case hero always
   carries its own name. The matching picture on the page you leave, or on
   the page you come back to, gets that name only for this one transition,
   so no other picture on the page flies across the screen. */
const slugOf = (url) => {
  const m = new URL(url, location.href).pathname.match(/\/werk\/([a-z0-9-]+)\/?(?:index\.html)?$/);
  return m ? m[1] : null;
};
const vtTarget = (url) => {
  const slug = url && slugOf(url);
  return slug ? document.querySelector(`[data-vt="vt-${slug}"]`) : null;
};
/* leaving through the Werk menu: its own object flies, and the stage folds up */
const vtFromMenu = (url) => {
  const slug = url && slugOf(url);
  return slug ? document.querySelector(`.menu.is-open [data-menu-vt="vt-${slug}"]`) : null;
};
const nameFor = (el, vt, name = el.dataset.vt) => {
  el.style.viewTransitionName = name;
  vt.finished.finally(() => { el.style.viewTransitionName = ''; });
};
function initMorph() {
  window.addEventListener('pageswap', (e) => {
    if (!e.viewTransition || !e.activation) return;
    const url = e.activation.entry && e.activation.entry.url;
    const obj = vtFromMenu(url);
    if (obj) {
      nameFor(obj, e.viewTransition, obj.dataset.menuVt);
      nameFor(obj.closest('.menu'), e.viewTransition, 'menu-stage');
      try { sessionStorage.setItem('vt-from-menu', '1'); } catch { /* private mode: the default morph */ }
      return;
    }
    const el = vtTarget(url);
    if (el) nameFor(el, e.viewTransition);
  });
  window.addEventListener('pagereveal', (e) => {
    // the menu object has another shape than the hero it turns into (css/menu.css)
    let fromMenu = false;
    try { fromMenu = sessionStorage.getItem('vt-from-menu') === '1'; sessionStorage.removeItem('vt-from-menu'); } catch { /* idem */ }
    if (fromMenu && e.viewTransition) {
      document.documentElement.classList.add('vt-from-menu');
      e.viewTransition.finished.finally(() => document.documentElement.classList.remove('vt-from-menu'));
    }
    const from = window.navigation && navigation.activation && navigation.activation.from;
    if (!e.viewTransition || !from) return;
    const el = vtTarget(from.url);
    if (el) nameFor(el, e.viewTransition);
  });
}

/* The pictures further down wait until the page itself is there (loading="lazy").
   Then they come in ahead of the reader, a few at a time and the phones first:
   an empty phone is a black screen. Not for somebody who saves data. */
function initAhead() {
  if (navigator.connection && navigator.connection.saveData) return;
  const inPhone = (img) => !!img.closest('.iphone__screen');
  const start = () => {
    const wait = [...document.querySelectorAll('img[loading="lazy"]')]
      .filter((img) => !(img.complete && img.naturalWidth) && img.getClientRects().length)
      .sort((a, b) => inPhone(b) - inPhone(a));
    const next = () => {
      const img = wait.shift();
      if (!img) return;
      if (img.complete && img.naturalWidth) { next(); return; }
      img.addEventListener('load', next, { once: true });
      img.addEventListener('error', next, { once: true });
      img.loading = 'eager';
    };
    for (let i = 0; i < 4; i++) next();
  };
  const soon = () => (window.requestIdleCallback ? requestIdleCallback(start, { timeout: 600 }) : setTimeout(start, 200));
  if (document.readyState === 'complete') soon();
  else addEventListener('load', soon, { once: true });
}

initMorph();
initHeroCard();
initAhead();
initVideos();
