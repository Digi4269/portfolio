/* ==========================================================================
   flipbook.js — magazine viewer with a 3D page turn.

   <div data-flipbook data-pages="p1.webp,p2.webp,…" data-ratio="210/297"
        aria-label="Tijdschrift Sensa, 36 pagina's"></div>

   Wide container: two-page spreads, cover alone on the right, back cover
   alone on the left. Narrow container (< data-breakpoint, default 700px):
   one page at a time. Turn by dragging a page, clicking the left/right half,
   the buttons, or ArrowLeft/ArrowRight while focused. Reduced motion: a
   short crossfade instead of the 3D turn.

   A page entry may end in #left or #right to show half of a spread image.
   Optional: data-folios (printed page numbers, 0 = cover), data-total
   (count used in "van N"), data-back-cover (folio labelled "Achterkant"),
   data-spreads="folio" (pair pages as printed), data-alts.
   Exports init(root). Auto-initialises on import. No dependencies.
   ========================================================================== */

const BOOKS = new WeakSet();
const PERSPECTIVE = 5;            // perspective distance in page widths (spread)
const PERSPECTIVE_SINGLE = 6;     // … and for one page at a time
const FLICK = 0.35;               // px/ms: a release this fast always wins
const DRAG_SLOP = 7;              // px before a press becomes a drag

const reduceMQ = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false, addEventListener() {}, removeEventListener() {} };

const ICON_PREV = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="M14.5 5.5 8 12l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_NEXT = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="M9.5 5.5 16 12l-6.5 6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/* ---------- small math helpers ---------- */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;

function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t) => ((ax * t + bx) * t + cx) * t;
  const sy = (t) => ((ay * t + by) * t + cy) * t;
  const dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const e = sx(t) - x;
      if (Math.abs(e) < 1e-5) return sy(t);
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    let lo = 0, hi = 1;
    t = x;
    for (let i = 0; i < 24; i++) {
      if (sx(t) < x) lo = t; else hi = t;
      t = (lo + hi) / 2;
    }
    return sy(t);
  };
}
const easeExpressive = cubicBezier(0.4, 0.14, 0.3, 1);
/* Cubic Hermite from 0 to 1 that starts with slope s and lands with slope 0,
   so a released page keeps the speed the pointer gave it. */
const hermite = (s) => (t) => s * t + (3 - 2 * s) * t * t + (s - 2) * t * t * t;

function parseRatio(v) {
  if (!v) return 210 / 297;
  const [a, b] = String(v).split('/').map(Number);
  const r = b ? a / b : a;
  return r > 0 ? r : 210 / 297;
}
function parseMs(v, fallback) {
  v = (v || '').trim();
  const n = parseFloat(v);
  if (!isFinite(n)) return fallback;
  return /ms$/.test(v) ? n : /s$/.test(v) ? n * 1000 : n;
}
function el(tag, cls, html) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html) n.innerHTML = html;
  return n;
}

/* ========================================================================== */
class Flipbook {
  constructor(root) {
    this.el = root;
    this.srcs = (root.dataset.pages || '').split(',').map((s) => s.trim()).filter(Boolean);
    this.total = this.srcs.length;
    // optional: real page numbers (0 = cover), printed page count, alt texts
    const folios = root.dataset.folios ? root.dataset.folios.split(',').map((v) => parseInt(v, 10)) : null;
    this.folios = folios && folios.length === this.total && folios.every(Number.isFinite) ? folios : null;
    const printed = parseInt(root.dataset.total, 10);
    this.printed = Number.isFinite(printed) && printed > 0 ? printed : null;
    // optional: the folio of the back cover ("Achterkant"); an empty attribute means the highest folio
    const back = root.dataset.backCover;
    this.back = this.folios && back != null
      ? (back.trim() === '' ? Math.max(...this.folios) : parseInt(back, 10))
      : null;
    this.alts = root.dataset.alts ? root.dataset.alts.split('|').map((v) => v.trim()) : [];
    this.title = root.dataset.title || 'SENSA-magazine';
    this.layout = this.folios && root.dataset.spreads === 'folio' ? this.folioLayout() : null;
    this.ratio = parseRatio(root.dataset.ratio);
    this.breakpoint = parseFloat(root.dataset.breakpoint) || 700;
    this.imgs = new Map();
    this.mode = null;
    this.spread = 0;
    this.page = clamp((parseInt(root.dataset.start, 10) || 1) - 1, 0, Math.max(0, this.total - 1));
    this.turn = null;        // active turn: {a, b, la, ra, lb, rb, p}
    this.busy = false;       // a turn, drag or fade is running
    this.queue = [];
    this.heading = null; // spread a committed turn (plus queued turns) will end on
    this.ptr = null;
    this.raf = 0;
    this.reduced = reduceMQ.matches;
    this.uid = 'fb' + Math.random().toString(36).slice(2, 8);

    this.build();
    this.bind();
    this.applyWidth(root.clientWidth || this.breakpoint);
    this.ro = new ResizeObserver((entries) => {
      const w = entries[0].contentRect.width;
      if (w > 0) this.applyWidth(w);
    });
    this.ro.observe(root);
  }

