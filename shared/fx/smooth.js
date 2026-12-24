// Smooth scroll: <html data-smooth>. Lenis, calm and heavy, driven by the loop in core.js.
// Native scroll on touch devices and for reduced motion.
import Lenis from '../vendor/lenis/lenis.mjs?v=7e36e30f';
import { define, setScroller, getScroller, state, num, wake } from './core.js?v=7e36e30f';

export { onScroll, onFrame, state } from './core.js?v=7e36e30f';

const touch = () => matchMedia('(hover: none) and (pointer: coarse)').matches;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** scroll to an element, selector or y position; works with or without Lenis */
export function scrollTo(target, { offset = 0, immediate = false } = {}) {
  const lenis = getScroller();
  const el = typeof target === 'string' ? document.querySelector(target) : target;
  if (lenis) {
    lenis.scrollTo(el || target, { offset, immediate, duration: 1.6, easing: easeInOut, onComplete: () => focus(el) });
    wake();
  } else if (el?.getBoundingClientRect) {
    const y = el.getBoundingClientRect().top + scrollY + offset;
    window.scrollTo({ top: y, behavior: state.reduced || immediate ? 'auto' : 'smooth' });
    focus(el);
  } else if (typeof target === 'number') window.scrollTo(0, target);
}

function focus(el) {
  if (!(el instanceof HTMLElement) || el.contains(document.activeElement)) return;
  if (!el.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
}

export const { init, destroy } = define('[data-smooth]', (host) => {
  if (state.reduced || touch() || getScroller()) return;
  const offset = num(host, 'data-smooth-offset', 0);
  const lenis = new Lenis({
    lerp: num(host, 'data-smooth-lerp', 0.085),  // heavy but not floaty
    wheelMultiplier: 0.9,
    smoothWheel: true,
    syncTouch: false,
    anchors: false,  // handled below, so focus and history are right
    autoRaf: false,
  });
  setScroller(lenis);

  const onClick = (e) => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.('a[href*="#"]');
    if (!a || a.origin !== location.origin || a.pathname !== location.pathname || a.hash.length < 2) return;
    const el = document.getElementById(decodeURIComponent(a.hash.slice(1)));
    if (!el) return;
    e.preventDefault();
    history.pushState(null, '', a.hash);
    scrollTo(el, { offset: -offset });
  };
  document.addEventListener('click', onClick);

  return () => {
    document.removeEventListener('click', onClick);
    setScroller(null);
    lenis.destroy();
  };
});
