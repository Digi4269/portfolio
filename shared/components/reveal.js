/* ==========================================================================
   reveal.js — reveal-on-scroll, once.

   <figure data-reveal>…</figure>                 up (default)
   <figure data-reveal="fade|clip|scale">…</figure>
   <li data-reveal style="--i:2">…</li>           stagger: --i × 70 ms

   No-motion-first: content is visible unless this script runs AND the
   visitor allows motion. Only then does it set html.js-motion, which is the
   one class that lets reveal.css hide elements before they enter.
   Elements already on screen when the script runs are shown at once if the
   page has painted (no flash); if nothing has painted yet they animate in.

   Exports init(root). Auto-initialises on import. No dependencies.
   ========================================================================== */

const SEEN = new WeakSet();
const reduceMQ = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: true, addEventListener() {} };

let io = null;

function show(el) {
  el.classList.add('is-in');
  el.dispatchEvent(new CustomEvent('reveal:in', { bubbles: true }));
}

function hasPainted() {
  try {
    return performance.getEntriesByType('paint').length > 0;
  } catch (_) {
    return true;
  }
}

function observer() {
  if (io) return io;
  io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      io.unobserve(en.target);
      show(en.target);
    }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
  return io;
}

export function init(root = document) {
  const scope = root && root.querySelectorAll ? root : document;
  const els = [...scope.querySelectorAll('[data-reveal]')];
  if (scope !== document && scope.matches && scope.matches('[data-reveal]')) els.unshift(scope);
  const motion = !reduceMQ.matches && typeof IntersectionObserver === 'function';
  if (!motion) {
    for (const el of els) if (!SEEN.has(el)) { SEEN.add(el); el.classList.add('is-in'); }
    return els;
  }
  const painted = hasPainted();
  const vh = window.innerHeight || document.documentElement.clientHeight;
  for (const el of els) {
    if (SEEN.has(el)) continue;
    SEEN.add(el);
    if (painted) {
      const r = el.getBoundingClientRect();
      if (r.top < vh && r.bottom > 0) { el.classList.add('is-in'); continue; }   // already seen: no flash
    }
    observer().observe(el);
  }
  // set last, in the same task: elements on screen got .is-in first, so nothing visible disappears
  document.documentElement.classList.add('js-motion');
  return els;
}

// if the visitor switches reduced motion on while the page is open, show everything
reduceMQ.addEventListener?.('change', () => {
  if (!reduceMQ.matches) return;
  document.documentElement.classList.remove('js-motion');
  document.querySelectorAll('[data-reveal]').forEach((el) => el.classList.add('is-in'));
  if (io) { io.disconnect(); io = null; }
});

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => init(), { once: true });
  else init();
}
