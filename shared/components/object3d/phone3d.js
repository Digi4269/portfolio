/* ==========================================================================
   phone3d.js — a 3D iPhone 16 Pro body around the CSS iPhone from
   shared/devices.css, with live, fully interactive screen content.

   <div data-phone3d data-mode="tilt">
     <div class="iphone" style="--device-w:320px"> …devices.css markup… </div>
   </div>

   Modes: tilt (follows the mouse a little, pauses while you drag inside the
   screen), scroll (turns from an angle to facing you as it enters),
   turn (a "Draai om" button shows the back).
   Reduced motion: flat and front-facing (turn mode swaps sides at once).

   The screen content is never re-created: the module only moves
   .iphone__body into a 3D wrapper and adds the frame around it.
   One rAF loop, only while something moves and the phone is on screen.
   Exports init(root). Auto-initialises on import.
   ========================================================================== */

const DONE = new WeakSet();
const ACTIVE = new Set();
const ALL = new Set();

/* body in units of the device width (devices.css: 71.5 x 149.6 mm, radius 16.6cqw) */
const W = 100;
const H = 100 * 149.6 / 71.5;
const R = 16.6;
const T = 100 * 8.25 / 71.5;
const SEG = 6;                     // straight segments per corner
const TILT_Y = 11;                 // degrees
const TILT_X = 8;
const SCROLL_FROM = { x: 12, y: -28 };
const TURN_MS = 1000;
/* The body never stands exactly straight. Safari on a Mac (24 December 2026) left the live
   screen black while the body was at rest, and drew it as soon as the mouse tilted the body:
   to WebKit a rotation of exactly 0 is no 3D at all, and it builds the layers another way.
   A 50th of a degree keeps the body in the state that works, and nobody can see it. */
const REST = 0.02;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = (v) => clamp(v, 0, 1);
const f3 = (v) => +v.toFixed(3);
const cq = (v) => `${f3(v)}cqw`;
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const LIGHT = norm([-0.45, -0.72, 0.5]);   // studio light, upper left, in front

const mqReduce = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const mqHover = typeof matchMedia === 'function' ? matchMedia('(hover: hover) and (pointer: fine)') : { matches: false };

/* ---------- shared loop ---------- */
let raf = 0, last = 0, scrollY = 0, vh = 800;
function loop(now) {
  const dt = clamp((now - last) / 1000, 0.001, 0.05);
  last = now;
  for (const p of ACTIVE) if (!p.step(dt, now)) { ACTIVE.delete(p); p.setLive(false); }
  raf = ACTIVE.size ? requestAnimationFrame(loop) : 0;
}
function wake(p) {
  if (!p.visible || !p.motion) return;
  if (!ACTIVE.has(p)) { ACTIVE.add(p); p.setLive(true); }
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
}
let io = null;
function observe(p) {
  if (typeof IntersectionObserver !== 'function') { p.visible = true; return; }
  if (!io) {
    io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const api = e.target.phone3d;
        const q = api && api._impl;
        if (!q) continue;
        q.visible = e.isIntersecting;
        if (q.visible) { q.measure(); wake(q); }
        else if (ACTIVE.delete(q)) q.setLive(false);
      }
    }, { rootMargin: '10% 0px' });
  }
  io.observe(p.el);
}
let bound = false;
function bindGlobals() {
  if (bound) return;
  bound = true;
  scrollY = window.scrollY;
  vh = window.innerHeight;
  window.addEventListener('scroll', () => {
    scrollY = window.scrollY;
    for (const p of ALL) if (p.mode === 'scroll' && p.visible) wake(p);
  }, { passive: true });
  window.addEventListener('resize', () => {
    vh = window.innerHeight;
    scrollY = window.scrollY;
    for (const p of ALL) { p.measure(); wake(p); }
  }, { passive: true });
  if (typeof ResizeObserver === 'function') {
    let t = 0;
    new ResizeObserver(() => {
      if (t) return;
      t = setTimeout(() => { t = 0; for (const p of ALL) p.measure(); }, 60);
    }).observe(document.documentElement);
  }
  const up = () => { for (const p of ALL) if (p.hold) { p.hold = false; wake(p); } };
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', up, true);
  if (mqReduce.addEventListener) mqReduce.addEventListener('change', () => { for (const p of [...ALL]) p.rebuild(); });
}