  /* ---------- DOM ---------- */
  build() {
    const r = this.el;
    r.classList.add('flipbook');
    if (!r.hasAttribute('tabindex')) r.tabIndex = 0;
    if (!r.hasAttribute('role')) r.setAttribute('role', 'region');
    r.setAttribute('aria-roledescription', r.dataset.roledescription || 'tijdschrift');
    this.saved = r.innerHTML;
    r.innerHTML = '';

    this.stage = el('div', 'flipbook__stage');
    this.book = el('div', 'flipbook__book');
    this.base = this.makeSpread(true);
    this.fade = this.makeSpread(false);
    this.fade.el.classList.add('flipbook__spread--fade');
    this.book.append(this.base.el, this.fade.el);
    this.stage.append(this.book);

    const bar = el('div', 'flipbook__bar');
    this.prevBtn = el('button', 'flipbook__btn flipbook__btn--prev', ICON_PREV);
    this.nextBtn = el('button', 'flipbook__btn flipbook__btn--next', ICON_NEXT);
    this.prevBtn.type = this.nextBtn.type = 'button';
    this.prevBtn.setAttribute('aria-label', 'Vorige pagina');
    this.nextBtn.setAttribute('aria-label', 'Volgende pagina');
    this.status = el('p', 'flipbook__status');
    this.status.setAttribute('aria-live', 'polite');
    this.status.id = this.uid + '-status';
    bar.append(this.prevBtn, this.status, this.nextBtn);

    const hint = el('span', 'flipbook__sr');
    hint.id = this.uid + '-hint';
    hint.textContent = 'Blader met de pijltjestoetsen of sleep een pagina om.';
    r.setAttribute('aria-describedby', [r.getAttribute('aria-describedby'), hint.id].filter(Boolean).join(' '));

    r.append(this.stage, bar, hint);
  }

  makeSpread(withLeaf) {
    const s = { el: el('div', 'flipbook__spread') };
    s.bedL = el('div', 'flipbook__bed flipbook__bed--l');
    s.bedR = el('div', 'flipbook__bed flipbook__bed--r');
    s.slotL = el('div', 'flipbook__page flipbook__page--l');
    s.slotR = el('div', 'flipbook__page flipbook__page--r');
    s.el.append(s.bedL, s.bedR, s.slotL, s.slotR);
    if (withLeaf) s.el.append(el('div', 'flipbook__ring'));
    if (withLeaf) {
      s.castL = el('div', 'flipbook__cast flipbook__cast--l', '<i></i>');
      s.castR = el('div', 'flipbook__cast flipbook__cast--r', '<i></i>');
      s.leaf = el('div', 'flipbook__leaf');
      s.front = el('div', 'flipbook__face flipbook__face--front', '<span class="flipbook__gloss"></span><span class="flipbook__curl"></span>');
      s.back = el('div', 'flipbook__face flipbook__face--back', '<span class="flipbook__gloss"></span><span class="flipbook__curl"></span>');
      s.leaf.append(s.front, s.back);
      s.el.append(s.castL, s.castR, s.leaf);
      s.castLi = s.castL.firstChild;
      s.castRi = s.castR.firstChild;
      s.frontGloss = s.front.children[0];
      s.frontCurl = s.front.children[1];
      s.backGloss = s.back.children[0];
      s.backCurl = s.back.children[1];
    }
    return s;
  }

