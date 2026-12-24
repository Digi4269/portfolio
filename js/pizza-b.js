// Wayland case page, version B of the pizza chain (only with ?pizza=b).
// Version A, the still diagram, stays in the page: it is what you get without
// this file, without JS and with reduced motion.
//
// One production round on a small map: four farms load, the mill and the
// cheese dairy turn wheat and milk into flour and cheese, the kitchen ticks off
// its four ingredients and a truck takes the pizza to the pizzeria. The bran
// drives back to the pig farm. Every moving part is a plain image with one
// keyframe track of the same length, so the browser runs the whole round by
// itself. The small pictures pop in and out by size:
// the first half-transparent one would cost Edge a long frame.

const root = document.documentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = matchMedia('(max-width: 880px)');
const IMG = '../../img/wayland/';

const NAMES = {
  wheat: 'Wheat farm', dairy: 'Dairy farm', mill: 'Mill', cheese: 'Cheese dairy',
  pig: 'Pig farm', veg: 'Vegetable farm', kitchen: 'Kitchen', pizzeria: 'Pizzeria',
};
const ART = {
  wheat: 'gebouwen/wheat_farm', dairy: 'gebouwen/dairy_farm', veg: 'gebouwen/vegetable_farm', pig: 'gebouwen/pig_farm',
  mill: 'pizza-b/molen', cheese: 'pizza-b/kaasmakerij', kitchen: 'pizza-b/keuken', pizzeria: 'pizza-b/pizzeria',
};

// where the name goes: how far a building reaches below the middle of its plot
const UNDER = { kitchen: 0.215, pizzeria: 0.285 };

// Where everything stands, in stage units. A building stands on the middle of
// its plot; every road runs along one of the two directions of the game's map.
const LAYOUTS = {
  wide: {
    w: 800, h: 746, size: 182, big: 198, van: 108, truck: 142, road: 28, load: 52, speed: 195, // units a second
    at: { wheat: [110, 95], dairy: [690, 95], mill: [110, 255], cheese: [690, 255], pig: [110, 415], veg: [690, 415], kitchen: [400, 560], pizzeria: [180, 670] },
    order: [400, 660],
  },
  // on a phone flour and cheese share the last stretch, so nothing drives through a farm
  narrow: {
    w: 350, h: 456, size: 98, big: 104, van: 58, truck: 76, road: 15, load: 32, speed: 100,
    at: { wheat: [58, 53], dairy: [292, 53], mill: [58, 168], cheese: [292, 168], pig: [58, 283], veg: [292, 283], kitchen: [175, 341.5], pizzeria: [58, 400] },
    via: { flour: [[232, 255], [117, 312.5]], cheese: [[175, 226.5], [232, 255], [117, 312.5]] },
    order: [205, 406],
    wait: { cheese: 3.7, bran: 5.2 },
  },
};
const CAPTION = 'De keuken heeft ze alle vier nodig. De vrachtwagen met pizza rijdt pas naar de pizzeria als groente, vlees, meel en kaas binnen zijn.';

// one ride: what, from, to, and the way it turns first
// (1 = first to the lower right, -1 = first to the lower left, 0 = straight on)
// The farms leave at a set second; the rest leaves so long after what it is made of.
const RIDES = [
  { load: 'wheat', from: 'wheat', to: 'mill', turn: 1, go: 0.7 },
  { load: 'milk', from: 'dairy', to: 'cheese', turn: -1, go: 1.1 },
  { load: 'vegetables', from: 'veg', to: 'kitchen', turn: 0, go: 1.6 },
  { load: 'pork', from: 'pig', to: 'kitchen', turn: 0, go: 2.3 },
  { load: 'flour', from: 'mill', to: 'kitchen', turn: 1, after: ['wheat'], wait: 2.1 },
  { load: 'cheese', from: 'cheese', to: 'kitchen', turn: -1, after: ['milk'], wait: 2.6 },
  { load: 'bran', from: 'mill', to: 'pig', turn: 1, after: ['wheat'], wait: 3.9 },
  { load: 'pizza', from: 'kitchen', to: 'pizzeria', turn: 0, after: ['flour', 'cheese'], wait: 2.5, truck: true },
];
const REST = 2.2;  // seconds between the last hop and the next round

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (x) => x * x * (3 - 2 * x);

