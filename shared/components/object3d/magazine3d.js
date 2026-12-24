/* ==========================================================================
   magazine3d.js — a printed magazine as a 3D object (CSS 3D, no WebGL).

   <div data-magazine3d data-mode="drag" data-label="SENSA-magazine"
        data-front="cover-front-1240.webp" data-back="cover-back-1240.webp"
        data-wrap="cover-wrap-1240.webp" data-thickness="12">
     <img src="cover-front-1240.webp" alt="…">   <!-- no-JS fallback -->
   </div>

   Modes: scroll (turned by scrolling through its track), drag (pointer with
   inertia, arrow keys), idle (slow turntable with a pause button).
   Every mode tilts gently towards the mouse. Reduced motion: a still front
   and a "Draai om" button that turns it over at once.

   One rAF loop for all instances. It runs only while something moves and the
   object is on screen. Per frame it writes transforms and opacities only;
   all measuring happens in resize/scroll observers, never in the loop.
   Exports init(root). Auto-initialises on import.
   ========================================================================== */

const DONE = new WeakSet();
const ACTIVE = new Set();
const ALL = new Set();
const D2R = Math.PI / 180;

const ELEV = 11;                // camera height, degrees above the object
const HOVER_YAW = 8;            // hover tilt, degrees
const HOVER_PITCH = 3.5;
const IDLE_SPEED = 15;          // turntable, degrees per second (24 s per turn)
const DRAG_GAIN = 190;          // degrees per object width dragged
const FRICTION = 4.5;           // inertia decay per second (a flick coasts about a third of a turn)
const KEY_STEP = 30;            // degrees per arrow key
const STATIC_YAW = -12;         // reduced motion: front, turned a little so the page block shows
const REST_YAW = -18;           // drag and idle start here: the cover, with the page block catching the light
const SCROLL_FROM = 12;         // scroll: from the front with the spine just in view ...
const SCROLL_TO = 168;          // ... past the spine to the back, the spine still in view

/* light: key from the upper left in front, rim from behind on the right */
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const KEY = norm([-0.5, -0.62, 0.6]);
const RIM = norm([0.9, -0.38, -0.25]);   // back light: from the right, a little behind and above
const HALF = norm([KEY[0], KEY[1], KEY[2] + 1]);
const AMB = 0.6;                // a studio with fill light: faces turned away dim, they do not go black
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = (v) => clamp(v, 0, 1);

/* rotate a vector like the CSS does: rotateY(yaw) on the object, then rotateX(pitch) on the scene */
function rot(v, cy, sy, cp, sp) {
  const x = v[0] * cy + v[2] * sy;
  const y = v[1];
  const z = -v[0] * sy + v[2] * cy;
  return [x, y * cp - z * sp, y * sp + z * cp];
}
const brightness = (n) => AMB + (1 - AMB) * Math.max(0, dot(n, KEY));
const B_REF = (() => { const p = -ELEV * D2R; return brightness(rot([0, 0, 1], 1, 0, Math.cos(p), Math.sin(p))); })();

const mqReduce = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const mqHover = typeof matchMedia === 'function' ? matchMedia('(hover: hover) and (pointer: fine)') : { matches: false };

/* ---------- the shared loop ---------- */
let raf = 0;
let last = 0;
let scrollY = 0;
let vh = 800;

function loop(now) {
  const dt = clamp((now - last) / 1000, 0.001, 0.05);
  last = now;
  for (const m of ACTIVE) {
    if (!m.step(dt)) { ACTIVE.delete(m); m.setLive(false); }
  }
  raf = ACTIVE.size ? requestAnimationFrame(loop) : 0;
}
function wake(m) {
  if (!m.visible || m.reduced) return;
  if (!ACTIVE.has(m)) { ACTIVE.add(m); m.setLive(true); }
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
}

let io = null;
function observe(m) {
  if (typeof IntersectionObserver !== 'function') { m.visible = true; return; }
  if (!io) {
    io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const inst = e.target.magazine3d;
        if (!inst || !inst._impl) continue;
        const m2 = inst._impl;
        m2.visible = e.isIntersecting;
        if (m2.visible) { m2.measure(); wake(m2); }
        else if (ACTIVE.delete(m2)) m2.setLive(false);
      }
    }, { rootMargin: '15% 0px' });
  }
  io.observe(m.el);
}