  /* ---------- geometry of the book ---------- */
  get single() { return this.mode === 'single'; }
  count() {
    if (this.single) return this.total;
    return this.layout ? this.layout.length : Math.floor(this.total / 2) + 1;
  }
  spreadOf(page) {
    if (this.single) return page;
    if (this.layout) return Math.max(0, this.layout.findIndex(([l, r]) => l === page || r === page));
    return Math.floor((page + 1) / 2);
  }
  firstPage(s) {
    if (this.single) return s;
    if (this.layout) { const [l, r] = this.layout[s]; return l ?? r; }
    return Math.max(0, 2 * s - 1);
  }
  pagesOf(s) {
    if (this.single) return [null, s < this.total ? s : null];
    if (this.layout) return this.layout[s] ? [...this.layout[s]] : [null, null];
    const l = s === 0 ? null : 2 * s - 1;
    const r = 2 * s < this.total ? 2 * s : null;
    return [l != null && l < this.total ? l : null, r];
  }
  shiftOf(s) {
    if (this.single) return 0;
    const [l, r] = this.pagesOf(s);
    // centre a lone page only at the ends (cover, back cover); inside the book a missing page leaves its side empty
    if (this.layout && s > 0 && s < this.count() - 1) return 0;
    return l == null ? -25 : r == null ? 25 : 0;
  }
  /** data-spreads="folio": pair pages as printed (odd folio left, even right, cover alone) */
  folioLayout() {
    const spreads = new Map();
    this.folios.forEach((f, i) => {
      const k = f === 0 ? 0 : Math.ceil(f / 2);
      const pair = spreads.get(k) || [null, null];
      if (f === 0 || f % 2 === 0) pair[1] = i; else pair[0] = i;
      spreads.set(k, pair);
    });
    return [...spreads.keys()].sort((a, b) => a - b).map((k) => spreads.get(k));
  }
  duration() {
    return parseMs(getComputedStyle(this.el).getPropertyValue('--fb-duration'), 640);
  }

  applyWidth(w) {
    const mode = w < this.breakpoint ? 'single' : 'spread';
    if (mode === this.mode) return;
    this.abort();
    this.mode = mode;
    this.el.dataset.mode = mode;
    this.el.style.setProperty('--fb-aspect', String(this.ratio * (mode === 'spread' ? 2 : 1)));
    this.setSpread(this.spreadOf(this.page), true);
  }

  /* ---------- images (one <img> per page, moved between slots) ---------- */
  img(i) {
    let img = this.imgs.get(i);
    if (!img) {
      const [url, frag] = this.srcs[i].split('#');
      img = new Image();
      img.decoding = 'async';
      img.draggable = false;
      img.className = 'flipbook__img';
      img.alt = this.altOf(i);
      if (frag === 'left' || frag === 'right') img.dataset.half = frag;
      img.src = url;
      this.imgs.set(i, img);
    }
    return img;
  }
  put(slot, i) {
    const cur = slot.querySelector('img');
    if (i == null) {
      if (cur) cur.remove();
      slot.classList.add('is-empty');
      return;
    }
    const img = this.img(i);
    if (cur !== img) {
      if (cur) cur.remove();
      slot.prepend(img);
    }
    slot.classList.remove('is-empty');
  }
  preload(s) {
    for (let k = s - 1; k <= s + 1; k++) {
      if (k < 0 || k >= this.count()) continue;
      for (const i of this.pagesOf(k)) if (i != null) this.img(i);
    }
  }
  fill(layer, s) {
    const [l, r] = this.pagesOf(s);
    this.put(layer.slotL, l);
    this.put(layer.slotR, r);
    layer.bedL.style.opacity = l == null ? 0 : 1;
    layer.bedR.style.opacity = r == null ? 0 : 1;
    layer.el.style.transform = `translateX(${this.shiftOf(s)}%)`;
    layer.el.dataset.has = (l == null ? '' : 'l') + (r == null ? '' : 'r');
  }

  /* ---------- resting state ---------- */
  setSpread(s, silent = false) {
    s = clamp(s, 0, this.count() - 1);
    const changed = s !== this.spread || silent;
    this.spread = s;
    this.page = this.firstPage(s);
    this.fill(this.base, s);
    this.preload(s);
    if (!this.queue.length) this.heading = null;
    this.updateUI(this.heading ?? s);
    if (changed && !silent) {
      const pages = this.single ? [s] : this.pagesOf(s);
      this.el.dispatchEvent(new CustomEvent('flipbook:change', {
        bubbles: true,
        detail: { page: this.page, pages, total: this.total, folios: pages.map((i) => (i == null ? null : this.folio(i))) },
      }));
    }
  }
  /** counter + buttons. s = the spread being shown, or the one a committed turn is heading to */
  updateUI(s = this.spread) {
    const canPrev = s > 0, canNext = s < this.count() - 1;
    this.prevBtn.disabled = !canPrev;
    this.nextBtn.disabled = !canNext;
    this.el.classList.toggle('can-prev', canPrev);
    this.el.classList.toggle('can-next', canNext);
    const idx = (this.single ? [s] : this.pagesOf(s)).filter((i) => i != null);
    this.status.textContent = this.label(idx);
  }

