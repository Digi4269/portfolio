/* Over page motion. Everything here is extra: the page is complete without
   it, and with reduced motion none of it runs.

   1. The statement under the intro lights up word by word while you scroll
      it into view (from 20% to full). Once lit, a word stays lit. The words
      are wrapped in place: screen readers still get one plain sentence.
   2. Verder: the photos come in as one pile and are laid out.
   3. The race clock runs from 5:00:00 to 3:56:30 in one go: fast at first,
      slower and slower, no stops.

   Scroll-linked parts change transform and opacity only, in one frame
   callback. Positions are measured on load and resize, never in the loop. */

const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const albumWide = matchMedia('(min-width: 881px)');
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * (3 - 2 * t);

/* ---------- 1 and 2: scroll-linked ---------- */

const statement = document.querySelector('[data-light-words]');
let words = [];
let litUpTo = 0;          // how far the statement has been lit (it only goes up)
let statementTop = 0;
let vh = 0;
let raf = 0;
let live = false;
let ro = null;

/* wrap every word of the statement in a span, inside the existing elements,
   so the key words stay what they are */
function splitWords(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  const out = [];
  for (const node of nodes) {
    const frag = document.createDocumentFragment();
    for (const part of node.textContent.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) { frag.append(part); continue; }
      const w = document.createElement('span');
      w.className = 'lw';
      w.textContent = part;
      frag.append(w);
      out.push(w);
    }
    node.replaceWith(frag);
  }
  return out;
}

function lightWords(top) {
  // lit from when its top passes 92% of the screen until its top reaches 30%
  const p = clamp01((vh * 0.92 - top) / (vh * 0.62));
  if (p <= litUpTo && litUpTo > 0) return;
  litUpTo = Math.max(litUpTo, p);
  const head = litUpTo * (words.length + 3);
  words.forEach((w, i) => { w.style.opacity = (0.2 + 0.8 * clamp01((head - i) / 3)).toFixed(3); });
}

/* offsetTop ignores transforms, so the drift never feeds back into itself */
function pageTop(el) {
  let y = 0;
  for (let n = el; n; n = n.offsetParent) y += n.offsetTop;
  return y;
}

/* ---------- 2: the pile of Verder ---------- */
const album = document.querySelector('[data-album]');
const TILT = [-3, 7, -6, 4, -8];
const prints = album ? [...album.querySelectorAll('.album__item')].map((el, i) => ({ el, cap: el.querySelector('figcaption'), tilt: TILT[i % TILT.length], dx: 0, dy: 0 })) : [];
let albumOn = false;
let albumTop = 0;
let laid = -1;
let laidGoal = 0;

function measureAlbum() {
  const on = live && prints.length > 0 && albumWide.matches;
  if (on !== albumOn) {
    albumOn = on;
    album.classList.toggle('is-live', on);
    laid = -1;
    if (!on) for (const p of prints) { p.el.style.transform = ''; p.cap.style.opacity = ''; }
  }
  if (!on) return;
  albumTop = pageTop(album);
  // the pile lies where the big photo ends up
  const cx = (el) => el.offsetLeft + el.offsetWidth / 2;
  const cy = (el) => el.offsetTop + el.offsetHeight / 2;
  const base = prints[0].el;
  for (const p of prints) { p.dx = cx(base) - cx(p.el); p.dy = cy(base) - cy(p.el); }
}
function drawAlbum() {
  prints.forEach((p, i) => {
    const q = smooth(clamp01((laid * 1.45 - (prints.length - 1 - i) * 0.1125)));
    const r = 1 - q;
    p.el.style.transform = r ? `translate3d(${(p.dx * r).toFixed(2)}px, ${(p.dy * r).toFixed(2)}px, 0) rotate(${(p.tilt * r).toFixed(3)}deg)` : '';
    p.cap.style.opacity = clamp01((q - 0.7) / 0.3).toFixed(3);
  });
}

/* ---------- the loop ---------- */

function measure() {
  vh = window.innerHeight;
  if (statement) statementTop = pageTop(statement);
  measureAlbum();
  fresh = true;
  request();
}

let fresh = true;          // after measuring: draw once, without gliding
let before = 0;
function update(now) {
  raf = 0;
  const dt = before ? Math.min(now - before, 50) : 16;
  const step = 1 - Math.exp(-dt / 110);
  let moving = false;
  const y = window.scrollY;
  if (words.length && litUpTo < 1) lightWords(statementTop - y);
  if (albumOn) {
    laidGoal = clamp01((vh * 0.72 - (albumTop - y)) / (vh * 0.6));
    const d = laidGoal - laid;
    if (laid < 0 || fresh) { laid = laid < 0 ? laidGoal : laid; drawAlbum(); }
    if (d && laid >= 0) {
      if (Math.abs(laidGoal - laid) < 0.0004) laid = laidGoal;
      else { laid += (laidGoal - laid) * step; moving = true; }
      drawAlbum();
    }
  }
  fresh = false;
  before = moving ? now : 0;
  if (moving) request();
}
const request = () => { if (!raf) raf = requestAnimationFrame(update); };
const onScroll = () => request();

