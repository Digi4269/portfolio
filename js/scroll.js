/* Links to a place on the same page scroll there instead of jumping. The way
   there takes longer when it is far, and the reader's own scrolling, a tap or
   a key stops it at once. With reduced motion, and for the skip link, the
   browser jumps as usual. */

const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const ease = (t) => (t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
const px = (v) => parseFloat(v) || 0;
const STOP = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
let cancel = null;

function goalOf(el) {
  const room = px(getComputedStyle(document.documentElement).scrollPaddingTop) + px(getComputedStyle(el).scrollMarginTop);
  const y = el.getBoundingClientRect().top + scrollY - room;
  return Math.max(0, Math.min(y, document.documentElement.scrollHeight - innerHeight));
}

function focusOn(el) {
  if (el === document.documentElement) el = document.body;   // the Tab key starts at the top again
  const own = el.hasAttribute('tabindex');
  if (!own) el.setAttribute('tabindex', '-1');
  el.style.outline = 'none';                 // a whole section needs no focus ring
  el.focus({ preventScroll: true });
  el.addEventListener('blur', () => { el.style.outline = ''; if (!own) el.removeAttribute('tabindex'); }, { once: true });
}

function glide(el) {
  cancel?.();
  const from = scrollY, dist = Math.abs(goalOf(el) - from);
  const ms = Math.min(1500, 450 + Math.sqrt(dist) * 11);
  let raf = 0, last = 0, t = 0;
  const end = () => {
    cancelAnimationFrame(raf);
    for (const n of STOP) removeEventListener(n, end, true);
    cancel = null;
  };
  const step = (now) => {
    // a frame that comes late counts as a short one, so a hitch never turns into a jump
    t = Math.min(1, t + (last ? Math.min(34, now - last) : 0) / ms);
    last = now;
    // the goal is measured again each frame: pictures that load on the way may move it
    scrollTo({ top: from + (goalOf(el) - from) * ease(t), behavior: 'instant' });
    if (t < 1) { raf = requestAnimationFrame(step); return; }
    end();
    focusOn(el);
  };
  for (const n of STOP) addEventListener(n, end, { capture: true, passive: true });
  cancel = end;
  raf = requestAnimationFrame(step);
}

document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || reduce.matches) return;
  const a = e.target.closest?.('a[href*="#"]');
  if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
  if (a.origin !== location.origin || a.pathname !== location.pathname || a.search !== location.search) return;
  const id = decodeURIComponent(a.hash.slice(1));
  if (!id || id === 'main') return;
  const el = document.getElementById(id) || (id === 'top' ? document.documentElement : null);
  if (!el) return;
  e.preventDefault();
  if (a.hash !== location.hash) history.pushState(null, '', a.hash);
  glide(el);
});
