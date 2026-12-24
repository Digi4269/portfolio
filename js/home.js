/* Home page motion. Every effect here follows the one idea of the variant:
   orange is light, from a low sun.
   - The light behind each project slides from left to right while you
     scroll past it (--sun-pos on .project).
   - SENSA opens the list: its magazine turns with the scroll by itself
     (shared/components/object3d), here it only gets its click (mediaLinks()).
   - The three screens of Wayland and of SwipeLibrary come in stacked like a hand of cards and
     fan out as the section scrolls into view (--fan on .phones, wide screens).
   - The Valheim icons are dealt out from one stack while the number counts
     along (deal(), styles in css/home.css).
   Only with prefers-reduced-motion: no-preference. Without JS, or with
   reduced motion, every element rests in its final place (the CSS defaults),
   so nothing is hidden and nothing shifts the layout: only transform and
   opacity change. */

const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const wide = matchMedia('(min-width: 881px)');
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (t) => 1 - Math.pow(1 - t, 3);

const tracked = [];   // { el, kind, visible }
let vh = window.innerHeight;
let queued = false;
let running = false;

const last = new WeakMap();   // el -> last written value, so we only write changes
function set(el, name, value) {
  const v = value.toFixed(4);
  if (last.get(el) === v) return;
  last.set(el, v);
  el.style.setProperty('--' + name, v);
}

function update() {
  queued = false;
  // read everything first, then write
  const reads = [];
  for (const t of tracked) if (t.visible) reads.push([t, t.el.getBoundingClientRect()]);
  for (const [t, r] of reads) {
    if (t.kind === 'sun') {
      // 0 when the section's top enters at the bottom, 1 when its bottom leaves at the top
      set(t.el, 'sun-pos', clamp01((vh - r.top) / (vh + r.height)));
    } else if (t.kind === 'fan') {
      // stacked while the phones are low in the screen, fanned out by the time
      // their top reaches 40% of the viewport
      set(t.el, 'fan', wide.matches ? ease(clamp01((vh - r.top) / (vh * 0.6))) : 1);
    }
  }
}
const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };

function reset() {
  for (const t of tracked) {
    t.el.style.removeProperty(t.kind === 'sun' ? '--sun-pos' : '--' + t.kind);
    last.delete(t.el);
  }
}

function start() {
  if (running || !motion.matches) return;
  running = true;
  document.documentElement.classList.add('home-motion');
  vh = window.innerHeight;
  update();
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });
}
function stop() {
  if (!running) return;
  running = false;
  document.documentElement.classList.remove('home-motion');
  window.removeEventListener('scroll', queue);
  window.removeEventListener('resize', onResize);
  reset();
}
function onResize() { vh = window.innerHeight; queue(); }

function track() {
  for (const el of document.querySelectorAll('.page-home .project')) tracked.push({ el, kind: 'sun', visible: false });
  for (const phones of document.querySelectorAll('.project .phones')) tracked.push({ el: phones, kind: 'fan', visible: false });
  if (!('IntersectionObserver' in window)) { tracked.forEach((t) => { t.visible = true; }); return; }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const t = tracked.find((x) => x.el === e.target);
      if (t) t.visible = e.isIntersecting;
    }
    if (running) queue();
  }, { rootMargin: '25% 0px 25% 0px' });
  tracked.forEach((t) => io.observe(t.el));
}

/* Valheim: the eleven icons lie on one stack and are dealt out over the table.
   Scrolling decides how many have been dealt, each flight then runs by itself,
   so no icon ever hangs in the air when you stop. The number above the table
   counts along: it is the share of the icons that have landed.
   Dealt is dealt. Only when the whole project is below the screen again the
   stack is made up for a next time. */
