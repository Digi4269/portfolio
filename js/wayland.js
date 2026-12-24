// Wayland case page.
// 1. The wine chain: the steps scroll past a sticky stage. A van takes the
//    grapes to the winery, a truck takes the wine to the wine bar, and the
//    day's wine is counted up in dollars.
// 2. The hall of buildings: they arrive column by column.
// Without JS the stage shows its final state and every building is visible.

const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = matchMedia('(max-width: 880px)');

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (x) => x * x * (3 - 2 * x);                 // smoothstep
const span = (t, a, b) => clamp((t - a) / (b - a), 0, 1);  // 0..1 inside [a, b]

// the game's own notation: under 1,000 with cents, to 10,000 whole, then K, always rounded down
function money(n) {
  if (n >= 10000) return '$' + (Math.floor(n / 100) / 10).toFixed(1).replace('.0', '') + 'K';
  if (n >= 1000) return '$' + Math.floor(n).toLocaleString('en-US');
  return '$' + (Math.floor(n * 100) / 100).toFixed(2);
}

// from the game's data: 2,860 wine a batch, base price 12 x the wine bar's 7.446
const WINE = 2860;
const PRICE = 12 * 7.446;

function chain() {
  const root = document.querySelector('[data-chain]');
  if (!root) return;
  const box = root.querySelector('[data-chain-box]');
  const van = root.querySelector('[data-chain-van]');
  const truck = root.querySelector('[data-chain-truck]');
  const steps = [...root.querySelectorAll('.w-step')];
  const pill = (name) => root.querySelector(`[data-chain-pill="${name}"]`);
  const grapes = pill('grapes');
  const wine = pill('wine');
  const pomace = pill('pomace');
  const sales = pill('sales');
  const amount = root.querySelector('[data-chain-amount]');
  if (!box || !van || !truck || steps.length !== 4) return;
  const wheelsOf = (el) => [...el.querySelectorAll('[class*="anim-wheel"]')];
  const vanWheels = wheelsOf(van);
  const truckWheels = wheelsOf(truck);

  // stops on the road, in stage units (the stage is 600 x 600)
  const VAN = [[186, 276], [328, 347]];
  const TRUCK = [[452, 427], [318, 494]];
  const length = ([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const vanLength = length(VAN);
  const truckLength = length(TRUCK);
  const WHEEL = 6; // degrees per unit driven

  // In reduced motion every step shows one still frame
  const STILLS = [0.35, 0.95, 1.98, 3];

  root.classList.add('is-js');

  let target = 0;
  let current = -1;
  let frame = 0;
  let last = 0;
  let active = -1;
  let unit = 1;    // pixels per stage unit
  let mids = [];   // the middle of every step, from the top of the page
  let line = 0;    // where on the screen a step counts as read

  // the only place that reads the layout: on load and when a size changes
  function measure() {
    unit = box.clientWidth / 600;
    line = window.innerHeight * (narrow.matches ? 0.77 : 0.5);
    mids = steps.map((s) => {
      const r = s.getBoundingClientRect();
      return r.top + window.scrollY + r.height / 2;
    });
  }

  function readTarget() {
    const at = window.scrollY + line;
    if (at <= mids[0]) return 0;
    if (at >= mids[3]) return 3;
    let i = 0;
    while (i < 2 && at >= mids[i + 1]) i++;
    return i + (at - mids[i]) / (mids[i + 1] - mids[i]);
  }

  const written = new Map();
  function write(el, key, value, apply) {
    const id = written.get(el) || {};
    if (id[key] === value) return;
    id[key] = value;
    written.set(el, id);
    apply(value);
  }
  function move(el, x, y, dy) {
    write(el, 'move', `translate3d(${(x * unit).toFixed(2)}px, ${(y * unit).toFixed(2)}px, 0) translate(-50%, ${dy}%)`, (v) => { el.style.transform = v; });
  }
  function fade(el, o) { write(el, 'fade', o.toFixed(3), (v) => { el.style.opacity = v; }); }
  function text(el, v) { write(el, 'text', v, () => { el.textContent = v; }); }
  function roll(list, driven) {
    if (!list.length) return;
    write(list[0], 'roll', `rotate(${((driven * WHEEL) % 360).toFixed(1)})`, (v) => { for (const w of list) w.setAttribute('transform', v); });
  }

  function render(t) {
    const v = ease(span(t, 0.4, 1.4));
    const vx = VAN[0][0] + (VAN[1][0] - VAN[0][0]) * v;
    const vy = VAN[0][1] + (VAN[1][1] - VAN[0][1]) * v;
    move(van, vx, vy, -70);
    roll(vanWheels, vanLength * v);

    const k = ease(span(t, 2.02, 2.78));
    const tx = TRUCK[0][0] + (TRUCK[1][0] - TRUCK[0][0]) * k;
    const ty = TRUCK[0][1] + (TRUCK[1][1] - TRUCK[0][1]) * k;
    move(truck, tx, ty, -66);
    roll(truckWheels, truckLength * k);

    // the load travels with the vehicle that carries it
    // (the label waits below the road until the van is past the wine bar's roof)
    move(grapes, Math.max(vx, 292), Math.max(vy + 50, 379), -50);
    fade(grapes, span(t, 0.05, 0.3) * (1 - span(t, 1.42, 1.62)));
    move(wine, tx, ty + 54, -50);
    fade(wine, span(t, 1.68, 1.92) * (1 - span(t, 2.76, 2.88)));
    fade(pomace, span(t, 1.76, 2) * (1 - span(t, 2.6, 2.8)));

    // the wine of one day, sold at the usual price
    const n = Math.round(WINE * span(t, 2.8, 2.98));
    fade(sales, span(t, 2.74, 2.86));
    text(amount, '+' + money(n * PRICE));
  }

  function setActive(i) {
    if (i === active) return;
    active = i;
    steps.forEach((s, n) => s.classList.toggle('is-active', n === i));
  }

  function tick(now) {
    frame = 0;
    if (reduce.matches) {
      current = STILLS[Math.round(target)];
      render(current);
      root.classList.remove('is-driving');
      return;
    }
    // the same glide on a 60 Hz and a 120 Hz screen
    const dt = Math.min(50, last ? now - last : 16.7);
    last = now;
    const d = target - current;
    current = Math.abs(d) < 0.0015 ? target : current + d * (1 - Math.exp(-dt / 95));
    render(current);
    if (current !== target) frame = requestAnimationFrame(tick);
    else { last = 0; root.classList.remove('is-driving'); }
  }

  // the short version (b.html, c.html): the stage stays put, the steps are buttons
  if (root.dataset.chain === 'stap') { stepper(); return; }

  function stepper() {
    const STOPS = [0.35, 1.4, 2, 3];   // where every step comes to rest
    const RATE = 1 / 2100;             // one step of road in about two seconds
    const DWELL = 6500;                // time to read a step before the next one
    const list = root.querySelector('[data-chain-steps]');
    let step = 0, seen = false, playing = !reduce.matches, timer = 0;

    const heads = steps.map((s, i) => {
      const h = s.querySelector('h3'), p = s.querySelector('p');
      const b = document.createElement('button');
      b.type = 'button';
      b.append(...h.childNodes);
      h.append(b);
      const fold = document.createElement('div'), inner = document.createElement('div');
      fold.className = 'w-step__fold'; fold.id = `keten-stap-${i + 1}`;
      p.replaceWith(fold); fold.append(inner); inner.append(p);
      b.setAttribute('aria-controls', fold.id);
      b.addEventListener('click', () => { playing = false; go(i); });
      return b;
    });
    function fit() {   // room for the longest step, so nothing below moves
      const text = Math.max(...steps.map((s) => s.querySelector('p').offsetHeight));
      list.style.minHeight = `${Math.ceil(steps.reduce((n, s) => n + s.querySelector('h3').offsetHeight, text))}px`;
    }
    function glide(now) {
      frame = 0;
      const dt = Math.min(50, last ? now - last : 16.7);
      last = now;
      current = Math.min(STOPS[step], current + dt * RATE);
      render(current);
      sync();
    }
    function sync() {
      clearTimeout(timer);
      const drive = seen && current < STOPS[step] && !reduce.matches;
      root.classList.toggle('is-driving', drive);
      if (drive) { if (!frame) frame = requestAnimationFrame(glide); } else last = 0;
      if (playing && seen && !drive) {
        if (step === 3) playing = false;
        else timer = setTimeout(() => go(step + 1), DWELL - 2000);
      }
    }
    function go(i) {
      step = i;
      setActive(i);
      heads.forEach((b, n) => b.setAttribute('aria-expanded', String(n === i)));
      if (reduce.matches) { current = STILLS[i]; render(current); return; }
      const from = i ? STOPS[i - 1] : 0;
      if (current > STOPS[i] - 0.001 || current < from) current = from;
      render(current);
      sync();
    }
    root.classList.add('is-stappen');
    measure();
    fit();
    go(0);
    new ResizeObserver(() => { unit = box.clientWidth / 600; fit(); render(current); }).observe(root);
    new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      root.classList.toggle('is-live', seen && !reduce.matches);
      sync();
    }, { threshold: 0.45 }).observe(box);
  }

  function update() {
    target = readTarget();
    setActive(clamp(Math.round(target), 0, 3));
    if (frame || target === current) return;
    // the people stand still while a vehicle drives, so the buildings need no repaint
    root.classList.add('is-driving');
    frame = requestAnimationFrame(tick);
  }

  // first frame: jump straight to where the reader is
  measure();
  target = readTarget();
  current = reduce.matches ? STILLS[Math.round(target)] : target;
  setActive(clamp(Math.round(target), 0, 3));
  render(current);

  const resized = () => {
    measure();
    target = readTarget();
    render(current);
    update();
  };
  // text above the chain can still change height (fonts, images)
  const ro = new ResizeObserver(resized);
  ro.observe(document.body);
  ro.observe(box);

  // only listen while the chain is near the screen
  let listening = false;
  const io = new IntersectionObserver(([e]) => {
    root.classList.toggle('is-live', e.isIntersecting && !reduce.matches);
    if (e.isIntersecting && !listening) {
      listening = true;
      window.addEventListener('scroll', update, { passive: true });
      resized();
    } else if (!e.isIntersecting && listening) {
      listening = false;
      window.removeEventListener('scroll', update);
    }
  }, { rootMargin: '10% 0px' });
  io.observe(root);
  window.addEventListener('resize', resized, { passive: true });
  reduce.addEventListener('change', () => { update(); root.classList.toggle('is-live', !reduce.matches && listening); });
}