  /* ---------- page numbers ---------- */
  /** the printed page number of image i (0 = cover), or i + 1 without data-folios */
  folio(i) { return this.folios ? this.folios[i] : i + 1; }

  altOf(i) {
    if (this.alts[i]) return this.alts[i];
    if (!this.folios) return `Pagina ${i + 1}`;
    const f = this.folio(i);
    if (f === 0) return `${this.title}, omslag`;
    return f === this.back ? `${this.title}, achterkant` : `${this.title}, pagina ${f}`;
  }

  /** "Omslag" · "Pagina 23 van 34" · "Pagina 23–24 van 34" · "Pagina 21 en 23 van 34" · "Achterkant" */
  label(idx) {
    if (!this.folios) return `Pagina ${idx.map((i) => i + 1).join('–')} van ${this.total}`;
    const inner = this.folios.filter((f) => f !== 0 && f !== this.back);
    const of = ` van ${this.printed || (inner.length ? Math.max(...inner) : this.total)}`;
    const nums = idx.map((i) => this.folio(i)).filter((f) => f !== 0 && f !== this.back);
    if (!nums.length) return idx.some((i) => this.folio(i) === this.back) ? 'Achterkant' : 'Omslag';
    if (nums.length === 1) return `Pagina ${nums[0]}${of}`;
    const [a, b] = nums;
    return b === a + 1 ? `Pagina ${a}–${b}${of}` : `Pagina ${a} en ${b}${of}`;
  }

  /* ---------- the turning leaf ---------- */
  beginTurn(a) {
    const b = a + 1;
    const [la, ra] = this.pagesOf(a);
    const [lb, rb] = this.pagesOf(b);
    const L = this.base;
    this.pageW = this.book.clientWidth / (this.single ? 1 : 2);
    this.put(L.slotL, la);
    this.put(L.slotR, rb);
    this.put(L.front, ra);
    this.put(L.back, lb);
    L.bedL.style.opacity = la == null ? 0 : 1;
    L.bedR.style.opacity = rb == null ? 0 : 1;
    L.castL.style.visibility = la == null ? 'hidden' : '';
    L.castR.style.visibility = rb == null ? 'hidden' : '';
    this.turn = { a, b, la, ra, lb, rb, p: 0, sa: this.shiftOf(a), sb: this.shiftOf(b) };
    this.preload(b);
    this.el.classList.add('is-turning');
  }

