// Wayland case page, version C of the pizza chain (the default, ?pizza=b shows the vans).
// The same diagram as version A, but the products travel along its lines: what
// arrives at the mill leaves it as flour. The still icons stay in the page for
// everyone without this file, without JS or with reduced motion.
//
// Every product is two images half a round apart, each with one keyframe track,
// so there is always something on its way and the browser runs it by itself.

const root = document.documentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const box = document.querySelector('.w-pizza');
const figure = box && box.closest('figure');

const GAP = 0.45;      // seconds a building needs before the next product leaves
const APART = 0.68;    // seconds between two arrivals in the kitchen
const REST = 0.5;

function start() {
  const rows = [...box.querySelectorAll('.w-pizza__row')];
  const end = box.querySelector('.w-pizza__end');
  const [kitchen, pizzeria] = [...end.querySelectorAll('.w-node > img')];
  const nodes = rows.map((r) => [...r.querySelectorAll('.w-node > img')]);
  const icons = rows.map((r) => [...r.querySelectorAll('.w-arrow > img')]);
  const pizza = end.querySelector('.w-arrow > img');

  const layer = document.createElement('div');
  layer.className = 'pc-layer';
  const stub = layer.appendChild(document.createElement('span'));
  stub.className = 'pc-stub';
  const item = (img) => [0, 1].map(() => {
    const c = layer.appendChild(img.cloneNode());
    c.loading = 'eager'; c.className = 'pc-item';
    return c;
  });
  // in the order in which they reach the kitchen
  const load = {
    wheat: item(icons[0][0]), flour: item(icons[0][1]), milk: item(icons[1][0]), cheese: item(icons[1][1]),
    veg: item(icons[2][0]), pork: item(icons[3][0]), pizza: item(pizza),
  };
  box.append(layer);

  let anims = [], seen = false;

  // a line with round corners, as points with the distance travelled so far
  function route(pts, r) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]];
      const la = Math.hypot(b[0] - a[0], b[1] - a[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
      const q = Math.min(r, la / 2, lc / 2);
      if (q < 1) { out.push(b); continue; }
      const p = [b[0] + (a[0] - b[0]) / la * q, b[1] + (a[1] - b[1]) / la * q], n = [b[0] + (c[0] - b[0]) / lc * q, b[1] + (c[1] - b[1]) / lc * q];
      for (let k = 0; k <= 6; k++) { const t = k / 6, u = 1 - t; out.push([u * u * p[0] + 2 * u * t * b[0] + t * t * n[0], u * u * p[1] + 2 * u * t * b[1] + t * t * n[1]]); }
    }
    out.push(pts[pts.length - 1]);
    let d = 0;
    return out.map((p, i) => { if (i) d += Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1]); return [p[0], p[1], d]; });
  }

  function build() {
    const at = anims.length ? anims[0].currentTime : 0;
    anims.forEach((a) => a.cancel());
    const o = box.getBoundingClientRect();
    const spot = (img) => { const r = img.getBoundingClientRect(); return { x: r.left - o.left + r.width / 2, y: r.top - o.top + r.height / 2, w: r.width }; };
    const K = spot(kitchen), Z = spot(pizzeria), N = nodes.map((r) => r.map(spot));
    const bar = end.getBoundingClientRect().left - o.left + 1;
    const size = load.wheat[0].offsetWidth;
    const down = pizza.parentElement.getBoundingClientRect().top - o.top + size * .3;   // under the name of the kitchen
    const speed = Math.max(62, o.width * 0.165);
    stub.style.transform = `translate(${bar}px, ${K.y - 1}px)`;
    stub.style.width = `${Math.max(0, K.x - K.w * .4 - bar)}px`;

    const out = (n) => [n.x + n.w * .3, n.y], into = (n) => [n.x - n.w * .3, n.y];
    const toKitchen = (n) => route([out(n), [bar, n.y], [bar, K.y], into(K)], size * .4);
    const path = {
      wheat: route([out(N[0][0]), into(N[0][1])], 0), milk: route([out(N[1][0]), into(N[1][1])], 0),
      flour: toKitchen(N[0][1]), cheese: toKitchen(N[1][1]), veg: toKitchen(N[2][0]), pork: toKitchen(N[3][0]),
      pizza: route([[K.x, down], [Z.x, Z.y - Z.w * .2]], 0),
    };
    const time = {};
    for (const k in path) time[k] = path[k][path[k].length - 1][2] / speed * (k === 'pizza' ? 1.25 : 1);

    // back from the kitchen: who arrives when decides who leaves when
    const go = {};
    ['flour', 'cheese', 'veg', 'pork'].forEach((k, i) => { go[k] = i * APART - time[k]; });
    go.wheat = go.flour - GAP - time.wheat; go.milk = go.cheese - GAP - time.milk;
    go.pizza = 3 * APART + GAP;
    const first = Math.min(...Object.values(go));
    for (const k in go) go[k] -= first;
    const D = go.pizza + time.pizza + REST, P = D / 2;

    anims = [];
    const run = (node, frames, seconds, delay) => {
      const a = node.animate(frames, { duration: seconds * 1000, iterations: Infinity, delay: delay * 1000, easing: 'linear' });
      a.pause(); anims.push(a);
    };
    for (const k in path) {
      const pts = path[k], total = pts[pts.length - 1][2], pop = Math.min(size * .55, total * .3);
      const put = ([x, y], s) => `translate(${(x - size / 2).toFixed(2)}px, ${(y - size / 2).toFixed(2)}px) scale(${s})`;
      const along = (d) => {
        let i = 1; while (i < pts.length - 1 && pts[i][2] < d) i++;
        const [a, b] = [pts[i - 1], pts[i]], t = (d - a[2]) / Math.max(1e-6, b[2] - a[2]);
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      };
      // it grows as it leaves a building and shrinks as it goes into the next one
      const stops = [0, pop, ...pts.map((p) => p[2]).filter((d) => d > pop && d < total - pop), total - pop, total];
      const frames = stops.map((d, i) => ({ offset: (go[k] + d / total * time[k]) / D, transform: put(along(d), i === 0 || i === stops.length - 1 ? 0 : 1) }));
      frames.unshift({ offset: 0, transform: put(pts[0], 0) });
      frames.push({ offset: 1, transform: put(pts[pts.length - 1], 0) });
      load[k].forEach((node, i) => run(node, frames, D, -i * P));
    }

    // a building nods when something comes in
    const nod = (node, times) => {
      for (const t of times) {
        const f = (s) => Math.min(1, s / P);
        run(node, [
          { offset: 0, transform: 'scale(1)' }, { offset: f(.13), transform: 'scale(1.08)' },
          { offset: f(.42), transform: 'scale(1)' }, { offset: 1, transform: 'scale(1)' },
        ].map((x) => ({ ...x, composite: 'add' })), P, (t - .1) % P - P);
      }
    };
    const there = (k) => go[k] + time[k];
    nod(nodes[0][1], [there('wheat')]); nod(nodes[1][1], [there('milk')]);
    nod(kitchen, ['flour', 'cheese', 'veg', 'pork'].map(there)); nod(pizzeria, [there('pizza')]);

    anims.forEach((a) => { a.currentTime = at || 0; });
    sync();
  }

  function sync() {
    const go = seen && !document.hidden;
    anims.forEach((a) => { if (go) a.play(); else a.pause(); });
  }

  box.classList.add('is-moving');
  build();
  document.addEventListener('visibilitychange', sync);
  const io = new IntersectionObserver((es) => { seen = es[es.length - 1].isIntersecting; sync(); }, { threshold: 0.1 });
  io.observe(box);
  const ro = new ResizeObserver(() => { build(); });
  ro.observe(box);
  reduce.addEventListener('change', () => {
    if (!reduce.matches) return;
    io.disconnect(); ro.disconnect(); anims.forEach((a) => a.cancel()); anims = [];
    layer.remove(); box.classList.remove('is-moving'); root.classList.remove('pizza-c');
  }, { once: true });
}

if (box && figure && box.animate && 'IntersectionObserver' in window && !reduce.matches) start();
else root.classList.remove('pizza-c');