/* ---------- geometry ---------- */
function plane(cls, x, y, w, h, transform, shade, extra) {
  const el = document.createElement('i');
  el.className = `p3d__f ${cls}`;
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = `left:${cq(x - w / 2)};top:${cq(y - h / 2)};width:${cq(w)};height:${cq(h)};transform:${transform};${shade ? `--s:${f3(shade)};` : ''}${extra || ''}`;
  return el;
}
const lambert = (n) => Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
const shadeOf = (n) => 0.5 * (1 - lambert(n) / 0.92);

/* the rounded-rectangle outline of the frame as straight strips, each with its outward normal angle */
function outline() {
  const s = [];
  s.push({ cx: W / 2, cy: 0, len: W - 2 * R, a: -90, side: 'top' });
  s.push({ cx: W, cy: H / 2, len: H - 2 * R, a: 0, side: 'right' });
  s.push({ cx: W / 2, cy: H, len: W - 2 * R, a: 90, side: 'bottom' });
  s.push({ cx: 0, cy: H / 2, len: H - 2 * R, a: 180, side: 'left' });
  const corners = [[W - R, R, -90], [W - R, H - R, 0], [R, H - R, 90], [R, R, 180]];
  const d = (Math.PI / 2) / SEG;
  for (const [ox, oy, a0] of corners) {
    for (let k = 0; k < SEG; k++) {
      const a = (a0 * Math.PI) / 180 + (k + 0.5) * d;
      const rm = R * Math.cos(d / 2);
      // a little longer than the chord, so neighbours overlap and no seam can open
      s.push({ cx: ox + rm * Math.cos(a), cy: oy + rm * Math.sin(a), len: 2 * R * Math.sin(d / 2) + 0.3, a: (a * 180) / Math.PI });
    }
  }
  return s;
}

/* a small box (button) with the given faces, centre (cx, cy, cz), size (sx, sy, sz) */
function box(cls, cx, cy, cz, sx, sy, sz, faces) {
  const out = [];
  const z = (v) => cq(v);
  const F = {
    '+z': () => plane(cls + ' p3d__key--cap', cx, cy, sx, sy, `translateZ(${z(cz + sz / 2)})`, shadeOf([0, 0, 1])),
    '-z': () => plane(cls + ' p3d__key--cap', cx, cy, sx, sy, `translateZ(${z(cz - sz / 2)}) rotateY(180deg)`, 0.45),
    '-x': () => plane(cls, cx - sx / 2, cy, sz, sy, `translateZ(${z(cz)}) rotateY(-90deg)`, shadeOf([-1, 0, 0])),
    '+x': () => plane(cls, cx + sx / 2, cy, sz, sy, `translateZ(${z(cz)}) rotateY(90deg)`, shadeOf([1, 0, 0])),
    '-y': () => plane(cls + ' p3d__key--cap', cx, cy - sy / 2, sx, sz, `translateZ(${z(cz)}) rotateX(90deg)`, shadeOf([0, -1, 0])),
    '+y': () => plane(cls + ' p3d__key--cap', cx, cy + sy / 2, sx, sz, `translateZ(${z(cz)}) rotateX(-90deg)`, shadeOf([0, 1, 0])),
  };
  for (const f of faces) out.push(F[f]());
  return out;
}

function buildFrame() {
  const part = document.createElement('div');
  part.className = 'p3d__part p3d__frame';
  part.setAttribute('aria-hidden', 'true');
  for (const s of outline()) {
    const rad = (s.a * Math.PI) / 180;
    const n = [Math.cos(rad), Math.sin(rad), 0];
    const lit = lambert(n);
    const el = plane('p3d__side', s.cx, s.cy, s.len, T,
      `translateZ(${cq(-T / 2)}) rotateZ(${f3(s.a + 90)}deg) rotateX(90deg)`,
      shadeOf(n), `--h:${f3(Math.pow(lit / 0.92, 3) * 0.55)};`);
    // details on the straight walls (x runs along the wall: down on the right, right-to-left at the bottom)
    const add = (cls, css) => { const c = document.createElement('b'); c.className = cls; c.style.cssText = css; el.append(c); };
    const along = (y) => `${f3(((y - R) / s.len) * 100)}%`;
    if (s.side === 'left') { add('p3d__ant', `left:${along(R + 4)}`); add('p3d__ant', `left:${along(H - R - 6)}`); }
    if (s.side === 'right') {
      add('p3d__ant', `left:${along(R + 6)}`); add('p3d__ant', `left:${along(H - R - 4)}`);
      add('p3d__cc', `left:${along(0.62 * H)};width:${cq(0.085 * H)}`);
    }
    if (s.side === 'top') add('p3d__ant', 'left:22%');
    if (s.side === 'bottom') {
      add('p3d__port', 'left:50%');
      add('p3d__grille', `left:${cq((W - 2 * R) / 2 + 6.2 + 3)}`);
      add('p3d__grille', `left:${cq((W - 2 * R) / 2 - 6.2 - 3 - 13)}`);
      add('p3d__ant', 'left:12%'); add('p3d__ant', 'left:88%');
    }
    part.append(el);
  }
  // buttons: action, volume up, volume down (left); side button (right). Positions as devices.css
  const p = 0.62, bz = T * 0.42, cz = -T / 2;
  const keys = [[0.225, 0.065, -1], [0.315, 0.105, -1], [0.44, 0.105, -1], [0.33, 0.155, 1]];
  for (const [top, len, sideSign] of keys) {
    const cy = (top + len / 2) * H;
    const cx = sideSign < 0 ? -p / 2 : W + p / 2;
    const faces = sideSign < 0 ? ['-x', '+z', '-z', '-y', '+y'] : ['+x', '+z', '-z', '-y', '+y'];
    part.append(...box('p3d__key', cx, cy, cz, p, len * H, bz, faces));
  }
  return part;
}

