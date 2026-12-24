/* ==========================================================================
   compare.js — before/after slider.

   <div data-compare data-label-before="Voor" data-label-after="Na">
     <img src="before.webp" alt="…">
     <img src="after.webp" alt="…">
   </div>

   The first image is "before" (left), the second "after" (right), revealed
   with clip-path. A real <input type="range"> carries keyboard and screen-
   reader use; pointer drags on the image move it too. On touch, only
   horizontal drags are captured, so the page keeps scrolling.

   Exports init(root). Auto-initialises on import. No dependencies.
   ========================================================================== */

const COMPARES = new WeakSet();
const SLOP = 6;
let uid = 0;

const reduceMQ = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false };

const KNOB = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9.5 7 4.5 12l5 5M14.5 7l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

class Compare {
  constructor(el) {
    this.el = el;
    const imgs = [...el.querySelectorAll(':scope > img, :scope > picture')];
    if (imgs.length < 2) { this.broken = true; return; }
    this.before = imgs[0];
    this.after = imgs[1];
    this.labelBefore = el.dataset.labelBefore || 'Voor';
    this.labelAfter = el.dataset.labelAfter || 'Na';
    this.value = clampPct(parseFloat(el.dataset.start ?? '50'));
    this.id = `cmp${++uid}`;
    this.build();
    this.bind();
    this.set(this.value, false);
  }

  build() {
    const el = this.el;
    el.classList.add('compare');
    if (el.dataset.ratio) el.style.setProperty('--cmp-ratio', el.dataset.ratio);
    el.classList.toggle('compare--ratio', !!el.dataset.ratio);
    this.before.classList.add('compare__img', 'compare__img--before');
    this.after.classList.add('compare__img', 'compare__img--after');
    for (const img of [this.before, this.after]) img.setAttribute('draggable', 'false');

    const mk = (tag, cls, html) => { const n = document.createElement(tag); n.className = cls; if (html) n.innerHTML = html; return n; };
    this.lb = mk('span', 'compare__label compare__label--before');
    this.lb.textContent = this.labelBefore;
    this.lb.setAttribute('aria-hidden', 'true');
    this.la = mk('span', 'compare__label compare__label--after');
    this.la.textContent = this.labelAfter;
    this.la.setAttribute('aria-hidden', 'true');

    this.range = document.createElement('input');
    this.range.type = 'range';
    this.range.className = 'compare__range';
    this.range.min = '0';
    this.range.max = '100';
    this.range.step = '1';
    this.range.id = this.id;
    this.range.setAttribute('aria-label', this.el.dataset.label || `${this.labelBefore} en ${this.labelAfter.toLowerCase()} vergelijken`);

    this.handle = mk('span', 'compare__handle');
    this.handle.setAttribute('aria-hidden', 'true');
    this.handle.appendChild(mk('span', 'compare__knob', KNOB));

    el.append(this.lb, this.la, this.range, this.handle);
  }

  bind() {
    this.onInput = () => this.set(parseFloat(this.range.value), false, true);
    this.onDown = this.onDown.bind(this);
    this.onMove = this.onMove.bind(this);
    this.onUp = this.onUp.bind(this);
    this.range.addEventListener('input', this.onInput);
    this.el.addEventListener('pointerdown', this.onDown);
    this.el.addEventListener('pointermove', this.onMove);
    this.el.addEventListener('pointerup', this.onUp);
    this.el.addEventListener('pointercancel', this.onUp);
    // iPhone: a sideways finger moves the handle, the page keeps still
    this.el.addEventListener('touchmove', (e) => {
      const g = this.g, t = e.touches[0];
      if (g && e.cancelable && (g.active || Math.abs(t.clientX - g.sx) > Math.abs(t.clientY - g.sy))) e.preventDefault();
    }, { passive: false });
    this.el.addEventListener('dragstart', (e) => e.preventDefault());
  }