function el(tag, cls, parent, attrs = {}) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.append(e);
  return e;
}
function pic(cls, src, size, parent) {
  return el('img', cls, parent, { src: `${IMG}${src}.webp`, width: size, height: size, alt: '', decoding: 'async' });
}

// the corner points between two buildings, over the two map directions
function route(a, b, turn, via) {
  if (via) return [a, ...via, b];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const right = dx / 2 + dy; // how far to the lower right, measured over x
  const left = dy - dx / 2;
  if (!turn) return [a, b];
  const corner = turn > 0 ? [a[0] + right, a[1] + right / 2] : [a[0] - left, a[1] + left / 2];
  return [a, corner, b];
}

function build(box, L) {
  const stage = el('div', 'pb-stage', null, { role: 'img', 'aria-label': box.getAttribute('aria-label') });
  const cq = (v) => `${(v / L.w * 100).toFixed(3)}cqw`;
  const put = (e, x, y, w, ay = 0.5) => {
    e.style.cssText += `;left:${cq(x - w / 2)};top:${cq(y - w * ay)};width:${cq(w)}`;
    return e;
  };

  // ---------- the timetable ----------
  const start = L.size * 0.47;            // parked in front of the building
  const behind = L.size * 0.2;            // and in behind the next one
  const rides = RIDES.map((r) => {
    const pts = route(L.at[r.from], L.at[r.to], r.turn, L.via?.[r.load]);
    const legs = pts.slice(1).map((p, i) => ({ a: pts[i], b: p, len: Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]) }));
    const stop = legs.reduce((s, l) => s + l.len, 0) - behind;
    return { ...r, made: !!r.after, legs, stop, time: (stop - start) / L.speed + 0.5 };
  });
  const ride = (load) => rides.find((r) => r.load === load);
  for (const r of rides) {
    if (r.after) r.go = Math.max(...r.after.map((n) => ride(n).arrive)) + (L.wait?.[r.load] ?? r.wait);
    r.arrive = r.go + r.time;
  }
  const ROUND = ride('pizza').arrive + REST;

  // ---------- the clock: every track is one round long ----------
  const tracks = [];
  // frames: [second, {…css}], in order
  const track = (e, frames, easing = 'linear') => {
    const list = [];
    if (frames[0][0] > 0) list.push({ offset: 0, easing: 'linear', ...frames[0][1] });
    for (const [t, css, ez] of frames) list.push({ offset: clamp(t / ROUND, 0, 1), easing: ez || easing, ...css });
    const end = frames[frames.length - 1];
    if (end[0] < ROUND) list.push({ offset: 1, ...end[1] });
    const a = e.animate(list, { duration: ROUND * 1000, iterations: Infinity });
    a.pause();
    tracks.push(a);
  };

  // ---------- roads ----------
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${L.w} ${L.h}`);
  svg.setAttribute('class', 'pb-roads');
  const d = rides.map((r) => 'M' + [r.legs[0].a, ...r.legs.map((l) => l.b)].map((p) => p.join(' ')).join('L')).join('');
  for (const cls of ['pb-road', 'pb-road__line']) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('class', cls);
    p.setAttribute('d', d);
    p.style.strokeWidth = cls === 'pb-road' ? L.road : L.road / 16;
    if (cls !== 'pb-road') p.style.strokeDasharray = `${L.road * 0.3} ${L.road * 0.36}`;
    svg.append(p);
  }
  stage.append(svg);

  // ---------- buildings ----------
  const hops = Object.fromEntries(Object.keys(NAMES).map((k) => [k, []]));
  const works = { mill: [], cheese: [], kitchen: [] };
  const buildings = {};
  for (const [k, [x, y]] of Object.entries(L.at)) {
    const size = k === 'kitchen' || k === 'pizzeria' ? L.big : L.size;
    const b = put(el('span', 'pb-building', stage), x, y, size, 0.66);
    b.style.zIndex = Math.round(y);
    pic('', ART[k], 320, b);
    buildings[k] = b;
    const name = el('span', 'pb-name', stage);
    name.textContent = NAMES[k];
    name.style.cssText = `left:${cq(x)};top:${cq(y + size * (UNDER[k] || 0.25))}`;
  }

  // ---------- rides ----------
  for (const r of rides) {
    const { legs, stop, time, arrive } = r;
    const at = (s) => {
      let i = 0;
      while (i < legs.length - 1 && s > legs[i].len) s -= legs[i++].len;
      const { a, b, len } = legs[i];
      const q = s / len;
      return [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q];
    };
    // pull away, drive on, brake: a trapezoid of speed
    const ramp = 0.24;
    const dist = (q) => {
      const v = 1 / (1 - ramp);
      const s = q < ramp ? v * q * q / (2 * ramp) : q > 1 - ramp ? 1 - v * (1 - q) ** 2 / (2 * ramp) : v * (q - ramp / 2);
      return start + (stop - start) * s;
    };

    const size = r.truck ? L.truck : L.van;
    const foot = r.truck ? 0.66 : 0.7;
    const car = put(el('span', 'pb-car', stage), 0, 0, size, foot);
    car.style.transformOrigin = `50% ${foot * 100}%`;
    car.style.zIndex = Math.round(L.at[r.to][1]) - 1;
    const body = el('span', 'pb-car__body', car);
    pic('', r.truck ? 'pizza-b/vrachtwagen' : 'pizza-b/busje', 208, body);
    const load = put(el('span', 'pb-load', stage), 0, 0, L.load);
    pic('pb-load__disc', 'schijf', 96, load);
    pic('pb-load__art', `producten/${r.load}`, 96, load);

    const shift = ([x, y], more = '') => ({ transform: `translate3d(${cq(x)}, ${cq(y)}, 0)${more}` });
    const N = 40;
    const drive = [];
    const carried = [];
    const lift = size * 0.66;
    for (let i = 0; i <= N; i++) {
      const p = at(dist(i / N));
      const t = r.go + time * i / N;
      drive.push([t, shift(p, ' scale(1)')]);
      carried.push([t, shift([p[0], p[1] - lift], ' scale(1)')]);
    }

    // faces the way it drives: a quick turn at every corner
    const way = (l) => ({ transform: `scaleX(${l.b[0] > l.a[0] ? 1 : -1})` });
    const face = [[0, way(legs[0])]];
    let done = 0;
    legs.slice(1).forEach((leg, i) => {
      done += legs[i].len;
      if (way(leg).transform === way(legs[i]).transform) return;
      let q = 0;
      while (dist(q) < done) q += 0.002;
      const t = r.go + time * q;
      face.push([t - 0.08, way(legs[i])], [t + 0.08, way(leg)]);
    });
    // there before it leaves, gone behind the building where it arrives
    const seen = r.made ? r.go - 0.75 : ROUND - 0.7;
    const gone = arrive + 0.15;
    // it shrinks away behind the building and pops up again at the start of its road
    const pop = [[seen, shift(at(start), ' scale(.05)'), 'ease-out'], [seen + 0.24, shift(at(start), ' scale(1.08)')], [seen + 0.36, shift(at(start), ' scale(1)')]];
    const leave = [[gone, shift(at(stop), ' scale(.05)')]];
    track(car, r.made ? [...pop, ...drive, ...leave] : [[0, drive[0][1]], ...drive, ...leave, [seen - 0.01, pop[0][1]], ...pop]);
    const shown = { opacity: 1 };
    const hidden = { opacity: 0 };
    track(car, r.made
      ? [[0, hidden], [seen, hidden], [seen, shown], [gone, shown], [gone, hidden]]
      : [[0, shown], [gone, shown], [gone, hidden], [seen, hidden], [seen, shown]]);

    if (!r.made && face.length > 1) face.push([seen - 0.02, face[face.length - 1][1]], [seen - 0.01, way(legs[0])]);
    track(body, face);

    // the load: out of the building onto the van, and off the van into the next
    const home = at(start);
    const [hx, hy] = L.at[r.from];
    const [tx, ty] = L.at[r.to];
    const end = at(stop);
    const onVan = shift([home[0], home[1] - lift], ' scale(1)');
    const out = [
      [seen, shift([hx, hy - L.size * 0.2], ' scale(.05)'), 'ease-out'],
      [seen + 0.28, shift([(hx + home[0]) / 2, home[1] - lift - L.size * 0.08], ' scale(1.08)'), 'ease-in'],
      [seen + 0.55, onVan],
    ];
    const into = [
      [arrive + 0.2, shift([(end[0] + tx) / 2, ty - L.size * 0.4], ' scale(1.05)'), 'ease-in'],
      [arrive + 0.5, shift([tx, ty - L.size * 0.14], ' scale(.05)')],
    ];
    carried[carried.length - 1][2] = 'ease-out';
    if (r.made) track(load, [...out, ...carried, ...into]);
    else track(load, [[0, onVan], ...carried, ...into, [seen - 0.01, out[0][1]], ...out]);
    track(load, r.made
      ? [[0, { opacity: 0 }], [seen, { opacity: 0 }], [seen, { opacity: 1 }], [arrive + 0.5, { opacity: 1 }], [arrive + 0.5, { opacity: 0 }]]
      : [[0, { opacity: 1 }], [arrive + 0.5, { opacity: 1 }], [arrive + 0.5, { opacity: 0 }], [seen, { opacity: 0 }], [seen, { opacity: 1 }]]);

    hops[r.to].push(arrive + 0.46);
    if (r.made) hops[r.from].push(seen);
  }
  hops.pizzeria.push(hops.pizzeria[0] + 0.5); // the round is done
  const arrived = (load) => ride(load).arrive + 0.46;
  const leaves = (load) => ride(load).go - 0.75;

  // ---------- the kitchen's order: it needs all four ----------
  const order = el('span', 'pb-order', stage);
  order.style.cssText = `left:${cq(L.order[0])};top:${cq(L.order[1])}`;
  const cook = leaves('pizza');
  for (const p of ['vegetables', 'pork', 'flour', 'cheese']) {
    const slot = el('span', 'pb-order__slot', order);
    pic('pb-order__empty', `producten/${p}`, 96, slot);
    const full = pic('pb-order__full', `producten/${p}`, 96, slot);
    const t = arrived(p);
    const at = (n, o = 1) => ({ opacity: o, transform: `scale(${n})` });
    track(full, [
      [0, at(0.05, 0)], [t, at(0.05, 0)], [t, at(0.05), 'ease-out'], [t + 0.2, at(1.2), 'ease-in-out'], [t + 0.38, at(1)],
      [cook, at(1), 'ease-in'], [cook + 0.3, at(0.05)], [cook + 0.3, at(0.05, 0)],
    ]);
  }

  // ---------- at work: the sails turn, the chimneys smoke ----------
  works.mill = [arrived('wheat') - 0.1, ride('bran').go - 0.4];
  works.cheese = [arrived('milk') - 0.1, leaves('cheese') + 0.3];
  works.kitchen = [Math.max(arrived('flour'), arrived('cheese')), cook + 0.3];
  const plane = el('span', 'pb-sails', buildings.mill);
  const sails = pic('', 'pizza-b/wieken', 160, plane);
  {
    const [a, b] = works.mill;
    const turns = [];
    for (let i = 0; i <= 24; i++) turns.push([a + (b - a) * i / 24, { transform: `rotate(${(360 * smooth(i / 24)).toFixed(1)}deg)` }]);
    track(sails, turns);
  }
  const puff = (k, x, y) => {
    const [a, b] = works[k];
    const n = Math.max(1, Math.round((b - a) / 0.55));
    for (let i = 0; i < n; i++) {
      // an image, not a round <i>: a CSS circle costs Edge one 100 ms frame
      const s = pic('pb-puff', 'pizza-b/rook', 24, buildings[k]);
      s.style.left = `${x}%`;
      s.style.top = `${y}%`;
      const t = a + i * 0.5;
      const up = L.size * 0.17;
      const at = (x, y, n, o = 1) => ({ opacity: o, transform: `translate3d(${cq(up * x)}, ${cq(-up * y)}, 0) scale(${n})` });
      track(s, [
        [0, at(0, 0, 0.05, 0)], [t, at(0, 0, 0.05, 0)], [t, at(0, 0, 0.05)],
        [t + 0.35, at(0.1, 0.35, 1.1)], [t + 1.1, at(0.4, 1, 0.05)], [t + 1.1, at(0.4, 1, 0.05, 0)],
      ]);
    }
  };
  puff('cheese', 55.5, 19);
  puff('kitchen', 55, 36);

  // ---------- a small hop when something comes in or goes out ----------
  for (const [k, times] of Object.entries(hops)) {
    const up = (n) => ({ transform: `translate3d(0, ${cq(-L.size * n)}, 0)` });
    const frames = [[0, up(0)]];
    times.sort((a, b) => a - b).forEach((t, i) => {
      if (i && t - times[i - 1] < 0.4) return;
      frames.push([t, up(0), 'cubic-bezier(.2,.6,.4,1)'], [t + 0.13, up(0.05), 'cubic-bezier(.6,0,.8,.4)'], [t + 0.27, up(0), 'ease-out'], [t + 0.35, up(0.014), 'ease-in'], [t + 0.43, up(0)]);
    });
    track(buildings[k], frames);
  }

  return {
    stage,
    play() {
      const now = tracks[0].currentTime; // all on the same second, however often it was held
      for (const a of tracks) { a.currentTime = now; a.play(); }
    },
    pause() { for (const a of tracks) a.pause(); },
    stop() { for (const a of tracks) a.cancel(); stage.remove(); },
  };
}

function start() {
  const box = document.querySelector('.w-pizza');
  const figure = box?.closest('figure');
  if (!box || !figure || !box.animate || !('IntersectionObserver' in window)) { root.classList.remove('pizza-b'); return; }

  const wrap = el('div', 'pb');
  box.after(wrap);

  const caption = figure.querySelector('figcaption');
  const captionA = caption?.textContent;

  let scene = null;
  let inView = false;

  const sync = () => {
    const on = inView && !reduce.matches;
    if (on) scene?.play(); else scene?.pause();
  };
  const io = new IntersectionObserver((entries) => {
    const e = entries[entries.length - 1];
    // starts once most of the map is there, holds when it is gone
    if (e.intersectionRatio >= 0.45) inView = true;
    else if (!e.isIntersecting) inView = false;
    sync();
  }, { threshold: [0, 0.45] });

  const lay = () => {
    scene?.stop();
    scene = null;
    io.disconnect();
    inView = false;
    // reduced motion: version A
    root.classList.toggle('pizza-b', !reduce.matches);
    if (caption) caption.textContent = reduce.matches ? captionA : CAPTION;
    if (reduce.matches) return;
    scene = build(box, narrow.matches ? LAYOUTS.narrow : LAYOUTS.wide);
    const mine = scene;
    wrap.prepend(mine.stage);
    // every picture is decoded before the first round, not in the middle of it
    Promise.allSettled([...mine.stage.querySelectorAll('img')].map((i) => i.decode())).then(() => {
      if (scene === mine) io.observe(mine.stage);
    });
    sync();
  };
  narrow.addEventListener('change', lay);
  reduce.addEventListener('change', lay);
  lay();
}

start();