function startLight() {
  if (live || reduce.matches) return;
  live = true;
  if (statement && !words.length) words = splitWords(statement);
  if (statement) statement.classList.add('is-lighting');
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', measure);
  if ('ResizeObserver' in window) { ro = new ResizeObserver(measure); ro.observe(document.body); }
  measure();
  // a statement already in view when the page opens is lit at once
  if (statement) lightWords(statementTop - window.scrollY);
}
function stopLight() {
  if (!live) return;
  live = false;
  removeEventListener('scroll', onScroll);
  removeEventListener('resize', measure);
  if (ro) ro.disconnect();
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  words.forEach((w) => { w.style.opacity = ''; });
  if (statement) statement.classList.remove('is-lighting');
  measureAlbum();
}

/* ---------- 3: the race clock ---------- */

const CLOCK_MS = 3600;
const parseTime = (s) => String(s).trim().split(':').map(Number).reduce((a, n) => a * 60 + n, 0);
const pad = (n) => String(n).padStart(2, '0');
const formatTime = (s) => `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;

/* The real time stays in the HTML for screen readers. Each character gets a
   cell of its own with a fixed width, and only cells that change are
   written, so nothing around a digit can move. */
function setupClock(el) {
  const final = el.textContent.trim();
  const from = parseTime(el.dataset.from);
  const to = parseTime(final);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;

  const sr = document.createElement('span');
  sr.className = 'visually-hidden';
  sr.textContent = final;
  const face = document.createElement('span');
  face.className = 'clock__face';
  face.setAttribute('aria-hidden', 'true');
  const cells = [...final].map((ch) => {
    const cell = document.createElement('span');
    cell.className = ch === ':' ? 'clock__colon' : 'clock__digit';
    const text = document.createTextNode(ch);
    cell.append(text);
    face.append(cell);
    return text;
  });
  el.replaceChildren(sr, face);

  const show = (txt) => {
    for (let i = 0; i < cells.length; i++) if (cells[i].data !== txt[i]) cells[i].data = txt[i];
  };
  // data-clock-ms: another length, at an even pace instead of fast to slow
  const ms = Number(el.dataset.clockMs) || CLOCK_MS;
  const even = Boolean(el.dataset.clockMs);
  const tell = (p) => el.dispatchEvent(new CustomEvent('race', { detail: p }));   // js/routekaart.js
  show(formatTime(from));
  tell(0);

  let state = 'waiting';
  let id = 0;
  let onEnd = null;
  const finish = () => {
    if (state === 'done') return;
    state = 'done';
    cancelAnimationFrame(id);
    show(final);
    tell(1);
    if (onEnd) onEnd();
  };
  const play = () => {
    if (state !== 'waiting') return;
    state = 'running';
    let prev = 0;
    let ran = 0;
    const tick = (now) => {
      // a late frame counts for 34 ms at most: the clock waits, it never jumps
      if (prev) ran += Math.min(now - prev, 34);
      prev = now;
      const t = ran / ms;
      if (t >= 1) { finish(); return; }
      // steep at the start, flat at the finish
      const left = even ? 1 - (t + smooth(t)) / 2 : (1 - t) ** 3;
      tell(1 - left);
      show(formatTime(Math.round(to + (from - to) * left)));
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
  };
  return { play, finish, ended: (fn) => { onEnd = fn; } };
}

function startClock() {
  const el = document.querySelector('[data-clock]');
  if (!el || reduce.matches || !('IntersectionObserver' in window)) return;
  const clock = setupClock(el);
  if (!clock) return;

  // the photo next to it is decoded first, so that work never lands in the run
  const photo = document.querySelector('.race__photo img, .race__map img');
  const decoded = () => Promise.race([
    photo ? photo.decode().catch(() => {}) : Promise.resolve(),
    new Promise((r) => setTimeout(r, 700)),
  ]);
  // with a map the run starts once half the map is in view
  const map = document.querySelector('[data-route]');
  const enough = map ? 0.5 : 0.95;
  const obs = new IntersectionObserver((entries) => {
    const en = entries[entries.length - 1];
    if (en.isIntersecting && en.intersectionRatio >= enough) {
      obs.disconnect();
      decoded().then(clock.play);
    } else if (!en.isIntersecting && en.boundingClientRect.bottom <= 0) {
      obs.disconnect();               // scrolled past at speed: show the real time
      clock.finish();
    }
  }, { threshold: [0, enough], rootMargin: '0px 0px -12% 0px' });
  obs.observe(map || el);
  reduce.addEventListener?.('change', () => { if (reduce.matches) { obs.disconnect(); clock.finish(); } });
}

reduce.addEventListener?.('change', () => (reduce.matches ? stopLight() : startLight()));
startLight();
startClock();
