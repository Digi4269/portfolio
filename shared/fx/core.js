// Cinema fx core: one rAF loop for every effect, a scroll bus and helpers.
// The loop sleeps as soon as nothing moves, so an idle page does no main-thread work.

const doc = document.documentElement;
const reduceMq = matchMedia('(prefers-reduced-motion: reduce)');

export const state = {
  y: scrollY,  // scroll position (smoothed when Lenis runs)
  vy: 0,  // scroll velocity in px per 60fps frame
  vw: innerWidth,
  vh: innerHeight,
  reduced: reduceMq.matches,
  hidden: document.hidden,
};

const frameSubs = new Set();
const scrollSubs = new Set();
const measures = new Set();
let scroller = null;  // Lenis instance, set by smooth.js
let raf = 0, last = 0, dirty = true, remeasure = true;

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
/** sine in-out: the move starts and stops like a heavy crane */
export const ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t));
export const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const dpr = (max = 2) => Math.min(Math.max(devicePixelRatio || 1, 1), max);
export const num = (el, name, d) => { const v = parseFloat(el.getAttribute(name)); return Number.isFinite(v) ? v : d; };
export const pair = (el, name, d) => {
  const v = (el.getAttribute(name) || '').split(',').map(parseFloat);
  return v.length === 2 && v.every(Number.isFinite) ? v : d;
};
/** '#E06A26' -> [r, g, b] in 0..1 */
export const hex = (v, d) => {
  const m = /^#?([0-9a-f]{6})$/i.exec((v || '').trim());
  return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255) : d;
};
/** weak GPU, few cores, little memory or Save-Data: skip the expensive layers */
export const lowPower = () =>
  (navigator.hardwareConcurrency || 8) < 4 || (navigator.deviceMemory || 8) < 4 || !!navigator.connection?.saveData;

export function wake() {
  if (!raf && !state.hidden) raf = requestAnimationFrame(tick);
}

function tick(now) {
  raf = 0;
  const dt = last ? Math.min(now - last, 66) : 16.7;
  last = now;
  if (scroller) scroller.raf(now);
  if (remeasure) {  // reads first, writes after: no thrash
    remeasure = false;
    state.vw = innerWidth; state.vh = innerHeight;
    measures.forEach((m) => m());
    dirty = true;
  }
  const y = scroller ? scroller.scroll : scrollY;
  const moved = y !== state.y;
  state.vy = moved ? (y - state.y) * (16.7 / dt) : state.vy * 0.85;
  if (Math.abs(state.vy) < 0.01) state.vy = 0;
  state.y = y;
  if (moved || dirty) { dirty = false; scrollSubs.forEach((f) => f(state)); }
  frameSubs.forEach((f) => f(state, dt, now));
  if (frameSubs.size || moved || state.vy || scroller?.isScrolling) wake();
  else last = 0;
}

/** called every frame while the scroll position changes (and once on subscribe) */
export function onScroll(fn) { scrollSubs.add(fn); dirty = true; wake(); return () => scrollSubs.delete(fn); }
/** called every frame; subscribe only while visible, the loop runs as long as anyone listens */
export function onFrame(fn) { frameSubs.add(fn); wake(); return () => frameSubs.delete(fn); }
export const invalidate = () => { remeasure = true; wake(); };

/** cache an element's document position; refreshed on resize/layout change, never per frame */
export function track(el) {
  const m = { top: 0, h: 0, w: 0 };
  const read = () => { const r = el.getBoundingClientRect(); m.top = r.top + scrollY; m.h = r.height; m.w = r.width; };
  read();
  measures.add(read);
  m.off = () => measures.delete(read);
  return m;
}
/** 0..1 while a pinned (taller than viewport) track scrolls past */
export const pinned = (m, y = state.y) => clamp((y - m.top) / Math.max(1, m.h - state.vh));
/** 0..1 from "top edge enters at the bottom" to "bottom edge leaves at the top" */
export const cover = (m, y = state.y) => clamp((y - m.top + state.vh) / (m.h + state.vh));

/** turn a host into a tall scroll track with a sticky full-viewport stage */
export function pin(host, length) {
  let stage = host.querySelector(':scope > [data-stage]');
  const made = !stage;
  if (made) {
    stage = document.createElement('div');
    stage.setAttribute('data-stage', '');
    stage.append(...host.childNodes);
    host.append(stage);
  }
  host.classList.add('fx-pin');
  if (length) host.style.setProperty('--fx-length', length);
  return {
    stage,
    undo() {
      host.classList.remove('fx-pin');
      host.style.removeProperty('--fx-length');
      if (made) { host.append(...stage.childNodes); stage.remove(); }
    },
  };
}

// Shared IntersectionObservers: scroll-linked effects get a 20% margin (in place before they show);
// continuous animators pass tight = true and run only while really on screen.
const ios = {};
export function watch(el, fn, tight = false) {
  const o = (ios[+tight] ||= { seen: new Map() });
  o.io ||= new IntersectionObserver((es) => es.forEach((e) => o.seen.get(e.target)?.forEach((f) => f(tight ? e.intersectionRatio >= 0.01 : e.isIntersecting))),
    tight ? { threshold: 0.01 } : { rootMargin: '20% 0px' });
  if (!o.seen.has(el)) { o.seen.set(el, new Set()); o.io.observe(el); }
  o.seen.get(el).add(fn);
  return () => { const s = o.seen.get(el); s?.delete(fn); if (s && !s.size) { o.seen.delete(el); o.io.unobserve(el); } };
}

/** register an effect: auto-init on its selector, returns { init(root), destroy(root) } */
const defs = [];
export function define(selector, setup) {
  const live = new Map();
  const init = (scope = document) => {
    const els = [...scope.querySelectorAll(selector)];
    if (scope.matches?.(selector)) els.unshift(scope);
    els.forEach((el) => { if (!live.has(el)) live.set(el, setup(el) || (() => {})); });
  };
  const destroy = (scope) => {
    live.forEach((off, el) => { if (!scope || scope === el || scope.contains(el)) { off(); live.delete(el); } });
  };
  defs.push({ init, destroy });
  if (!doc.hasAttribute('data-fx-manual')) ready(() => init());
  return { init, destroy };
}
const ready = (f) => (document.readyState === 'loading' ? addEventListener('DOMContentLoaded', f, { once: true }) : f());

export function setScroller(s) {
  scroller = s;
  s?.on('virtual-scroll', wake);
  wake();
}
export const getScroller = () => scroller;

addEventListener('scroll', wake, { passive: true });
addEventListener('resize', invalidate);
addEventListener('load', invalidate);
new ResizeObserver(invalidate).observe(doc);
document.addEventListener('visibilitychange', () => {
  state.hidden = document.hidden;
  if (state.hidden) { cancelAnimationFrame(raf); raf = 0; last = 0; } else wake();
});
reduceMq.addEventListener('change', () => {
  state.reduced = reduceMq.matches;
  [...defs].reverse().forEach((d) => d.destroy());
  defs.forEach((d) => d.init());
});