let globalsBound = false;
function bindGlobals() {
  if (globalsBound) return;
  globalsBound = true;
  scrollY = window.scrollY;
  vh = window.innerHeight;
  window.addEventListener('scroll', () => {
    scrollY = window.scrollY;
    for (const m of ALL) if (m.mode === 'scroll' && m.visible) wake(m);
  }, { passive: true });
  window.addEventListener('resize', () => {
    vh = window.innerHeight;
    scrollY = window.scrollY;
    for (const m of ALL) { m.measure(); if (m.visible) wake(m); }
  }, { passive: true });
  if (typeof ResizeObserver === 'function') {
    // content above a track can load late and push it down: re-measure when the page grows
    let pending = 0;
    new ResizeObserver(() => {
      if (pending) return;
      pending = setTimeout(() => { pending = 0; for (const m of ALL) m.measure(); }, 60);
    }).observe(document.documentElement);
  }
  const onPref = () => { for (const m of [...ALL]) m.rebuild(); };
  if (mqReduce.addEventListener) mqReduce.addEventListener('change', onPref);
}

/* ---------- helpers ---------- */
function h(tag, cls, attrs) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (attrs) for (const k in attrs) el.setAttribute(k, attrs[k]);
  return el;
}
/* "a.webp" or "a.webp 876w, b.webp 1752w" */
function source(val) {
  if (!val) return null;
  const v = val.trim();
  if (/\s\d+(\.\d+)?[wx]\s*(,|$)/.test(v)) return { src: v.split(',')[0].trim().split(/\s+/)[0], srcset: v };
  return { src: v, srcset: '' };
}
function img(s, sizes) {
  const el = h('img', 'm3d__img', { alt: '', decoding: 'async', draggable: 'false' });
  if (s.srcset) { el.srcset = s.srcset; el.sizes = sizes; }
  el.src = s.src;
  return el;
}
const sideName = (deg) => {
  const a = ((deg % 360) + 360) % 360;
  if (a < 45 || a >= 315) return 'voorkant';
  if (a < 135) return 'rug';
  if (a < 225) return 'achterkant';
  return 'zijkant met de bladzijden';
};

/* The page block's cut edge: fine, uneven lines, one darker gap per leaf and a
   few bright leaf faces. Drawn once as an SVG that is stretched along the edge
   (so it stays sharp at any size) and shared by every magazine on the page.
   axis 'x': lines run up and down (fore edge), 'y': left to right (head, tail). */