function hall() {
  const grid = document.querySelector('[data-hal]');
  if (!grid || reduce.matches || !('IntersectionObserver' in window)) return;
  // arm only when the grid is still below the fold, so nothing visible blinks out
  if (grid.getBoundingClientRect().top < window.innerHeight) return;
  const cards = [...grid.children];
  grid.classList.add('is-armed');

  const io = new IntersectionObserver((entries) => {
    // cards that arrive together go in reading order: by row, then by column
    // (a card the reader scrolled past too fast to catch comes in as well)
    const arriving = entries
      .filter((e) => e.isIntersecting || e.boundingClientRect.bottom < (e.rootBounds ? e.rootBounds.top : 0))
      .map((e) => e.target);
    arriving.sort((a, b) => a.offsetTop - b.offsetTop || a.offsetLeft - b.offsetLeft);
    const left = grid.getBoundingClientRect().left;
    const colW = grid.firstElementChild.getBoundingClientRect().width || 1;
    arriving.forEach((card, n) => {
      const col = Math.round((card.getBoundingClientRect().left - left) / colW);
      card.style.setProperty('--d', `${Math.min(n * 40 + col * 50, 520)}ms`);
      card.classList.add('is-in');
      io.unobserve(card);
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
  cards.forEach((c) => io.observe(c));
}

chain();
hall();
