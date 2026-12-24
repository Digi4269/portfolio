// The street of 43 buildings on the Wayland page. It moves by itself, slowly,
// and never ends: a second copy of the row stands behind the first, and after
// one row the movement starts again at the same picture.
// Dragging, swiping, a sideways wheel and the arrow keys move it too; it carries on from there. The browser runs the movement on its own, this
// file only steps in while somebody moves it by hand.
// Without JS the row is a plain sideways scroller.

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const TILE_SECONDS = 4.6;   // the time one building needs to move up one place

function start(view, title) {
  const row = view.querySelector('.w-straat__rij');
  const lane = document.createElement('div');
  lane.className = 'w-straat__baan';
  const copy = row.cloneNode(true);
  copy.setAttribute('aria-hidden', 'true');
  row.replaceWith(lane);
  lane.append(row, copy);
  view.classList.add('is-js');
  view.setAttribute('aria-label', 'Alle 43 gebouwen');

  let period = 1, speed = 1, tile = 1, move = null;   // pixels, pixels per second
  let seen = false, held = calm.matches, busy = false, frame = 0;

  const wrap = (x) => ((x % period) + period) % period;
  const where = () => wrap((Number(move.currentTime) || 0) / 1000 * speed);
  const put = (x) => { move.currentTime = wrap(x) / speed * 1000; };
  const sync = () => {
    if (seen && !held && !busy && !document.hidden) move.play(); else move.pause();
  };

  function build() {
    const part = move ? where() / period : null;
    const width = copy.getBoundingClientRect().left - row.getBoundingClientRect().left;
    if (width < 1) return;
    period = width;
    tile = row.children[1].getBoundingClientRect().width + parseFloat(getComputedStyle(row).columnGap);
    speed = tile / TILE_SECONDS;
    if (move) move.cancel();
    move = lane.animate([{ transform: 'translate3d(0,0,0)' }, { transform: `translate3d(${-period}px,0,0)` }],
      { duration: period / speed * 1000, iterations: Infinity });
    move.pause();
    // the first building starts under the title, the end of the row stands left of it
    put(part === null ? -(title.getBoundingClientRect().left - view.getBoundingClientRect().left) : part * period);
    sync();
  }

  // ---- by hand ----
  const stop = () => { cancelAnimationFrame(frame); frame = 0; };
  const free = () => { stop(); busy = false; sync(); };
  function glide(to) {           // to a place, with a soft start and end
    const from = where();
    stop(); busy = true; sync();
    if (calm.matches) { put(from + to); free(); return; }
    let t0 = 0;
    const step = (now) => {
      t0 = t0 || now;
      const t = Math.min(1, (now - t0) / 700);
      put(from + to * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(step); else free();
    };
    frame = requestAnimationFrame(step);
  }
  function coast(v) {            // after a throw: pixels per millisecond, fading out
    if (calm.matches || Math.abs(v) < 0.05) { free(); return; }
    let last = 0;
    const step = (now) => {
      const dt = last ? Math.min(40, now - last) : 16;
      last = now;
      put(where() + v * dt);
      v *= Math.exp(-dt / 320);
      if (Math.abs(v) > 0.03) frame = requestAnimationFrame(step); else free();
    };
    frame = requestAnimationFrame(step);
  }

  let drag = null;
  view.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    stop(); busy = true; sync();
    drag = { x: e.clientX, at: where(), trail: [[e.timeStamp, e.clientX]] };
    if (e.pointerType === 'mouse') { view.setPointerCapture(e.pointerId); view.classList.add('is-dragging'); }
  });
  view.addEventListener('pointermove', (e) => {
    if (!drag) return;
    put(drag.at - (e.clientX - drag.x));
    drag.trail.push([e.timeStamp, e.clientX]);
    while (drag.trail.length > 2 && e.timeStamp - drag.trail[0][0] > 90) drag.trail.shift();
  });
  const drop = (e) => {
    if (!drag) return;
    const [t, x] = drag.trail[0], dt = e.timeStamp - t;
    const v = e.type === 'pointerup' && dt > 0 && dt < 160 ? -(e.clientX - x) / dt : 0;
    drag = null;
    view.classList.remove('is-dragging');
    coast(Math.max(-3, Math.min(3, v)));
  };
  for (const n of ['pointerup', 'pointercancel']) view.addEventListener(n, drop);
  view.addEventListener('dragstart', (e) => e.preventDefault());

  let rest = 0;
  view.addEventListener('wheel', (e) => {
    const d = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
    if (Math.abs(d) <= Math.abs(e.shiftKey ? 0 : e.deltaY)) return;
    e.preventDefault();
    stop(); busy = true; sync();
    put(where() + d);
    clearTimeout(rest);
    rest = setTimeout(free, 160);
  }, { passive: false });

  // ---- arrow keys ----
  view.addEventListener('keydown', (e) => {
    const dir = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!dir || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    glide(dir * Math.max(1, Math.round(view.clientWidth * 0.5 / tile)) * tile);
  });

  build();
  let size = view.clientWidth;
  new ResizeObserver(() => { if (view.clientWidth !== size) { size = view.clientWidth; build(); } }).observe(view);
  document.addEventListener('visibilitychange', sync);
  calm.addEventListener('change', () => { held = calm.matches; sync(); });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; sync(); }).observe(view);
  // every picture is there before it comes into view
  const near = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    near.disconnect();
    for (const img of lane.querySelectorAll('img')) img.loading = 'eager';
  }, { rootMargin: '1400px 0px' });
  near.observe(view);
}

const view = document.querySelector('.w-straat--loop[data-straat]');
const title = document.querySelector('#gebouwen h2');
if (view && title && view.animate && 'IntersectionObserver' in window) start(view, title);
