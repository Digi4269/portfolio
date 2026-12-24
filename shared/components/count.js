/* ==========================================================================
   count.js — a number that runs to its value once, when it comes into view.

   <span class="count" data-count data-count-from="0" data-count-to="73480"
         data-count-format="number" data-count-duration="2000">73.480</span>

   <span class="count" data-count data-count-from="5:00:00" data-count-to="3:56:30"
         data-count-format="time" data-count-duration="2400">3:56:30</span>

   - The final value is in the HTML. Without JS, with reduced motion, for
     screen readers and in print, that is what you get.
   - With motion allowed, the element gets a visually hidden copy of the real
     value (what screen readers read) and an aria-hidden box with the moving
     digits. An invisible copy of the final value sits in the same box, so the
     box has its final width from the start: nothing around it moves.
   - Runs once, when about half of the element is in view. Fast start, long
     slow finish (cubic ease-out: the last 12.5% of the distance takes half
     the time).
   - Formats: "number" (nl-NL grouping, 73.480) and "time" (h:mm:ss, from and
     to written as "5:00:00").

   Exports init(root). Auto-initialises on import. No dependencies. Needs no
   CSS file: the few structural rules are added once, by this module.
   ========================================================================== */

const SEEN = new WeakSet();
const reduceMQ = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: true, addEventListener() {} };

const CSS = `
.count__box{display:inline-grid;font-variant-numeric:tabular-nums lining-nums;-webkit-user-select:none;user-select:none}
.count__ghost,.count__live{grid-area:1/1;white-space:nowrap}
.count__ghost{visibility:hidden}
.count__sr{position:absolute!important;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}
@media print{.count__live{visibility:hidden}.count__ghost{visibility:visible}}
`;

function addStyle() {
  if (document.querySelector('style[data-count-style]')) return;
  const st = document.createElement('style');
  st.setAttribute('data-count-style', '');
  st.textContent = CSS;
  document.head.appendChild(st);
}

/* ---------- parsing and formatting ---------- */

// "73480", "73.480" (nl grouping), "1234,5" → number
function parseNumber(s) {
  if (s == null) return NaN;
  let t = String(s).trim().replace(/\s|\u00a0/g, '');
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(',', '.');
  return Number(t);
}

// "5:00:00" → 18000, "56:30" → 3390, "42" → 42
function parseTime(s) {
  if (s == null) return NaN;
  const parts = String(s).trim().split(':').map(Number);
  if (!parts.length || parts.some((n) => !Number.isFinite(n))) return NaN;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

const pad = (n) => String(n).padStart(2, '0');
function formatTime(sec) {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

function formatter(el) {
  if ((el.dataset.countFormat || 'number') === 'time') {
    return { parse: parseTime, format: formatTime, fallbackFrom: 0 };
  }
  const nf = new Intl.NumberFormat(el.dataset.countLocale || 'nl-NL', { maximumFractionDigits: 0, useGrouping: true });
  return { parse: parseNumber, format: (n) => nf.format(Math.round(n)), fallbackFrom: 0 };
}

/* fast start, long slow finish */
const ease = (t) => 1 - Math.pow(1 - t, 3);

/* ---------- one counter ---------- */

function setup(el) {
  const final = el.textContent.trim();
  const fmt = formatter(el);
  const to = fmt.parse(el.dataset.countTo != null ? el.dataset.countTo : final);
  let from = fmt.parse(el.dataset.countFrom);
  if (!Number.isFinite(from)) from = fmt.fallbackFrom;
  const duration = Math.max(0, Number(el.dataset.countDuration) || 1600);
  if (!Number.isFinite(to)) return null;

  const sr = document.createElement('span');
  sr.className = 'count__sr';
  sr.textContent = final;
  const box = document.createElement('span');
  box.className = 'count__box';
  box.setAttribute('aria-hidden', 'true');
  const ghost = document.createElement('span');
  ghost.className = 'count__ghost';
  ghost.textContent = final;
  const live = document.createElement('span');
  live.className = 'count__live';
  box.append(ghost, live);
  el.replaceChildren(sr, box);

  let shown = '';
  const show = (text) => { if (text !== shown) { shown = text; live.textContent = text; } };
  show(fmt.format(from));

  let raf = 0;
  let state = 'waiting';
  const finish = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    show(final);
    if (state !== 'done') {
      state = 'done';
      el.dataset.countState = 'done';
      el.dispatchEvent(new CustomEvent('count:end', { bubbles: true }));
    }
  };
  const play = () => {
    if (state !== 'waiting') return;
    if (reduceMQ.matches || duration === 0) { finish(); return; }
    state = 'running';
    el.dataset.countState = 'running';
    el.dispatchEvent(new CustomEvent('count:start', { bubbles: true }));
    let t0 = 0;
    const tick = (now) => {
      if (!t0) t0 = now;
      const t = Math.min(1, (now - t0) / duration);
      if (t >= 1) { finish(); return; }
      show(fmt.format(from + (to - from) * ease(t)));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  };
  const api = { play, finish, get state() { return state; } };
  el.dataset.countState = 'waiting';
  return api;
}

/* ---------- observer ---------- */

let io = null;
function observer() {
  if (io) return io;
  io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) {
        // scrolled past it without stopping: show the value, so it is right when you look back
        if (en.boundingClientRect.bottom <= 0) {
          io.unobserve(en.target);
          en.target.count && en.target.count.finish();
        }
        continue;
      }
      const vh = en.rootBounds ? en.rootBounds.height : innerHeight;
      // about half of it in view; for something taller than the screen, half a screen of it
      const enough = en.intersectionRatio >= 0.5 || en.intersectionRect.height >= vh * 0.5;
      if (!enough) continue;
      io.unobserve(en.target);
      en.target.count && en.target.count.play();
    }
  }, { threshold: [0, 0.25, 0.5, 0.75, 1] });
  return io;
}

export function init(root = document) {
  const scope = root && root.querySelectorAll ? root : document;
  const els = [...scope.querySelectorAll('[data-count]')];
  if (scope !== document && scope.matches && scope.matches('[data-count]')) els.unshift(scope);
  const fresh = els.filter((el) => !SEEN.has(el));
  fresh.forEach((el) => SEEN.add(el));
  // reduced motion or no observer: leave the static value in the HTML alone
  if (reduceMQ.matches || typeof IntersectionObserver !== 'function' || !fresh.length) return [];
  addStyle();
  const made = [];
  for (const el of fresh) {
    const api = setup(el);
    if (!api) continue;
    el.count = api;
    observer().observe(el);
    made.push(api);
  }
  return made;
}

// if the visitor asks for less motion while the page is open: show the final values
reduceMQ.addEventListener?.('change', () => {
  if (!reduceMQ.matches) return;
  document.querySelectorAll('[data-count]').forEach((el) => el.count && el.count.finish());
  if (io) { io.disconnect(); io = null; }
});

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => init(), { once: true });
  else init();
}