  renderTurn(p) {
    const T = this.turn;
    if (!T) return;
    T.p = p;
    const L = this.base;
    const single = this.single;
    const deg = -(single ? 90 : 180) * p;
    const rad = (deg * Math.PI) / 180;
    const c = Math.cos(rad), s = Math.sin(rad);
    const W = this.pageW || 1;
    const P = W * (single ? PERSPECTIVE_SINGLE : PERSPECTIVE);
    const lift = Math.sin(Math.PI * p);              // 0 → 1 → 0

    L.leaf.style.transform = `perspective(${P.toFixed(1)}px) rotateY(${deg.toFixed(3)}deg)`;

    const showBack = !single && p > 0.5;
    L.front.style.opacity = showBack ? 0 : 1;
    L.back.style.opacity = showBack ? 1 : 0;
    if (showBack) {
      L.backGloss.style.opacity = ((1 + c) * 0.5).toFixed(3);
      L.backCurl.style.opacity = lift.toFixed(3);
    } else {
      L.frontGloss.style.opacity = ((1 - c) * (single ? 0.42 : 0.5)).toFixed(3);
      L.frontCurl.style.opacity = lift.toFixed(3);
    }

    // where the free edge of the leaf lands on screen, measured from the spine
    const xe = (W * c * P) / (P + W * s);

    // shadow the lifted leaf throws on the page underneath
    if (xe >= 0) {
      L.castRi.style.transform = `translateX(${xe.toFixed(1)}px) scaleX(${(0.1 + 0.42 * lift).toFixed(3)})`;
      L.castRi.style.opacity = Math.min(1, lift * 1.5).toFixed(3);
      L.castLi.style.transform = `scaleX(${(0.04 + 0.1 * lift).toFixed(3)})`;
      L.castLi.style.opacity = (lift * 0.7).toFixed(3);
    } else {
      L.castLi.style.transform = `translateX(${xe.toFixed(1)}px) scaleX(${(0.1 + 0.42 * lift).toFixed(3)})`;
      L.castLi.style.opacity = Math.min(1, lift * 1.5).toFixed(3);
      L.castRi.style.transform = `scaleX(${(0.04 + 0.1 * lift).toFixed(3)})`;
      L.castRi.style.opacity = (lift * 0.7).toFixed(3);
    }

    if (!single) {
      // cover/back cover sit centred; slide the book while the page turns
      if (T.sa !== T.sb) L.el.style.transform = `translateX(${lerp(T.sa, T.sb, p).toFixed(3)}%)`;
      // an empty half only gets its drop shadow once the leaf lies (almost) flat on it
      if (T.la == null) L.bedL.style.opacity = clamp((p - 0.86) / 0.14, 0, 1).toFixed(3);
      if (T.rb == null) L.bedR.style.opacity = clamp((0.14 - p) / 0.14, 0, 1).toFixed(3);
    }
  }

  endTurn(p) {
    const T = this.turn;
    if (!T) return;
    this.turn = null;
    this.el.classList.remove('is-turning', 'is-dragging');
    const L = this.base;
    L.leaf.style.transform = '';
    this.put(L.front, null);
    this.put(L.back, null);
    this.setSpread(p >= 1 ? T.b : T.a);
  }

  animate(from, to, dur, ease) {
    cancelAnimationFrame(this.raf);
    return new Promise((resolve) => {
      const t0 = performance.now();
      this.stopAnim = () => { cancelAnimationFrame(this.raf); this.raf = 0; resolve(false); };
      const step = (now) => {
        const k = clamp((now - t0) / dur, 0, 1);
        this.renderTurn(from + (to - from) * ease(k));
        if (k < 1) this.raf = requestAnimationFrame(step);
        else { this.raf = 0; this.stopAnim = null; resolve(true); }
      };
      this.raf = requestAnimationFrame(step);
    });
  }

  /* finish whatever is running, instantly (resize, goTo, destroy) */
  abort() {
    this.queue.length = 0;
    this.heading = null;
    if (this.stopAnim) this.stopAnim();
    if (this.fadeAnims) { this.fadeAnims.forEach((a) => a.finish()); }
    if (this.ptr && this.ptr.dragging) {
      try { this.stage.releasePointerCapture(this.ptr.id); } catch (e) { /* not captured */ }
    }
    this.ptr = null;
    if (this.turn) this.endTurn(this.turn.p >= 0.5 ? 1 : 0);
    this.busy = false;
  }

  /* ---------- turning ---------- */
  async turnBy(dir) {
    if (!this.total) return;
    if (this.busy) {
      const h = (this.heading ?? this.spread) + dir;
      if (this.queue.length < 2 && !(this.ptr && this.ptr.dragging) && h >= 0 && h < this.count()) {
        this.queue.push(dir);
        this.heading = h;
        this.updateUI(h);
      }
      return;
    }
    const to = this.spread + dir;
    if (to < 0 || to >= this.count()) return;
    if (!this.queue.length) this.heading = to;
    this.updateUI(this.heading ?? to);
    if (this.reduced) return this.crossfade(to);
    this.busy = true;
    this.beginTurn(Math.min(this.spread, to));
    const p0 = dir > 0 ? 0 : 1, p1 = 1 - p0;
    this.renderTurn(p0);
    const dur = this.duration() * (this.queue.length ? 0.62 : 1);
    const done = await this.animate(p0, p1, dur, easeExpressive);
    if (!done) return;
    this.endTurn(p1);
    this.next_();
  }
  next_() {
    this.busy = false;
    if (this.queue.length) this.turnBy(this.queue.shift());
  }

