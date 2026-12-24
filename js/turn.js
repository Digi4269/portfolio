/* The turn on the Over page: the army frame goes from infrared to colour
   while you scroll it up the screen. The wipe follows the scroll both ways.

   Only transform and opacity change. The colour layer is a window that
   slides in from the right while its content slides the other way, so the
   picture itself stands still. Positions are measured on load and resize,
   never while scrolling.

   Without this script, or with reduced motion, the CSS keeps the still:
   the frame split down the middle, then on the left, now on the right. */

const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const fig = document.querySelector('[data-turn]');
const q = (s) => fig && fig.querySelector(s);
const now = q('.turn__layer--now');
const inner = q('.turn__inner');
const lineThen = q('.turn__layer--then .turn__line');
const lineNow = q('.turn__layer--now .turn__line');
const edge = q('.turn__edge');

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * (3 - 2 * t);

let raf = 0;
let on = false;
let mid = 0;      // middle of the frame, from the top of the page
let width = 0;
let vh = 0;
let last = -1;

function measure() {
  const r = fig.getBoundingClientRect();
  mid = r.top + window.scrollY + r.height / 2;
  width = r.width;
  vh = window.innerHeight;
  last = -1;
  request();
}

/* the wipe runs while the middle of the frame moves from 76% to 36% of the
   screen height: it starts when most of the frame is in view and is done
   before the frame leaves */
function update() {
  raf = 0;
  const p = smooth(clamp01((vh * 0.76 - (mid - window.scrollY)) / (vh * 0.4)));
  if (p === last) return;
  last = p;
  const x = Math.round((1 - p) * width);
  now.style.transform = `translate3d(${x}px, 0, 0)`;
  inner.style.transform = `translate3d(${-x}px, 0, 0)`;
  edge.style.transform = `translate3d(${x}px, 0, 0)`;
  edge.style.opacity = clamp01(Math.min(p, 1 - p) * 40);
  lineThen.style.opacity = clamp01((0.55 - p) * 4).toFixed(3);
  lineThen.style.transform = `translate3d(${(-28 * p).toFixed(1)}px, 0, 0)`;
  lineNow.style.opacity = clamp01((p - 0.5) * 4).toFixed(3);
  lineNow.style.transform = `translate3d(${(28 * (1 - p)).toFixed(1)}px, 0, 0)`;
}
const request = () => { if (!raf) raf = requestAnimationFrame(update); };

let ro = null;
function start() {
  if (on || !fig || reduce.matches) return;
  on = true;
  fig.classList.add('turn--live');
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', measure);
  if ('ResizeObserver' in window) { ro = new ResizeObserver(measure); ro.observe(document.body); }
  measure();
}
function stop() {
  if (!on) return;
  on = false;
  removeEventListener('scroll', request);
  removeEventListener('resize', measure);
  if (ro) ro.disconnect();
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  fig.classList.remove('turn--live');
  [now, inner, edge, lineThen, lineNow].forEach((el) => { el.style.transform = ''; el.style.opacity = ''; });
}

reduce.addEventListener?.('change', () => (reduce.matches ? stop() : start()));
start();