const LEAVES = {};
function leaves(axis) {
  if (LEAVES[axis]) return LEAVES[axis];
  let seed = 20261214;
  const rnd = () => {                     // mulberry32: the same edge on every visit
    seed = (seed + 0x6D2B79F5) | 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const N = 1000;                          // units across the thickness
  const buckets = { d1: [], d2: [], d3: [], l1: [], l2: [] };
  const line = (b, u, w) => buckets[b].push(axis === 'x'
    ? `M${u.toFixed(1)} 0h${w.toFixed(1)}v1h-${w.toFixed(1)}z`
    : `M0 ${u.toFixed(1)}h1v${w.toFixed(1)}h-1z`);
  const LEAF = 17;                         // 34 inner pages
  const step = 892 / LEAF;
  for (let i = 0; i < LEAF; i++) {
    const u = 54 + (i + 0.5) * step + (rnd() - 0.5) * 14;
    line(rnd() < 0.4 ? 'd3' : 'd2', u, 14 + rnd() * 10);                  // the gap between two leaves
    line(rnd() < 0.5 ? 'l2' : 'l1', u + 26 + rnd() * 4, 12 + rnd() * 8);  // the leaf face next to it
  }
  for (let i = 0; i < 24; i++) line('d1', 50 + rnd() * 900, 6 + rnd() * 8);   // finer, fainter lines
  const ink = { d1: ['#3c2614', 0.08], d2: ['#3c2614', 0.2], d3: ['#3c2614', 0.32], l1: ['#fff', 0.35], l2: ['#fff', 0.6] };
  const vb = axis === 'x' ? `0 0 ${N} 1` : `0 0 1 ${N}`;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" preserveAspectRatio="none">`;
  for (const k in buckets) svg += `<path fill="${ink[k][0]}" fill-opacity="${ink[k][1]}" d="${buckets[k].join('')}"/>`;
  svg += '</svg>';
  LEAVES[axis] = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  return LEAVES[axis];
}

/* ---------- one magazine ---------- */
class Magazine {
  constructor(el) {
    this.el = el;
    this.visible = false;
    this.yaw = 0; this.v = 0; this.keyTarget = null;
    this.tx = 0; this.ty = 0; this.ttx = 0; this.tty = 0;
    this.speed = 1; this.paused = false; this.hover = false;
    this.flipped = false;
    this.drag = null;
    this.track = null; this.trackTop = 0; this.trackH = 0; this.top = 0; this.h = 0; this.W = 320;
    this.cache = new Map();
    this.liveTimer = 0;
    this.onEnter = this.onEnter.bind(this);
    this.onHover = this.onHover.bind(this);
    this.onLeave = this.onLeave.bind(this);
    this.onDown = this.onDown.bind(this);
    this.onMove = this.onMove.bind(this);
    this.onUp = this.onUp.bind(this);
    this.onKey = this.onKey.bind(this);
    this.build();
  }

  build() {
    const el = this.el;
    const d = el.dataset;
    const fb = el.querySelector(':scope > img');
    this.mode = ['scroll', 'drag', 'idle'].includes(d.mode) ? d.mode : 'drag';
    this.reduced = mqReduce.matches;
    this.label = d.label || (fb && fb.alt) || 'Tijdschrift';
    const front = source(d.front) || (fb ? { src: fb.currentSrc || fb.src, srcset: '' } : null);
    const back = source(d.back) || front;
    const wrap = source(d.wrap);
    const t = parseFloat(d.thickness);

    el.classList.add('m3d', 'm3d--ready', `m3d--${this.reduced ? 'static' : this.mode}`);
    if (wrap) el.classList.add('m3d--wrap');
    if (t > 0) el.style.setProperty('--m3d-t', String(t));
    el.style.setProperty('--m3d-leaves-x', leaves('x'));
    el.style.setProperty('--m3d-leaves-y', leaves('y'));

    this.W = el.clientWidth || 320;
    const px = (k) => `${Math.round(this.W * k)}px`;

    const stage = this.stage = h('div', 'm3d__stage');
    const scene = this.scene = h('div', 'm3d__scene', { 'aria-hidden': 'true' });
    const obj = this.obj = h('div', 'm3d__obj');
    const amb = h('div', 'm3d__amb');
    this.ambI = amb.appendChild(h('i'));
    scene.append(amb, obj);
    stage.append(scene);

    const face = (name) => {
      const f = h('div', `m3d__face m3d__${name}`);
      return f;
    };
    const overlays = (f, sheen) => {
      const o = { el: f, shade: h('i', 'm3d__shade'), rim: h('i', 'm3d__rim') };
      if (sheen) o.sheen = h('i', 'm3d__sheen');
      f.append(o.shade);
      if (o.sheen) f.append(o.sheen);
      f.append(o.rim);
      return o;
    };

    const fFront = face('front');
    const fBack = face('back');
    const fSpine = face('spine');
    const fFore = face('fore');
    const fTop = face('top');
    const fTail = face('tail');
    if (wrap) {
      fFront.append(img(wrap, px(2)));
      fBack.append(img(wrap, px(2)));
      fSpine.append(img(wrap, px(2)));
    } else if (front) {
      fFront.append(img(front, px(1)));
      fBack.append(img(back, px(1)));
      const hb = h('div', 'm3d__half m3d__half--back'); hb.append(img(back, px(1)));
      const hf = h('div', 'm3d__half m3d__half--front'); hf.append(img(front, px(1)));
      fSpine.append(hb, hf);
    }
    fSpine.append(h('i', 'm3d__fold'));
    fFront.append(h('i', 'm3d__hinge'));
    fBack.append(h('i', 'm3d__hinge'));

    this.faces = [
      Object.assign(overlays(fFront, true), { n: [0, 0, 1], tx: [1, 0, 0], ty: [0, 1, 0], cover: true }),
      Object.assign(overlays(fBack, true), { n: [0, 0, -1], tx: [-1, 0, 0], ty: [0, 1, 0], cover: true }),
      Object.assign(overlays(fSpine, false), { n: [-1, 0, 0] }),
      Object.assign(overlays(fFore, false), { n: [1, 0, 0], block: true }),
      Object.assign(overlays(fTop, false), { n: [0, -1, 0], block: true }),
      Object.assign(overlays(fTail, false), { n: [0, 1, 0], block: true }),
    ];
    obj.append(h('div', 'm3d__ao'), h('div', 'm3d__core'), fSpine, fFore, fTop, fTail, fBack, fFront);

    el.append(stage);
    this.rimOn = false;

    // semantics and controls
    if (this.reduced || this.mode !== 'drag') {
      stage.setAttribute('role', 'img');
      stage.setAttribute('aria-label', this.label);
    }
    if (this.reduced || this.mode === 'idle') {
      const bar = h('div', 'm3d__controls');
      const btn = this.btn = h('button', 'm3d__btn', { type: 'button' });
      if (this.reduced) {
        btn.textContent = 'Draai om';
        btn.setAttribute('aria-pressed', 'false');
        btn.addEventListener('click', () => this.flip());
      } else {
        btn.textContent = 'Pauzeer';
        btn.addEventListener('click', () => this.togglePause());
      }
      if (d.controls !== 'off' || this.reduced) { bar.append(btn); el.append(bar); }
    }
    if (!this.reduced && this.mode === 'drag') {
      stage.tabIndex = 0;
      stage.setAttribute('role', 'slider');
      stage.setAttribute('aria-label', this.label);
      stage.setAttribute('aria-valuemin', '0');
      stage.setAttribute('aria-valuemax', '359');
      stage.addEventListener('pointerdown', this.onDown);
      stage.addEventListener('pointermove', this.onMove);
      stage.addEventListener('pointerup', this.onUp);
      stage.addEventListener('pointercancel', this.onUp);
      stage.addEventListener('lostpointercapture', this.onUp);
      const showRing = () => stage.classList.remove('is-ptr');
      stage.addEventListener('keydown', showRing);
      stage.addEventListener('blur', showRing);
      stage.addEventListener('keydown', this.onKey);
    }
    if (!this.reduced) {
      stage.addEventListener('pointerenter', this.onEnter);
      stage.addEventListener('pointermove', this.onHover);
      stage.addEventListener('pointerleave', this.onLeave);
    }

    // read the theme once (outside the loop)
    const cs = getComputedStyle(el);
    const rim = cs.getPropertyValue('--m3d-rim').trim();
    this.rimOn = !!rim && rim !== 'transparent' && rim !== 'none';
    const rk = parseFloat(cs.getPropertyValue('--m3d-rim-strength'));
    this.rimK = Number.isFinite(rk) ? rk : 0.75;
    this.ratio = 297 / 210;

    this.measure();
    if (this.reduced) {
      this.yaw = STATIC_YAW;
    } else if (this.mode === 'scroll') {
      this.yaw = this.scrollAngle();
    } else {
      this.yaw = REST_YAW;
    }
    this.render();
    this.updateAria();
    observe(this);
  }

  /* ---------- geometry (never called from the loop) ---------- */
  measure() {
    const el = this.el;
    this.W = el.clientWidth || this.W;
    if (this.mode !== 'scroll') return;
    const sel = el.dataset.track;
    this.track = sel ? el.closest(sel) || document.querySelector(sel) : el.closest('[data-m3d-track]');
    const r = (this.track || this.stage).getBoundingClientRect();
    const y = window.scrollY;
    this.top = r.top + y;
    this.h = r.height;
    scrollY = y;
  }

  scrollAngle() {
    let p;
    if (this.track && this.h > vh) {
      p = (scrollY - this.top) / (this.h - vh);              // sticky track: 0 at its top, 1 at its end
    } else {
      const c = this.top + this.h / 2 - scrollY;               // free element: centre from 90% to 20% of the view
      p = (vh * 0.9 - c) / (vh * 0.7);
    }
    const t = clamp01((clamp01(p) - 0.06) / 0.86);
    return SCROLL_FROM + (SCROLL_TO - SCROLL_FROM) * t * t * t * (t * (t * 6 - 15) + 10);   // smootherstep: start and settle softly
  }

  /* ---------- per frame ---------- */
  step(dt) {
    let moving = false;
    const k = 1 - Math.exp(-dt * 7);
    this.tx += (this.ttx - this.tx) * k;
    this.ty += (this.tty - this.ty) * k;
    if (Math.abs(this.ttx - this.tx) > 0.005 || Math.abs(this.tty - this.ty) > 0.005) moving = true;
    else { this.tx = this.ttx; this.ty = this.tty; }

    if (this.mode === 'scroll') {
      const target = this.scrollAngle();
      const d = target - this.yaw;
      if (Math.abs(d) > 0.01) { this.yaw += d * (1 - Math.exp(-dt * 16)); moving = true; }
      else this.yaw = target;
    } else if (this.mode === 'idle') {
      const want = this.paused ? 0 : this.hover ? 0.4 : 1;
      this.speed += (want - this.speed) * (1 - Math.exp(-dt * 3));
      if (this.speed > 0.002 || !this.paused) { this.yaw += IDLE_SPEED * this.speed * dt; moving = true; }
      if (this.yaw > 3600) this.yaw -= 3600;
    } else if (this.mode === 'drag') {
      if (this.drag) moving = true;
      else if (this.keyTarget !== null) {
        // critically damped spring towards the key target
        const w = 11;
        const d = this.keyTarget - this.yaw;
        this.v += (w * w * d - 2 * w * this.v) * dt;
        this.yaw += this.v * dt;
        if (Math.abs(d) < 0.02 && Math.abs(this.v) < 0.05) { this.yaw = this.keyTarget; this.v = 0; this.keyTarget = null; }
        else moving = true;
      } else if (Math.abs(this.v) > 0.6) {
        this.yaw += this.v * dt;
        this.v *= Math.exp(-dt * FRICTION);
        moving = true;
      } else this.v = 0;
    }
    this.render();
    if (!moving && this.mode === 'drag') this.updateAria();
    return moving;
  }

  set(o, prop, val) {
    const c = this.cache;
    const key = o;
    let rec = c.get(key);
    if (!rec) { rec = {}; c.set(key, rec); }
    if (rec[prop] === val) return;
    rec[prop] = val;
    if (prop === 'o') o.style.opacity = val;
    else o.style.transform = val;
  }

  render() {
    const pitchDeg = -(ELEV + this.tx);
    const yawDeg = this.yaw + this.ty;
    this.set(this.scene, 't', `rotateX(${pitchDeg.toFixed(3)}deg)`);
    this.set(this.obj, 't', `rotateY(${yawDeg.toFixed(3)}deg)`);

    const y = yawDeg * D2R, p = pitchDeg * D2R;
    const cy = Math.cos(y), sy = Math.sin(y), cp = Math.cos(p), sp = Math.sin(p);
    for (const f of this.faces) {
      const n = rot(f.n, cy, sy, cp, sp);
      const facing = n[2];
      if (facing <= 0.001) continue;                       // culled by backface-visibility anyway
      const b = brightness(n);
      let shade = (B_REF - b) / B_REF;
      if (f.block) shade *= 0.72;                          // matte paper edges keep more of the fill light
      if (!f.cover) shade += 0.16 * (1 - facing) * (1 - facing);
      this.set(f.shade, 'o', clamp(shade, 0, 0.82).toFixed(3));

      if (f.sheen) {
        const tx = rot(f.tx, cy, sy, cp, sp);
        const ty = rot(f.ty, cy, sy, cp, sp);
        const hz = dot(HALF, n);
        let o = 0, ox = 0, oy = 0;
        if (hz > 0.05) {
          // where the soft key light reflects on the cover, in cover widths from its centre
          ox = clamp(dot(HALF, tx) / hz * 2.4, -3, 3);
          oy = clamp(dot(HALF, ty) / hz * 2.4, -3, 3);
          o = Math.exp(-(ox * ox + oy * oy) / 2.2) * Math.sqrt(facing);
        }
        // the sheen layer is 300% x 220% of the cover; convert cover widths to its own percentages
        this.set(f.sheen, 't', `translate3d(${(ox * 100 / 3).toFixed(2)}%, ${(oy * 100 / 2.2 / this.ratio).toFixed(2)}%, 0)`);
        this.set(f.sheen, 'o', o.toFixed(3));
      }
      if (this.rimOn) {
        const rim = Math.max(0, dot(n, RIM)) * Math.pow(1 - facing, f.cover ? 1.4 : 0.6);
        this.set(f.rim, 'o', clamp(rim * 1.6 * this.rimK, 0, 1).toFixed(3));
      }
    }
    // the ambient pool narrows with the footprint
    const sx = 0.28 + 0.72 * Math.abs(cy);
    this.set(this.ambI, 't', `translateY(-6%) scaleX(${sx.toFixed(3)})`);
  }

  setLive(on) {
    clearTimeout(this.liveTimer);
    if (on) this.el.classList.add('m3d--live');
    else this.liveTimer = setTimeout(() => this.el.classList.remove('m3d--live'), 400);
  }

  updateAria() {
    if (this.mode !== 'drag' || this.reduced) {
      if (this.reduced) this.stage.setAttribute('aria-label', `${this.label}, ${this.flipped ? 'achterkant' : 'voorkant'}`);
      return;
    }
    const a = Math.round(((this.yaw % 360) + 360) % 360) % 360;
    if (this._a === a) return;
    this._a = a;
    this.stage.setAttribute('aria-valuenow', String(a));
    this.stage.setAttribute('aria-valuetext', `${sideName(a).replace(/^./, (c) => c.toUpperCase())}, ${a} graden gedraaid`);
  }

  /* ---------- input ---------- */
  onEnter(e) {
    if (e.pointerType !== 'mouse' || !mqHover.matches) return;
    this.rect = this.stage.getBoundingClientRect();
    this.hover = true;
  }
  onHover(e) {
    if (e.pointerType !== 'mouse' || !mqHover.matches || this.drag) return;
    if (!this.rect) this.rect = this.stage.getBoundingClientRect();
    const r = this.rect;
    const nx = clamp((e.clientX - r.left) / r.width - 0.5, -0.5, 0.5);
    const ny = clamp((e.clientY - r.top) / r.height - 0.5, -0.5, 0.5);
    this.tty = nx * 2 * HOVER_YAW;
    this.ttx = ny * 2 * HOVER_PITCH;
    this.hover = true;
    wake(this);
  }
  onLeave() {
    this.rect = null;
    this.hover = false;
    this.ttx = 0; this.tty = 0;
    wake(this);
  }

  onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, active: e.pointerType === 'mouse', s: [{ t: e.timeStamp, a: this.yaw }] };
    this.keyTarget = null;
    this.v = 0;
    this.ttx = 0; this.tty = 0;
    if (e.pointerType === 'mouse') {
      e.preventDefault();
      // focus by pointer: no focus ring (keyboard focus still gets one)
      this.stage.classList.add('is-ptr');
      this.stage.focus({ preventScroll: true });
      try { this.stage.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      this.el.classList.add('m3d--dragging');
    }
    wake(this);
  }
  onMove(e) {
    const g = this.drag;
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x;
    if (!g.active) {
      const ay = Math.abs(e.clientY - g.y);
      if (Math.abs(dx) < 8 && ay < 8) return;
      if (ay > Math.abs(dx)) { this.drag = null; return; }   // vertical: the page scrolls
      g.active = true;
      try { this.stage.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      this.el.classList.add('m3d--dragging');
    }
    g.x = e.clientX;
    this.yaw += dx * DRAG_GAIN / this.W;
    g.s.push({ t: e.timeStamp, a: this.yaw });
    while (g.s.length > 2 && e.timeStamp - g.s[0].t > 100) g.s.shift();
    wake(this);
  }
  onUp(e) {
    const g = this.drag;
    if (!g || (e.pointerId !== undefined && e.pointerId !== g.id)) return;
    this.drag = null;
    this.el.classList.remove('m3d--dragging');
    try { if (this.stage.hasPointerCapture(g.id)) this.stage.releasePointerCapture(g.id); } catch (_) { /* ignore */ }
    const s = g.s;
    const lastS = s[s.length - 1];
    if (s.length > 1 && e.timeStamp - lastS.t < 80) {
      const dt = Math.max(16, lastS.t - s[0].t) / 1000;
      this.v = clamp((lastS.a - s[0].a) / dt, -600, 600);
    } else this.v = 0;
    wake(this);
  }
  onKey(e) {
    let t = null;
    const base = this.keyTarget ?? this.yaw;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') t = base + KEY_STEP;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') t = base - KEY_STEP;
    else if (e.key === 'PageUp') t = base + 90;
    else if (e.key === 'PageDown') t = base - 90;
    else if (e.key === 'Home') t = Math.round(base / 360) * 360;
    else if (e.key === 'End') t = Math.round((base - 180) / 360) * 360 + 180;
    if (t === null) return;
    e.preventDefault();
    if (this.keyTarget === null) this.v = 0;
    this.keyTarget = t;
    this.updateAriaTo(t);
    wake(this);
  }
  updateAriaTo(t) {
    const saved = this.yaw;
    this.yaw = t;
    this.updateAria();
    this.yaw = saved;
  }

  /* ---------- buttons ---------- */
  flip() {
    this.flipped = !this.flipped;
    this.yaw = this.flipped ? 180 - STATIC_YAW : STATIC_YAW;
    this.btn.setAttribute('aria-pressed', String(this.flipped));
    this.render();
    this.updateAria();
  }
  togglePause() {
    this.paused = !this.paused;
    this.btn.textContent = this.paused ? 'Draai verder' : 'Pauzeer';
    wake(this);
  }

  /* ---------- teardown ---------- */
  destroy() {
    ACTIVE.delete(this);
    ALL.delete(this);
    if (io) io.unobserve(this.el);
    this.stage.remove();
    if (this.btn) this.btn.parentElement.remove();
    this.el.classList.remove('m3d', 'm3d--ready', 'm3d--live', 'm3d--wrap', 'm3d--dragging', 'm3d--scroll', 'm3d--drag', 'm3d--idle', 'm3d--static');
    this.el.style.removeProperty('--m3d-leaves-x');
    this.el.style.removeProperty('--m3d-leaves-y');
    this.cache.clear();
  }
  rebuild() {
    const el = this.el;
    this.destroy();
    const fresh = new Magazine(el);
    el.magazine3d._impl = fresh;
    ALL.add(fresh);
  }
}

function api(m) {
  return {
    _impl: m,
    get angle() { return this._impl.yaw; },
    set angle(v) { const i = this._impl; i.keyTarget = null; i.v = 0; i.yaw = +v || 0; i.render(); i.updateAria(); },
    turnTo(v) { const i = this._impl; if (i.reduced || i.mode !== 'drag') { this.angle = v; return; } i.keyTarget = +v || 0; wake(i); },
    pause() { const i = this._impl; if (!i.paused && i.mode === 'idle') i.togglePause(); },
    play() { const i = this._impl; if (i.paused && i.mode === 'idle') i.togglePause(); },
    destroy() { const i = this._impl; i.destroy(); DONE.delete(i.el); delete i.el.magazine3d; },
  };
}

export function init(root = document) {
  const out = [];
  if (typeof document === 'undefined') return out;
  bindGlobals();
  const list = root.matches && root.matches('[data-magazine3d]') ? [root] : [...root.querySelectorAll('[data-magazine3d]')];
  for (const el of list) {
    if (DONE.has(el)) continue;
    DONE.add(el);
    const m = new Magazine(el);
    ALL.add(m);
    el.magazine3d = api(m);
    out.push(el.magazine3d);
  }
  return out;
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => init(), { once: true });
  else init();
}