  async crossfade(to) {
    this.busy = true;
    this.fill(this.fade, to);
    this.fade.el.classList.add('is-on');
    const opts = { duration: 180, easing: 'linear', fill: 'forwards' };
    const a = this.fade.el.animate([{ opacity: 0 }, { opacity: 1 }], opts);
    const b = this.base.el.animate([{ opacity: 1 }, { opacity: 0 }], opts);
    this.fadeAnims = [a, b];
    try { await a.finished; } catch (e) { /* cancelled */ }
    this.fadeAnims = null;
    this.setSpread(to);
    a.cancel(); b.cancel();
    this.fade.el.classList.remove('is-on');
    this.next_();
  }

  /* ---------- public API ---------- */
  next() { this.turnBy(1); }
  prev() { this.turnBy(-1); }
  goTo(page) {
    page = clamp(Math.round(page) || 0, 0, Math.max(0, this.total - 1));
    const target = this.spreadOf(page);
    if (target === this.spread) return;
    if (Math.abs(target - this.spread) === 1 && !this.busy) return this.turnBy(target - this.spread);
    this.abort();
    if (this.reduced) { this.updateUI(target); return this.crossfade(target); }
    this.setSpread(target);
  }

  /* ---------- input ---------- */
  bind() {
    this.on = [];
    const add = (t, type, fn, opt) => { t.addEventListener(type, fn, opt); this.on.push([t, type, fn, opt]); };
    add(this.prevBtn, 'click', () => this.prev());
    add(this.nextBtn, 'click', () => this.next());
    add(this.el, 'keydown', (e) => this.onKey(e));
    add(this.stage, 'pointerdown', (e) => this.onDown(e));
    add(this.stage, 'pointermove', (e) => this.onMove(e));
    add(this.stage, 'pointerup', (e) => this.onUp(e));
    add(this.stage, 'pointercancel', (e) => this.onCancel(e));
    add(this.stage, 'lostpointercapture', (e) => { if (e.target === this.stage) this.onCancel(e); });
    add(this.stage, 'dragstart', (e) => e.preventDefault());
    this.onMQ = (e) => { this.reduced = e.matches; };
    reduceMQ.addEventListener('change', this.onMQ);
  }

  onKey(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key;
    if (k === 'ArrowRight' || k === 'PageDown') this.next();
    else if (k === 'ArrowLeft' || k === 'PageUp') this.prev();
    else if (k === 'Home') this.goTo(0);
    else if (k === 'End') this.goTo(this.total - 1);
    else return;
    e.preventDefault();
  }

  spineX() {
    const r = this.base.el.getBoundingClientRect();
    return this.single ? r.left : r.left + r.width / 2;
  }

  onDown(e) {
    if (this.ptr || (e.pointerType === 'mouse' && e.button !== 0) || !this.total) return;
    const r = this.base.el.getBoundingClientRect();
    this.ptr = {
      id: e.pointerId, type: e.pointerType,
      x0: e.clientX, y0: e.clientY,
      side: this.single
        ? (e.clientX >= r.left + r.width / 2 ? 'r' : 'l')
        : (e.clientX >= r.left + r.width / 2 ? 'r' : 'l'),
      dragging: false, moved: false, samples: [],
    };
  }

  onMove(e) {
    const q = this.ptr;
    if (!q || e.pointerId !== q.id) return;
    const dx = e.clientX - q.x0, dy = e.clientY - q.y0;
    if (!q.dragging) {
      if (q.moved || (Math.abs(dx) < DRAG_SLOP && Math.abs(dy) < DRAG_SLOP)) return;
      q.moved = true;
      if (Math.abs(dy) > Math.abs(dx)) {          // vertical: leave it to the page
        if (q.type !== 'mouse') this.ptr = null;
        return;
      }
      if (this.busy) return;
      let dir;
      if (this.single) dir = dx < 0 ? 1 : -1;
      else dir = q.side === 'r' ? (dx < 0 ? 1 : 0) : (dx > 0 ? -1 : 0);
      const to = this.spread + dir;
      if (!dir || to < 0 || to >= this.count()) return;
      q.dir = dir;
      if (this.reduced) { q.swipe = true; return; }
      try { this.stage.setPointerCapture(q.id); } catch (err) { /* ignore */ }
      q.dragging = true;
      this.busy = true;
      this.beginTurn(Math.min(this.spread, to));
      const W = this.pageW;
      const spine = this.spineX();
      const grab = this.single
        ? (dir > 0 ? q.x0 - spine : W - (q.x0 - spine))
        : (dir > 0 ? q.x0 - spine : spine - q.x0);
      q.weff = Math.max(grab, W * 0.45);
      this.el.classList.add('is-dragging');
    }
    if (!q.dragging) return;
    const p = this.progressFor(dx);
    this.renderTurn(p);
    const t = e.timeStamp || performance.now();
    q.samples.push({ t, x: e.clientX, p });
    while (q.samples.length > 2 && t - q.samples[0].t > 90) q.samples.shift();
  }

