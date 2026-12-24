// Dust: backlit sand and dust motes drifting through low, hard sun.
// <canvas data-dust data-dust-density="0.6" data-dust-wind="-0.3" data-dust-light="0.8,0.2" data-dust-tint="#F6A25A"></canvas>
// Few motes in three depth bands, visible only where the light catches them. Additive blending;
// in a haze scene (data-haze-depth beside it, or data-dust-mode="haze") warm, soft, low-contrast sand.
import { define, watch, onFrame, state, dpr, num, pair, hex, clamp } from './core.js?v=7e36e30f';

// sprites, drawn once per tint: speck, soft mote, out-of-focus disc
const SPRITES = new Map();
function sprites(tint, hi) {
  const key = tint + hi;
  if (SPRITES.has(key)) return SPRITES.get(key);
  const c = (k, a) => `rgba(${tint.map((v, i) => Math.round((v + (hi[i] - v) * k) * 255))},${a})`;  // tint, lifted toward hi by k
  const make = (size, stops) => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const x = cv.getContext('2d');
    const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(([o, col]) => g.addColorStop(o, col));
    x.fillStyle = g;
    x.fillRect(0, 0, size, size);
    return cv;
  };
  const set = [
    make(32, [[0, c(0.75, 1)], [0.22, c(0.45, 0.75)], [0.55, c(0.1, 0.12)], [1, c(0, 0)]]),
    make(64, [[0, c(0.6, 0.9)], [0.4, c(0.25, 0.4)], [1, c(0, 0)]]),
    make(128, [[0, c(0.45, 0.32)], [0.62, c(0.4, 0.36)], [0.8, c(0.3, 0.3)], [1, c(0, 0)]]),
  ];
  SPRITES.set(key, set);
  return set;
}

const rnd = (a, b) => a + Math.random() * (b - a);

function spawn(p, fresh) {
  const r = Math.random();
  p.z = r < 0.5 ? rnd(0, 0.4) : r < 0.92 ? rnd(0.46, 0.78) : rnd(0.82, 1);  // depth
  p.k = p.z > 0.8 ? 2 : p.z > 0.45 ? 1 : 0;  // sprite
  p.s = p.k === 2 ? rnd(14, 34) : p.k === 1 ? rnd(2.6, 6.5) : rnd(1.1, 2.4);  // css px
  p.a = p.k === 2 ? rnd(0.12, 0.26) : p.k === 1 ? rnd(0.5, 0.85) : rnd(0.45, 1);
  p.ph = rnd(0, 6.28); p.f1 = rnd(0.15, 0.5); p.f2 = rnd(0.12, 0.45);  // wobble
  p.gf = rnd(0.3, 1.4);  // glint rate
  p.lift = rnd(-0.006, 0.004);  // gentle rise or settle
  if (fresh) { p.x = Math.random(); p.y = Math.random(); }
  return p;
}

export const { init, destroy } = define('canvas[data-dust]', (canvas) => {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const density = clamp(num(canvas, 'data-dust-density', 0.6), 0, 1.5);
  const wind = num(canvas, 'data-dust-wind', -0.3);
  const [lx, ly] = pair(canvas, 'data-dust-light', [0.8, 0.2]);
  const spread = num(canvas, 'data-dust-spread', 0.26);
  const inStage = !!canvas.closest('[data-stage]');
  const parallax = num(canvas, 'data-dust-parallax', inStage ? -0.35 : 0.45);
  const haze = canvas.getAttribute('data-dust-mode') === 'haze' || !!canvas.parentElement?.querySelector('[data-haze-depth]');
  const S = haze ? sprites(hex(canvas.getAttribute('data-dust-tint'), [0.965, 0.635, 0.353]), [1, 0.824, 0.627])  // #F6A25A to #FFD2A0
    : sprites(hex(canvas.getAttribute('data-dust-tint'), [1, 0.78, 0.52]), [1, 1, 1]);
  let W = 0, H = 0, r = 1, t = rnd(0, 100), parts = [], off = null, visible = false;

  const resize = () => {
    r = dpr(1.5);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.max(1, Math.round(W * r));
    canvas.height = Math.max(1, Math.round(H * r));
    const n = Math.round(clamp(density * (haze ? 90 : 150) * ((W * H) / (1440 * 900)) ** 0.7, 8, 260));
    while (parts.length < n) parts.push(spawn({}, true));
    parts.length = n;
    draw(state, 0);
  };

  function draw(s, dt) {
    const sec = dt / 1000;
    t += sec;
    // gusts: mostly calm, now and then a long push of wind
    const q = Math.sin(t * 0.17) * 0.5 + Math.sin(t * 0.31 + 2) * 0.3 + Math.sin(t * 0.73 + 0.7) * 0.2;
    const gust = 0.5 + 1.1 * Math.max(0, q) ** 2;
    const sy = H ? (s.vy * parallax * (dt / 16.7)) / H : 0;
    const aspect = W / (H || 1);
    const inv = 1 / (2 * spread * spread);
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = haze ? 'source-over' : 'lighter';
    for (const p of parts) {
      const depth = 0.25 + p.z * 1.5;
      p.x += (wind * gust * 0.05 * depth + Math.sin(t * p.f1 + p.ph) * 0.004 * depth) * sec;
      p.y += (p.lift * depth + Math.sin(t * p.f2 + p.ph * 1.7) * 0.003 * depth) * sec - sy * (0.2 + p.z);
      const m = (p.s * 0.6) / (W || 1) + 0.02;
      if (p.x < -m) p.x += 1 + 2 * m; else if (p.x > 1 + m) p.x -= 1 + 2 * m;
      if (p.y < -m) p.y += 1 + 2 * m; else if (p.y > 1 + m) p.y -= 1 + 2 * m;
      const dx = (p.x - lx) * aspect, dy = p.y - ly;
      const lit = Math.exp(-(dx * dx + dy * dy) * inv);
      const glint = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * p.gf + p.ph)) ** 3;
      const a = p.a * (0.03 + 1.3 * lit) * glint;
      if (a < 0.008) continue;
      ctx.globalAlpha = Math.min(haze ? a * 0.65 : a, haze ? 0.45 : 1);
      const z = p.s * (p.k === 0 ? 2.4 : p.k === 1 ? 2.2 : 1) * (haze ? 1.5 : 1);  // sprite has a soft halo around the core
      ctx.drawImage(S[haze && !p.k ? 1 : p.k], p.x * W - z / 2, p.y * H - z / 2, z, z);
    }
  }

  const run = () => {
    if (visible && !state.reduced && !off) off = onFrame(draw);
    else if (!visible && off) { off(); off = null; }
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  const unwatch = watch(canvas, (v) => { visible = v; run(); }, true);

  return () => { unwatch(); off?.(); ro.disconnect(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); };
});