function buildBack() {
  const part = document.createElement('div');
  part.className = 'p3d__part p3d__rear';
  part.setAttribute('aria-hidden', 'true');
  const back = document.createElement('i');
  back.className = 'p3d__f p3d__back';
  back.append(Object.assign(document.createElement('b'), { className: 'p3d__glass' }));
  part.append(back);

  // camera plateau, top left seen from the back (so top right in front coordinates)
  const PW = 47, PH = 48.5, PO = 4.7, LIFT = 1.9;
  const pcx = W - PO - PW / 2, pcy = PO + PH / 2;
  const zb = -T;                                         // back glass
  const flip = (z) => `translateZ(${cq(z)}) rotateY(180deg)`;
  for (const k of [1 / 3, 2 / 3]) part.append(plane('p3d__plateau p3d__plateau--wall', pcx, pcy, PW, PH, flip(zb - LIFT * k)));
  const top = plane('p3d__plateau', pcx, pcy, PW, PH, flip(zb - LIFT));
  const dot = (cls, bx, by, d) => {
    const c = document.createElement('b');
    c.className = cls;
    c.style.cssText = `left:${cq(bx - d / 2)};top:${cq(by - d / 2)};width:${cq(d)};height:${cq(d)}`;
    top.append(c);
  };
  dot('p3d__flash', 34.6, 7.4, 5.4);
  dot('p3d__lidar', 34.6, 41.2, 5.4);
  dot('p3d__mic', 24.2, 4.2, 1.2);
  part.append(top);
  // lenses: housings stand out of the plateau
  const D = 20.6;
  for (const [bx, by] of [[12.4, 12.6], [12.4, 35.9], [34.0, 24.25]]) {
    const x = W - PO - bx, y = PO + by;
    part.append(plane('p3d__ring', x, y, D, D, flip(zb - LIFT - 0.55)));
    part.append(plane('p3d__ring', x, y, D, D, flip(zb - LIFT - 1.1)));
    part.append(plane('p3d__lens', x, y, D, D, flip(zb - LIFT - 1.55)));
  }
  return part;
}

/* ---------- one phone ---------- */
class Phone {
  constructor(el) {
    this.el = el;
    this.visible = false;
    this.rx = 0; this.ry = 0; this.trx = 0; this.try = 0;
    this.turn = 0; this.flipped = false; this.anim = null;
    this.hold = false; this.cache = new Map();
    this.top = 0; this.h = 0; this.Wpx = 300;
    this.onEnter = this.onEnter.bind(this);
    this.onMove = this.onMove.bind(this);
    this.onLeave = this.onLeave.bind(this);
    this.onDown = this.onDown.bind(this);
    this.build();
  }