  pctAt(clientX) {
    const r = this.el.getBoundingClientRect();
    return clampPct(((clientX - r.left) / r.width) * 100);
  }

  onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target === this.range) return;          // the hidden input never gets pointer events, but be safe
    this.g = { id: e.pointerId, type: e.pointerType, sx: e.clientX, sy: e.clientY, active: false };
    if (e.pointerType === 'mouse') {
      e.preventDefault();
      this.range.focus({ preventScroll: true });
      this.g.active = true;
      this.el.setPointerCapture(e.pointerId);
      this.el.classList.add('is-dragging');
      // a press away from the handle glides there; dragging from then on follows 1:1
      this.set(this.pctAt(e.clientX), true, true);
    }
  }

  onMove(e) {
    const g = this.g;
    if (!g || g.id !== e.pointerId) return;
    if (!g.active) {
      const dx = Math.abs(e.clientX - g.sx), dy = Math.abs(e.clientY - g.sy);
      if (dx < SLOP && dy < SLOP) return;
      if (dy > dx) { this.g = null; return; }    // vertical: let the page scroll
      g.active = true;
      this.el.setPointerCapture(e.pointerId);
      this.el.classList.add('is-dragging');
    }
    this.set(this.pctAt(e.clientX), false, true);
  }

  onUp(e) {
    const g = this.g;
    if (!g || g.id !== e.pointerId) return;
    this.g = null;
    this.el.classList.remove('is-dragging');
    // a tap (touch) without a drag moves the handle to that spot
    if (!g.active && e.type === 'pointerup') this.set(this.pctAt(e.clientX), true, true);
  }

  set(v, animate, user) {
    v = clampPct(v);
    this.value = v;
    const el = this.el;
    el.classList.toggle('is-gliding', !!animate && !reduceMQ.matches);
    if (animate) {
      clearTimeout(this.glideTimer);
      this.glideTimer = setTimeout(() => el.classList.remove('is-gliding'), 260);
    }
    el.style.setProperty('--cmp-pos', `${v}%`);
    this.range.value = String(Math.round(v));
    const r = Math.round(v);
    this.range.setAttribute('aria-valuetext', `${this.labelBefore} ${r}%, ${this.labelAfter.toLowerCase()} ${100 - r}%`);
    // labels step aside when the handle covers them
    el.classList.toggle('is-before-hidden', v < 18);
    el.classList.toggle('is-after-hidden', v > 82);
    if (user) el.dispatchEvent(new CustomEvent('compare:change', { bubbles: true, detail: { value: r } }));
  }

  destroy() {
    this.range.removeEventListener('input', this.onInput);
    this.el.removeEventListener('pointerdown', this.onDown);
    this.el.removeEventListener('pointermove', this.onMove);
    this.el.removeEventListener('pointerup', this.onUp);
    this.el.removeEventListener('pointercancel', this.onUp);
    this.lb.remove(); this.la.remove(); this.range.remove(); this.handle.remove();
    this.el.classList.remove('compare', 'compare--ratio', 'is-dragging', 'is-gliding', 'is-before-hidden', 'is-after-hidden');
    this.el.style.removeProperty('--cmp-pos');
    delete this.el.compare;
    COMPARES.delete(this.el);
  }
}

function clampPct(v) { return Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : 50; }

export function init(root = document) {
  const scope = root && root.querySelectorAll ? root : document;
  const els = [...scope.querySelectorAll('[data-compare]')];
  if (scope !== document && scope.matches && scope.matches('[data-compare]')) els.unshift(scope);
  const list = [];
  for (const el of els) {
    if (COMPARES.has(el)) continue;
    const c = new Compare(el);
    if (c.broken) continue;
    COMPARES.add(el);
    el.compare = {
      el,
      get value() { return c.value; },
      set: (v) => c.set(v, true, false),
      destroy: () => c.destroy(),
    };
    list.push(el.compare);
  }
  return list;
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => init(), { once: true });
  else init();
}