  progressFor(dx) {
    const q = this.ptr;
    const k = dx / q.weff;
    if (this.single) {
      const c = q.dir > 0 ? clamp(1 + k, 0, 1) : clamp(k, 0, 1);
      return Math.acos(c) / (Math.PI / 2);
    }
    const c = q.dir > 0 ? clamp(1 + k, -1, 1) : clamp(-1 + k, -1, 1);
    return Math.acos(c) / Math.PI;
  }

  onUp(e) {
    const q = this.ptr;
    if (!q || e.pointerId !== q.id) return;
    this.ptr = null;
    const dx = e.clientX - q.x0;
    if (q.swipe) {                                  // reduced motion swipe
      if (Math.abs(dx) > 40) this.turnBy(q.dir);
      return;
    }
    if (!q.dragging) {
      if (!q.moved) (q.side === 'r' ? this.next() : this.prev());
      return;
    }
    try { this.stage.releasePointerCapture(q.id); } catch (err) { /* ignore */ }
    this.release(q);
  }

  onCancel(e) {
    const q = this.ptr;
    if (!q || e.pointerId !== q.id) return;
    this.ptr = null;
    if (q.dragging) { q.cancel = true; this.release(q); }
  }

  async release(q) {
    const T = this.turn;
    if (!T) { this.busy = false; return; }
    const p = T.p;
    const s = q.samples;
    let vx = 0, vp = 0;
    if (s.length >= 2) {
      const a = s[0], b = s[s.length - 1], dt = Math.max(1, b.t - a.t);
      vx = (b.x - a.x) / dt;
      vp = (b.p - a.p) / dt;
    }
    const toward = q.dir > 0 ? -vx : vx;          // + = moving to complete
    const done = q.dir > 0 ? p : 1 - p;
    let complete;
    if (q.cancel) complete = false;
    else if (toward > FLICK) complete = done > 0.02;
    else if (toward < -FLICK) complete = false;
    else complete = done > 0.5;
    const target = complete ? (q.dir > 0 ? 1 : 0) : (q.dir > 0 ? 0 : 1);
    if (complete) { this.heading = target >= 1 ? T.b : T.a; this.updateUI(this.heading); }
    const dist = Math.abs(target - p);
    this.el.classList.remove('is-dragging');
    if (dist > 0.002) {
      const D = this.duration();
      const dur = clamp(D * (0.3 + 0.7 * dist), 160, D);
      const v = target > p ? vp : -vp;              // progress/ms in the right direction
      const slope = clamp((v * dur) / dist, 0, 2.5);
      const ok = await this.animate(p, target, dur, hermite(slope));
      if (!ok) return;
    }
    this.endTurn(target);
    this.next_();
  }

  destroy() {
    this.abort();
    this.ro.disconnect();
    this.on.forEach(([t, type, fn, opt]) => t.removeEventListener(type, fn, opt));
    reduceMQ.removeEventListener('change', this.onMQ);
    const r = this.el;
    r.innerHTML = this.saved;
    r.classList.remove('flipbook', 'can-prev', 'can-next', 'is-turning', 'is-dragging');
    r.removeAttribute('data-mode');
    r.style.removeProperty('--fb-aspect');
    BOOKS.delete(r);
    delete r.flipbook;
  }
}

/* ========================================================================== */
export function init(root = document) {
  const out = [];
  const list = root.matches && root.matches('[data-flipbook]')
    ? [root]
    : root.querySelectorAll('[data-flipbook]');
  list.forEach((node) => {
    if (BOOKS.has(node)) return;
    BOOKS.add(node);
    const fb = new Flipbook(node);
    const api = {
      el: node,
      next: () => fb.next(),
      prev: () => fb.prev(),
      goTo: (i) => fb.goTo(i),
      destroy: () => fb.destroy(),
      get page() { return fb.page; },
      get total() { return fb.total; },
    };
    node.flipbook = api;
    out.push(api);
  });
  return out;
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => init(), { once: true });
  else init();
}