  build() {
    const el = this.el;
    const d = el.dataset;
    this.mode = ['tilt', 'scroll', 'turn'].includes(d.mode) ? d.mode : 'tilt';
    this.motion = !mqReduce.matches;
    this.phone = el.querySelector('.iphone');
    this.body = this.phone && this.phone.querySelector(':scope > .iphone__body');
    el.classList.add('p3d', `p3d--${this.mode}`);
    if (d.label) { el.setAttribute('role', 'group'); el.setAttribute('aria-label', d.label); }
    if (!this.body) return;
    // tilt only follows a mouse: on a touch screen the 3D body would never move, and
    // an iPhone can miss touches inside it, so the phone stays flat there
    this.is3d = (this.motion && (this.mode !== 'tilt' || mqHover.matches)) || this.mode === 'turn';
    if (!this.is3d) { observe(this); return; }                 // the flat devices.css phone, untouched

    el.classList.add('p3d--3d');
    const obj = this.obj = document.createElement('div');
    obj.className = 'p3d__obj';
    this.phone.insertBefore(obj, this.body);
    obj.append(this.body);                                     // a move, not a copy: live content keeps its state
    obj.append(buildFrame());
    if (this.mode === 'turn') obj.append(buildBack());

    this.shadow = document.createElement('i');
    this.shadow.className = 'p3d__shadow';
    this.shadow.setAttribute('aria-hidden', 'true');
    this.phone.insertBefore(this.shadow, obj);

    const screen = this.body.querySelector('.iphone__screen');
    if (screen && this.motion) {
      this.glare = document.createElement('i');
      this.glare.className = 'p3d__glare';
      this.glare.setAttribute('aria-hidden', 'true');
      screen.append(this.glare);
    }

    if (this.mode === 'turn') {
      const btn = this.btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'p3d__btn';
      btn.textContent = d.turnLabel || 'Draai om';
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', () => this.toggle());
      el.append(btn);
    }
    if (this.motion) {
      el.addEventListener('pointerenter', this.onEnter);
      el.addEventListener('pointermove', this.onMove);
      el.addEventListener('pointerleave', this.onLeave);
      el.addEventListener('pointerdown', this.onDown, true);
    }
    this.measure();
    if (this.mode === 'scroll' && this.motion) {
      const k = this.scrollPose();
      this.rx = this.trx = k.x; this.ry = this.try = k.y;
    }
    this.render(0);
    observe(this);
  }

  measure() {
    if (!this.phone) return;
    this.Wpx = this.phone.clientWidth || this.Wpx;
    if (this.mode !== 'scroll') return;
    const r = this.phone.getBoundingClientRect();
    this.top = r.top + window.scrollY;
    this.h = r.height;
    scrollY = window.scrollY;
  }

  /* scroll: from an angle while the top enters, facing you once the centre reaches 55% of the view */
  scrollPose() {
    const topV = this.top - scrollY;
    const start = vh, end = vh * 0.55 - this.h / 2;
    const p = clamp01((start - topV) / Math.max(1, start - end));
    const e = 1 - Math.pow(1 - p, 3);
    return { x: SCROLL_FROM.x * (1 - e), y: SCROLL_FROM.y * (1 - e) };
  }

  step(dt, now) {
    let moving = false;
    if (this.mode === 'scroll' && !this.pointerIn) {
      const k = this.scrollPose();
      this.trx = k.x; this.try = k.y;
    }
    const kk = 1 - Math.exp(-dt * (this.mode === 'scroll' ? 12 : 6.5));
    if (!this.hold) {
      this.rx += (this.trx - this.rx) * kk;
      this.ry += (this.try - this.ry) * kk;
    }
    if (Math.abs(this.trx - this.rx) > 0.005 || Math.abs(this.try - this.ry) > 0.005) moving = !this.hold;
    let lift = 0;
    if (this.anim) {
      const t = clamp01((now - this.anim.t0) / TURN_MS);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.turn = this.anim.from + (this.anim.to - this.anim.from) * e;
      lift = Math.sin(Math.PI * t);
      if (t >= 1) { this.anim = null; this.turn = this.flipped ? 180 : 0; lift = 0; }
      else moving = true;
    }
    this.render(lift);
    return moving;
  }

  set(el, prop, val) {
    let rec = this.cache.get(el);
    if (!rec) { rec = {}; this.cache.set(el, rec); }
    if (rec[prop] === val) return;
    rec[prop] = val;
    if (prop === 'o') el.style.opacity = val; else el.style.transform = val;
  }

  render(lift) {
    if (!this.obj) return;
    const rx = this.rx + lift * 5;
    let ry = this.turn + this.ry;
    if (Math.abs(rx) < REST && Math.abs(ry) < REST) ry = ry < 0 ? -REST : REST;
    const z = lift * this.Wpx * 0.12;
    this.set(this.obj, 't', z ? `translateZ(${z.toFixed(2)}px) rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg)`
      : `rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg)`);
    const a = (ry * Math.PI) / 180;
    const sx = 0.2 + 0.8 * Math.abs(Math.cos(a));
    // the shadow falls away from the side that turns towards you, and drops a little when lifted
    this.set(this.shadow, 't', `translate3d(${(-Math.sin(a) * 9).toFixed(2)}%, ${(rx * 0.35 + lift * 3).toFixed(2)}%, 0) scale(${sx.toFixed(3)}, ${(1 - lift * 0.04).toFixed(3)})`);
    this.set(this.shadow, 'o', (1 - lift * 0.35).toFixed(3));
    if (this.glare) {
      this.set(this.glare, 't', `translate3d(${(-this.ry * 1.6).toFixed(2)}%, ${(this.rx * 1.6).toFixed(2)}%, 0)`);
    }
  }

