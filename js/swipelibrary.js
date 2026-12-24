/* SwipeLibrary case page (ab-gloed).

   The sorter, in chapter "Eén foto tegelijk": a library of 48 photos is
   cleaned up while you scroll. One photo at a time lifts out of the library,
   tilts the way it is swiped (up to 15 degrees in the app, a little less
   here) and lands on its pile: left in the Prullenbak, right at Bewaard.
   The counters follow what has landed. Scroll back and it all goes back.

   The HTML is the end state: every photo already lies on its pile, the
   counters show 12 / 0 / 36. Without JS and with reduced motion that is
   what you get. Only transforms move, so nothing shifts the layout. */

const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (t) => 1 - (1 - t) ** 3;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function setupSorter(root) {
  const stage = root.querySelector('.sorter__stage');
  const runway = root.querySelector('.sorter__runway');
  const libSlots = [...root.querySelectorAll('.sorter__grid--lib > li')];
  const tiles = [...root.querySelectorAll('.sorter__tile')]
    .map((el) => ({
      el,
      k: Number(el.dataset.k),
      dir: el.closest('.sorter__grid--trash') ? -1 : 1,
      dx: 0, dy: 0, t: -1,
    }))
    .sort((a, b) => a.k - b.k);
  const N = tiles.length;
  if (!stage || N === 0 || libSlots.length < N) return;

  const out = {};
  for (const el of root.querySelectorAll('[data-sorter-num]')) out[el.dataset.sorterNum] = el;
  const finals = {};
  for (const key in out) finals[key] = out[key].textContent;
  const shown = {};
  const setNum = (key, v) => {
    if (out[key] && shown[key] !== v) { out[key].textContent = String(v); shown[key] = v; }
  };

  let size = 0;
  let pin = 0;
  let active = false;
  let frame = 0;

  // where each photo sat in the library, measured from where it lies now
  const measure = () => {
    root.style.setProperty('--sorter-h', `${stage.offsetHeight}px`);
    pin = parseFloat(getComputedStyle(stage).top) || 0;
    const slotRects = libSlots.map((li) => li.getBoundingClientRect());
    size = slotRects[0].width;
    for (const tile of tiles) {
      const home = slotRects[tile.k];
      const pile = tile.el.parentElement.getBoundingClientRect();
      tile.dx = home.left + home.width / 2 - (pile.left + pile.width / 2);
      tile.dy = home.top + home.height / 2 - (pile.top + pile.height / 2);
      tile.t = -1; // force a redraw
    }
  };

  // 0 when the stage settles on screen, 1 when it leaves
  const progress = () => {
    const run = runway ? runway.offsetHeight : 0;
    if (run > 40) {
      return clamp01((pin - root.getBoundingClientRect().top) / run);
    }
    // no runway (an older browser): play it while the stage passes by
    const r = stage.getBoundingClientRect();
    return clamp01((innerHeight * 0.75 - r.top) / (innerHeight * 0.65));
  };

  // When each photo moves, as a share of the scroll. The first four go one
  // by one, slowly enough to follow a single swipe. Then the rhythm is
  // there and the rest goes in a stream, the way it feels in the app.
  const SLOW = 4;
  const timing = tiles.map((_, i) => (i < SLOW
    ? { s: i * 0.085, w: 0.11 }
    : { s: 0.3 + ((i - SLOW) / (N - 1 - SLOW)) * 0.58, w: 0.12 }));
  const LIFT = 0.28; // the first part of a move: picked up, before the swipe

  const place = (tile, t) => {
    if (t === tile.t) return;
    tile.t = t;
    const { el, dx, dy, dir } = tile;
    if (t <= 0) {
      el.style.transform = `translate(${dx}px, ${dy}px)`;
      el.classList.remove('is-up');
      return;
    }
    if (t >= 1) {
      el.style.transform = '';
      el.classList.remove('is-up');
      return;
    }
    const a = easeOut(clamp01(t / LIFT));
    const b = easeInOut(clamp01((t - LIFT) / (1 - LIFT)));
    // picked up: a little higher and bigger, leaning towards its side
    const lx = dx;
    const ly = dy - 0.16 * size * a;
    // then swiped: an arc that first goes sideways, the way the thumb moves
    const cx = dx + dir * 1.4 * size;
    const cy = dy - 0.9 * size;
    const u = 1 - b;
    const x = u * u * lx + 2 * u * b * cx;
    const y = u * u * ly + 2 * u * b * cy;
    const rot = dir * (5 * a * u + 12 * Math.sin(Math.PI * b));
    const s = 1 + 0.2 * a * u;
    el.style.transform = `translate(${x}px, ${y}px) rotate(${rot}deg) scale(${s})`;
    el.classList.add('is-up');
  };

  const render = () => {
    frame = 0;
    const p = progress();
    const q = clamp01((p - 0.05) / 0.85); // a short still beat at both ends
    let left = 0;
    let trash = 0;
    let keep = 0;
    for (let i = 0; i < N; i++) {
      const tile = tiles[i];
      const t = clamp01((q - timing[i].s) / timing[i].w);
      place(tile, t);
      if (t <= 0) left++;
      else if (t >= 1) { if (tile.dir < 0) trash++; else keep++; }
    }
    setNum('lib', left);
    setNum('trash', trash);
    setNum('keep', keep);
  };

  const schedule = () => { if (!frame) frame = requestAnimationFrame(render); };

  const start = () => {
    if (active) return;
    active = true;
    root.classList.add('is-playing');
    measure();
    render();
    addEventListener('scroll', schedule, { passive: true });
  };

  const stop = () => {
    if (!active) return;
    active = false;
    removeEventListener('scroll', schedule);
    cancelAnimationFrame(frame);
    frame = 0;
    root.classList.remove('is-playing');
    for (const tile of tiles) { tile.el.style.transform = ''; tile.el.classList.remove('is-up'); tile.t = -1; }
    for (const key in finals) { out[key].textContent = finals[key]; delete shown[key]; }
  };

  const ro = new ResizeObserver(() => { if (active) { measure(); render(); } });
  ro.observe(stage);
  ro.observe(root);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (active) { measure(); render(); } });

  if (!reduce.matches) start();
  reduce.addEventListener?.('change', () => (reduce.matches ? stop() : start()));
}

document.querySelectorAll('[data-sorter]').forEach(setupSorter);

/* The strip of earlier builds was a focusable scroll area so that keyboard
   users could scroll it. Once the lightbox has turned every screenshot into
   a button, those buttons do that job, so the extra tab stop goes. */
const strip = document.querySelector('.sl-builds-scroll');
if (strip && strip.querySelector('.lightbox-trigger')) strip.removeAttribute('tabindex');