function deal() {
  const table = document.querySelector('[data-deal]');
  const tally = document.querySelector('[data-tally]');
  if (!table || !tally) return;
  const project = table.closest('.project');
  const numberBox = tally.parentElement;
  const places = [...table.children];
  const cards = places.map((place, i) => ({
    place,
    icon: place.querySelector('.icon'),
    shadow: place.querySelector('.icon__shadow'),
    // how high it lies on the stack: the first one is the bottom, the second the top
    depth: i ? places.length - i : 0,
    dx: 0, dy: 0, t: 1, out: true,
    // a fixed, slightly untidy stack, and a turn in the air that differs per icon
    tilt: [-2, 3, -4, 2, 5, -3, 1, -5, 4, -1, 3][i % 11],
    spin: (i % 2 ? 1 : -1) * (10 + (i * 7) % 9),
  }));
  const N = cards.length;
  const total = Number(tally.dataset.tally);
  const nf = new Intl.NumberFormat('nl-NL');
  const FLIGHT = 640;   // ms, landing included
  const GAP = 85;       // ms between two icons, also after a fast scroll
  const LAND = 0.76;    // the part of the flight at which it touches the table

  let live = null, shown = '';
  let top = 0, height = 1, numTop = 0, projectTop = 0, screen = 1, size = 1;
  let want = N, dealt = N, raf = 0, before = 0, counted = 0, wait = 0, on = false, seen = false;

  function buildTally() {
    const make = (cls, text) => { const e = document.createElement('span'); e.className = cls; e.textContent = text; return e; };
    const final = tally.textContent.trim();
    const box = make('tally', '');
    box.setAttribute('aria-hidden', 'true');
    live = make('tally__live', final);
    box.append(make('tally__final', final), live);
    tally.replaceChildren(make('tally__sr', final), box);
    shown = final;
  }
  function measure() {
    const y = window.scrollY;
    const r = table.getBoundingClientRect();
    top = r.top + y; height = r.height;
    numTop = numberBox.getBoundingClientRect().top + y;
    projectTop = project.getBoundingClientRect().top + y;
    screen = window.innerHeight;
    size = places[0].offsetWidth;
    for (const c of cards) {
      c.dx = places[0].offsetLeft - c.place.offsetLeft;
      c.dy = places[0].offsetTop - c.place.offsetTop;
    }
  }
  function draw(c) {
    if (c.t >= 1) { c.icon.style.transform = ''; c.shadow.style.cssText = ''; c.place.style.zIndex = ''; return; }
    const k = Math.min(1, c.t / LAND);
    const left = Math.pow(1 - k, 2.6);                    // what is left of the way
    const lift = Math.sin(Math.PI * Math.pow(k, .8));     // up from the stack, down on the table
    const thump = c.t > LAND ? Math.sin(Math.PI * (c.t - LAND) / (1 - LAND)) : 0;
    const x = (c.dx + c.depth * size * .006) * left;
    const y = (c.dy - c.depth * size * .012) * left - lift * size * .16;
    const rot = c.tilt * left + c.spin * lift * (1 - k * .5);
    c.icon.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) rotate(${rot.toFixed(2)}deg) scale(${(1 + lift * .15 - thump * .045).toFixed(4)})`;
    c.shadow.style.transform = `translate3d(${(lift * 7).toFixed(2)}%,${(lift * 17).toFixed(2)}%,0)`;
    c.shadow.style.opacity = (lift * .5).toFixed(3);
  }
  function count() {
    let sum = 0;
    for (const c of cards) sum += c.t >= 1 ? 1 : 1 - Math.pow(1 - c.t, 3);
    const text = nf.format(Math.round(total * sum / N));
    if (text !== shown) { shown = text; live.textContent = text; }
  }
  function frame(now) {
    const dt = Math.min(48, now - before); before = now;
    wait -= dt;
    if (dealt < want && wait <= 0) {
      const c = cards[dealt];
      c.out = true;
      if (dealt) c.place.style.zIndex = 20 + dealt;       // it was the top of the stack, now it flies over the rest
      dealt += 1; wait = GAP;
    }
    let busy = dealt < want;
    cards.forEach((c) => {
      if (!c.out || c.t >= 1) return;
      c.t = Math.min(1, c.t + dt / FLIGHT);
      draw(c);
      if (c.t < 1) busy = true;
    });
    // very large digits: thirty times a second is plenty, and leaves the time to the icons
    if (!busy || now - counted > 32) { counted = now; count(); }
    if (busy) { raf = requestAnimationFrame(frame); return; }
    raf = 0;
    if (dealt === N) table.classList.remove('is-dealing');
  }
  function run() { if (!raf) { before = performance.now(); raf = requestAnimationFrame(frame); } }

  function stack() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0; dealt = 0; want = 0; wait = 0;
    table.classList.add('is-dealing');
    cards.forEach((c) => { c.t = 0; c.out = false; draw(c); c.place.style.zIndex = c.depth + 1; });
    count();
  }
  function finish() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0; dealt = want = N;
    cards.forEach((c) => { c.t = 1; c.out = true; draw(c); });
    table.classList.remove('is-dealing');
    count();
  }
  // how many icons belong on the table at this scroll position
  function target() {
    const bottom = window.scrollY + screen;
    if (bottom < numTop + 60) return 0;
    const seen = (bottom - top) / Math.min(height, screen * .8);   // 0: the table comes in, 1: all of it is there
    if (seen < .3) return 1;                                      // the first one keeps the place of the stack
    return Math.min(N, 2 + Math.floor((seen - .3) / .62 * (N - 2)));
  }
  function onScroll() {
    // seen: on the way back the browser first shows the top and then restores your place
    if (window.scrollY + screen < projectTop) { if (dealt && seen) stack(); return; }
    seen = true;
    const t = target();
    if (t > want) { want = t; run(); }
  }
  let ro = null;
  const remeasure = () => { measure(); if (table.classList.contains('is-dealing') && !raf) cards.forEach((c) => { if (c.t < 1) { const z = c.place.style.zIndex; draw(c); c.place.style.zIndex = z; } }); onScroll(); };
  function begin() {
    if (on || !motion.matches) return;
    on = true;
    if (!live) buildTally();
    measure();
    // coming back from the case page, or landing halfway: the icons already lie there
    const from = window.navigation && navigation.activation && navigation.activation.from;
    const back = (from && /\/werk\/valheim\//.test(from.url || '')) || performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
    if (!back && window.scrollY + screen < top + height * .3) stack();
    window.addEventListener('scroll', onScroll, { passive: true });
    if ('ResizeObserver' in window) { ro = new ResizeObserver(remeasure); ro.observe(document.body); }
    window.addEventListener('resize', remeasure, { passive: true });
    onScroll();
  }
  function end() {
    if (!on) return;
    on = false;
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', remeasure);
    if (ro) ro.disconnect();
    finish();
  }
  begin();
  motion.addEventListener('change', () => (motion.matches ? begin() : end()));
  // printing shows the result
  window.addEventListener('beforeprint', () => { if (on) finish(); });
}

/* the magazine is a 3D object that can carry its own buttons, so it is not
   wrapped in a link: a click on it (not on a button) opens the case page */
function mediaLinks() {
  for (const el of document.querySelectorAll('.mag3d-link[data-href]')) {
    el.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.target.closest('button, a')) return;
      const href = el.dataset.href;
      if (e.metaKey || e.ctrlKey || e.shiftKey) window.open(href, '_blank', 'noopener');
      else location.href = href;
    });
  }
}

track();
deal();
mediaLinks();
start();
motion.addEventListener('change', () => (motion.matches ? start() : stop()));
wide.addEventListener('change', queue);