  setLive(on) {
    clearTimeout(this.liveT);
    if (on) this.el.classList.add('p3d--live');
    else this.liveT = setTimeout(() => this.el.classList.remove('p3d--live'), 400);
  }

  /* ---------- input ---------- */
  onEnter(e) {
    if (e.pointerType !== 'mouse' || !mqHover.matches) return;
    this.rect = this.phone.getBoundingClientRect();
    this.pointerIn = true;
  }
  onMove(e) {
    if (e.pointerType !== 'mouse' || !mqHover.matches || this.hold) return;
    if (this.mode === 'scroll' && this.scrollPose().y < -0.5) return;   // let the entrance finish first
    if (!this.rect) this.rect = this.phone.getBoundingClientRect();
    const r = this.rect;
    const nx = clamp((e.clientX - r.left) / r.width - 0.5, -0.6, 0.6);
    const ny = clamp((e.clientY - r.top) / r.height - 0.5, -0.6, 0.6);
    const k = this.mode === 'tilt' ? 1 : 0.55;
    this.try = nx * 2 * TILT_Y * k;
    this.trx = -ny * 2 * TILT_X * k;
    this.pointerIn = true;
    wake(this);
  }
  onLeave() {
    this.rect = null;
    this.pointerIn = false;
    if (this.hold) return;          // a drag that leaves the phone keeps its pose until release
    this.trx = 0; this.try = 0;
    wake(this);
  }
  onDown(e) {
    // a press inside the screen belongs to the content: freeze the tilt until release
    if (e.target.closest && e.target.closest('.iphone__screen')) this.hold = true;
  }

  toggle() {
    this.flipped = !this.flipped;
    this.btn.setAttribute('aria-pressed', String(this.flipped));
    // the hidden side must not take focus or clicks
    if (this.flipped) this.body.setAttribute('inert', ''); else this.body.removeAttribute('inert');
    if (!this.motion) {
      this.turn = this.flipped ? 180 : 0;
      this.render(0);
      return;
    }
    this.anim = { t0: performance.now(), from: this.turn, to: this.flipped ? 180 : 0 };
    wake(this);
  }

  destroy() {
    ACTIVE.delete(this);
    ALL.delete(this);
    if (io) io.unobserve(this.el);
    const el = this.el;
    el.removeEventListener('pointerenter', this.onEnter);
    el.removeEventListener('pointermove', this.onMove);
    el.removeEventListener('pointerleave', this.onLeave);
    el.removeEventListener('pointerdown', this.onDown, true);
    if (this.obj) {
      this.phone.insertBefore(this.body, this.obj);
      this.obj.remove();
      this.body.removeAttribute('inert');
    }
    if (this.shadow) this.shadow.remove();
    if (this.glare) this.glare.remove();
    if (this.btn) this.btn.remove();
    el.classList.remove('p3d', 'p3d--3d', 'p3d--live', 'p3d--tilt', 'p3d--scroll', 'p3d--turn');
    this.cache.clear();
  }
  rebuild() {
    const el = this.el;
    this.destroy();
    const fresh = new Phone(el);
    ALL.add(fresh);
    el.phone3d._impl = fresh;
  }
}

function api(p) {
  return {
    _impl: p,
    get flipped() { return this._impl.flipped; },
    turn(toBack) { const i = this._impl; if (i.mode === 'turn' && !!toBack !== i.flipped) i.toggle(); },
    destroy() { const i = this._impl; i.destroy(); DONE.delete(i.el); delete i.el.phone3d; },
  };
}

export function init(root = document) {
  const out = [];
  if (typeof document === 'undefined') return out;
  bindGlobals();
  const list = root.matches && root.matches('[data-phone3d]') ? [root] : [...root.querySelectorAll('[data-phone3d]')];
  for (const el of list) {
    if (DONE.has(el)) continue;
    DONE.add(el);
    const p = new Phone(el);
    ALL.add(p);
    el.phone3d = api(p);
    out.push(el.phone3d);
  }
  return out;
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => init(), { once: true });
  else init();
}
