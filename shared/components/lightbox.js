/* Lightbox: open an image large in a modal <dialog>, optionally inside the
   CSS iPhone from shared/devices.css. Without JS (or without <dialog>) the
   images simply stay where they are: no link, no download.

   <ul data-lightbox data-lightbox-frame="iphone" data-lightbox-label="Eerdere builds">
     <li><img src="a-800.webp" data-lightbox-src="a-1600.webp" alt="…"></li>
   </ul>

   Every <img> inside the element is one item (or only [data-lightbox-item]
   elements, when there are any). The module wraps each image in a real
   <button>, so Enter and Space open it. In the dialog: ←/→ (and Home/End)
   move, Esc or "Sluiten" closes, Tab stays inside, a horizontal swipe moves
   and a downward swipe closes. Focus returns to the image you were on. */

const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const EXPRESSIVE = 'cubic-bezier(0.4, 0.14, 0.3, 1)';
const PRODUCTIVE = 'cubic-bezier(0.2, 0, 0.38, 0.9)';

const STRINGS = {
  nl: {
    dialog: 'Afbeelding groot bekijken', open: 'Groot bekijken',
    close: 'Sluiten', prev: 'Vorige', next: 'Volgende',
    count: '%{n} van %{total}',
  },
  en: {
    dialog: 'Enlarged image', open: 'View larger',
    close: 'Close', prev: 'Previous', next: 'Next',
    count: '%{n} of %{total}',
  },
};
const fill = (s, o) => s.replace(/%\{(\w+)\}/g, (_, k) => o[k]);
const ms = (name, fallback) => {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const n = parseFloat(v);
  return Number.isFinite(n) ? (v.endsWith('ms') ? n : v.endsWith('s') ? n * 1000 : n) : fallback;
};
const inView = (r) => r.width > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;

const IPHONE = '<span class="iphone__btn iphone__btn--action"></span><span class="iphone__btn iphone__btn--vol-up"></span><span class="iphone__btn iphone__btn--vol-dn"></span><span class="iphone__btn iphone__btn--power"></span><span class="iphone__btn iphone__btn--camera"></span><div class="iphone__body"><div class="iphone__bezel"><div class="iphone__screen"></div></div></div>';

class Lightbox {
  constructor(group) {
    this.group = group;
    const lang = (group.dataset.lightboxLang || group.closest('[lang]')?.lang || 'nl').slice(0, 2);
    this.t = STRINGS[lang] || STRINGS.nl;
    this.frame = group.dataset.lightboxFrame === 'iphone' ? 'iphone' : 'none';
    this.label = group.dataset.lightboxLabel || this.t.dialog;

    const marked = group.querySelectorAll('[data-lightbox-item]');
    const imgs = [...(marked.length ? marked : group.querySelectorAll('img'))]
      .map((el) => (el.tagName === 'IMG' ? el : el.querySelector('img')))
      .filter(Boolean);
    this.items = imgs.map((img, i) => ({
      img,
      src: img.dataset.lightboxSrc || img.currentSrc || img.src,
      alt: img.alt || '',
      caption: img.dataset.lightboxCaption ?? img.alt ?? '',
      trigger: this.wrap(img, i),
    }));
    this.index = 0;
    this.isOpen = false;
    this.busy = null;

    const self = this;
    group.lightbox = {
      open: (i = 0) => self.open(i),
      close: () => self.close(),
      next: () => self.go(1),
      prev: () => self.go(-1),
      destroy: () => self.destroy(),
      get index() { return self.index; },
      get isOpen() { return self.isOpen; },
      get total() { return self.items.length; },
    };
  }

  wrap(img, i) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lightbox-trigger';
    btn.setAttribute('aria-haspopup', 'dialog');
    if (img.parentElement && img.parentElement.classList.contains('iphone__screen')) btn.classList.add('lightbox-trigger--fill');
    img.replaceWith(btn);
    btn.append(img);
    const sr = document.createElement('span');
    sr.className = 'lightbox-sr';
    sr.textContent = (img.alt ? ' ' : '') + this.t.open;
    btn.append(sr);
    btn.addEventListener('click', () => this.open(i));
    return btn;
  }

  build() {
    const d = document.createElement('dialog');
    d.className = 'lightbox' + (this.frame === 'iphone' ? ' lightbox--iphone' : '');
    d.setAttribute('aria-modal', 'true');
    d.setAttribute('aria-label', this.label);
    const many = this.items.length > 1;
    d.innerHTML =
      '<div class="lightbox__bg"></div>' +
      `<div class="lightbox__bar"><button type="button" class="lightbox__btn lightbox__close">${this.t.close}</button></div>` +
      '<div class="lightbox__stage"><figure class="lightbox__figure"><div class="lightbox__frame"></div>' +
      '<figcaption class="lightbox__caption" aria-hidden="true"></figcaption></figure></div>' +
      (many
        ? `<div class="lightbox__nav"><button type="button" class="lightbox__btn lightbox__prev">${this.t.prev}</button>` +
          '<p class="lightbox__count" aria-hidden="true"></p>' +
          `<button type="button" class="lightbox__btn lightbox__next">${this.t.next}</button></div>`
        : '<div class="lightbox__nav"></div>') +
      '<p class="lightbox-sr" aria-live="polite"></p>';

    const frame = d.querySelector('.lightbox__frame');
    const img = document.createElement('img');
    img.className = 'lightbox__img';
    img.decoding = 'async';
    if (this.frame === 'iphone') {
      const phone = document.createElement('div');
      phone.className = 'iphone lightbox__device';
      phone.innerHTML = IPHONE;
      phone.querySelector('.iphone__screen').append(img);
      frame.append(phone);
      this.screen = phone.querySelector('.iphone__screen');
    } else {
      frame.append(img);
      this.screen = img;
    }

    this.dialog = d;
    this.bg = d.querySelector('.lightbox__bg');
    this.stage = d.querySelector('.lightbox__stage');
    this.frameEl = frame;
    this.imgEl = img;
    this.captionEl = d.querySelector('.lightbox__caption');
    this.countEl = d.querySelector('.lightbox__count');
    this.liveEl = d.querySelector('p.lightbox-sr');
    this.chrome = [d.querySelector('.lightbox__bar'), d.querySelector('.lightbox__nav'), this.captionEl];
    this.closeBtn = d.querySelector('.lightbox__close');

    this.closeBtn.addEventListener('click', () => this.close());
    d.querySelector('.lightbox__prev')?.addEventListener('click', () => this.go(-1));
    d.querySelector('.lightbox__next')?.addEventListener('click', () => this.go(1));
    d.addEventListener('cancel', (e) => { e.preventDefault(); this.close(); });
    d.addEventListener('close', () => this.cleanup());
    d.addEventListener('keydown', (e) => this.onKey(e));
    d.addEventListener('click', (e) => {
      if (this.suppressClick) { this.suppressClick = false; return; }
      // a click on the dark around the picture closes, as in Photos
      if (e.target === d || e.target === this.stage || e.target === this.bg || e.target.classList.contains('lightbox__figure')) this.close();
    });
    this.bindSwipe();
    document.body.append(d);
  }

  // the big file, once: resolves when it is decoded and can be shown at once
  load(src) {
    this.loaded = this.loaded || new Map();
    if (!this.loaded.has(src)) {
      const im = new Image();
      im.decoding = 'async';
      im.src = src;
      this.loaded.set(src, im.decode().then(() => true, () => false));
    }
    return this.loaded.get(src);
  }

  show(i) {
    const it = this.items[i];
    this.index = i;
    // start with the thumbnail that is already on screen, swap in the big
    // file as soon as it is there, so opening never waits for the network
    const small = it.img.currentSrc || it.img.src;
    this.imgEl.src = small;
    if (it.src !== small) {
      this.load(it.src).then((ok) => { if (ok && this.index === i && this.isOpen) this.imgEl.src = it.src; });
    }
    this.imgEl.alt = it.alt;
    this.captionEl.textContent = it.caption;
    const n = { n: i + 1, total: this.items.length };
    if (this.countEl) this.countEl.textContent = fill(this.t.count, n);
    // the live region says where you are, then what you see
    this.liveEl.textContent = (this.items.length > 1 ? fill(this.t.count, n) + '. ' : '') + it.alt;
    for (const s of [-1, 1]) {
      const nb = this.items[(i + s + this.items.length) % this.items.length];
      if (nb !== it) this.load(nb.src);
    }
  }

  async ready() {
    try { await Promise.race([this.imgEl.decode(), new Promise((r) => setTimeout(r, 400))]); } catch (e) { /* show anyway */ }
  }

  lockScroll() {
    const html = document.documentElement;
    this.saved = { overflow: html.style.overflow, gutter: html.style.scrollbarGutter };
    if (innerWidth > html.clientWidth) html.style.scrollbarGutter = 'stable';
    html.style.overflow = 'hidden';
  }

  unlockScroll() {
    if (!this.saved) return;
    const html = document.documentElement;
    html.style.overflow = this.saved.overflow;
    html.style.scrollbarGutter = this.saved.gutter;
    this.saved = null;
  }

  // translate + scale that puts the big screen exactly over a thumbnail
  flipFrom(thumb) {
    const f = this.frameEl.getBoundingClientRect();
    const s = this.screen.getBoundingClientRect();
    if (!s.width || !thumb.width) return null;
    const k = thumb.width / s.width;
    const fc = [f.left + f.width / 2, f.top + f.height / 2];
    const sc = [s.left + s.width / 2, s.top + s.height / 2];
    const tc = [thumb.left + thumb.width / 2, thumb.top + thumb.height / 2];
    const tx = tc[0] - fc[0] - k * (sc[0] - fc[0]);
    const ty = tc[1] - fc[1] - k * (sc[1] - fc[1]);
    return `translate(${tx}px, ${ty}px) scale(${k})`;
  }

  async open(i = 0) {
    if (this.isOpen || !this.items[i]) return;
    if (!this.dialog) this.build();
    this.isOpen = true;
    this.returnTo = document.activeElement;
    this.show(i);
    await this.ready();
    this.lockScroll();
    this.dialog.showModal();
    this.closeBtn.focus({ preventScroll: true });
    this.group.dispatchEvent(new CustomEvent('lightbox:open', { bubbles: true, detail: { index: i } }));
    if (reduce.matches) return;

    const thumb = this.items[i].img.getBoundingClientRect();
    const from = inView(thumb) ? this.flipFrom(thumb) : null;
    const d4 = ms('--dur-4', 560);
    this.setThumb(i);
    this.bg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: d4 * 0.6, easing: PRODUCTIVE });
    this.frameEl.animate(
      from ? [{ transform: from }, { transform: 'none' }] : [{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }],
      { duration: from ? d4 * 0.85 : d4 * 0.5, easing: EXPRESSIVE },
    ).finished.then(() => this.setThumb(-1), () => this.setThumb(-1));
    for (const el of this.chrome) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: d4 * 0.5, delay: d4 * 0.35, easing: PRODUCTIVE, fill: 'backwards' });
  }

  // hide the thumbnail while its big copy flies out of it or back into it
  setThumb(i) {
    this.items.forEach((it, j) => { it.img.style.visibility = j === i ? 'hidden' : ''; });
  }

  async close() {
    if (!this.isOpen || this.closing) return;
    this.closing = true;
    this.busy = null;
    this.dialog.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    const it = this.items[this.index];
    if (!reduce.matches) {
      // measure without the drag offset, then start the flight from where the drag left it
      const cur = getComputedStyle(this.frameEl).transform;
      this.frameEl.style.transform = '';
      const thumb = it.img.getBoundingClientRect();
      const to = inView(thumb) ? this.flipFrom(thumb) : null;
      const d4 = ms('--dur-4', 560);
      const dur = to ? d4 * 0.7 : d4 * 0.4;
      for (const el of this.chrome) el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur * 0.4, easing: PRODUCTIVE, fill: 'forwards' });
      // after a drag down the dark is already half gone: fade on from there
      const bgFrom = getComputedStyle(this.bg).opacity;
      this.bg.animate([{ opacity: bgFrom }, { opacity: 0 }], { duration: dur, easing: PRODUCTIVE, fill: 'forwards' });
      if (to) this.setThumb(this.index);
      const a = this.frameEl.animate(
        to ? [{ transform: cur }, { transform: to }] : [{ opacity: 1, transform: cur }, { opacity: 0, transform: 'scale(.96)' }],
        { duration: dur, easing: EXPRESSIVE, fill: 'forwards' },
      );
      try { await a.finished; } catch (e) { /* cancelled */ }
    }
    this.dialog.close();
  }

  // runs on every close, also when the browser closes the dialog itself
  cleanup() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.closing = false;
    this.unlockScroll();
    this.setThumb(-1);
    this.dialog.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    this.frameEl.style.transform = '';
    this.bg.style.opacity = '';
    const it = this.items[this.index];
    const target = it.trigger.isConnected ? it.trigger : this.returnTo;
    if (target && target.focus) {
      const r = target.getBoundingClientRect();
      target.focus({ preventScroll: inView(r) });
    }
    this.group.dispatchEvent(new CustomEvent('lightbox:close', { bubbles: true, detail: { index: this.index } }));
  }

  finishMotion() {
    if (!this.dialog) return;
    this.dialog.getAnimations({ subtree: true }).forEach((a) => { try { a.finish(); } catch (e) { a.cancel(); } });
  }

  async go(step, fromDrag = 0) {
    const n = this.items.length;
    if (!this.isOpen || n < 2 || this.closing) return;
    const token = {};
    this.busy = token;
    const next = (this.index + step + n) % n;
    if (reduce.matches) {
      this.show(next);
      this.frameEl.style.transform = '';
      this.emitChange();
      return;
    }
    const w = this.frameEl.getBoundingClientRect().width || 300;
    const d3 = ms('--dur-3', 320);
    const start = fromDrag ? `translateX(${fromDrag}px)` : 'none';
    this.frameEl.style.transform = '';
    const out = this.frameEl.animate(
      [{ transform: start, opacity: 1 }, { transform: `translateX(${-step * Math.max(w * 0.5, 80)}px)`, opacity: 0 }],
      { duration: d3 * 0.55, easing: PRODUCTIVE, fill: 'forwards' },
    );
    try { await out.finished; } catch (e) { return; }
    if (this.busy !== token) return;
    this.show(next);
    await this.ready();
    if (this.busy !== token) return;
    out.cancel();
    this.frameEl.animate(
      [{ transform: `translateX(${step * Math.max(w * 0.35, 60)}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: d3, easing: EXPRESSIVE },
    );
    this.emitChange();
  }

  emitChange() {
    this.group.dispatchEvent(new CustomEvent('lightbox:change', { bubbles: true, detail: { index: this.index } }));
  }

  onKey(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const n = this.items.length;
    if (e.key === 'ArrowRight') { e.preventDefault(); this.go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); this.go(-1); }
    else if (e.key === 'Home' && n > 1 && this.index !== 0) { e.preventDefault(); this.go(-this.index); }
    else if (e.key === 'End' && n > 1 && this.index !== n - 1) { e.preventDefault(); this.go(n - 1 - this.index); }
    else if (e.key === 'Tab') {
      // keep Tab inside the dialog, also past the last button
      const f = [...this.dialog.querySelectorAll('button')].filter((b) => !b.disabled && b.offsetParent !== null);
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || !this.dialog.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }

  bindSwipe() {
    const st = this.stage;
    let p = null;
    st.addEventListener('pointerdown', (e) => {
      if (p || e.button !== 0 || e.target.closest('button')) return;
      p = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), axis: null, dx: 0, dy: 0 };
    });
    st.addEventListener('pointermove', (e) => {
      if (!p || e.pointerId !== p.id) return;
      p.dx = e.clientX - p.x;
      p.dy = e.clientY - p.y;
      if (!p.axis) {
        if (Math.hypot(p.dx, p.dy) < 8) return;
        p.axis = Math.abs(p.dx) > Math.abs(p.dy) ? 'x' : 'y';
        if (p.axis === 'x' && this.items.length < 2) p.axis = 'none';
        try { st.setPointerCapture(p.id); } catch (err) { /* ignore */ }
        this.finishMotion();
      }
      if (reduce.matches) return;
      if (p.axis === 'x') this.frameEl.style.transform = `translateX(${p.dx}px)`;
      else if (p.axis === 'y' && p.dy > 0) {
        this.frameEl.style.transform = `translateY(${p.dy}px) scale(${1 - Math.min(p.dy / 2000, 0.12)})`;
        this.bg.style.opacity = String(1 - Math.min(p.dy / 500, 0.6));
      }
    });
    const end = (e, cancelled) => {
      if (!p || e.pointerId !== p.id) return;
      const { axis, dx, dy, t } = p;
      p = null;
      if (!axis) return;
      this.suppressClick = true;
      setTimeout(() => { this.suppressClick = false; }, 0);
      const v = (axis === 'x' ? Math.abs(dx) : dy) / Math.max(1, performance.now() - t);
      const w = this.frameEl.getBoundingClientRect().width;
      if (!cancelled && axis === 'x' && (Math.abs(dx) > Math.min(90, w * 0.25) || (v > 0.5 && Math.abs(dx) > 24))) {
        this.go(dx < 0 ? 1 : -1, reduce.matches ? 0 : dx);
      } else if (!cancelled && axis === 'y' && (dy > 120 || (v > 0.6 && dy > 40))) {
        this.close();
      } else {
        // not far enough: spring back
        const cur = this.frameEl.style.transform;
        this.frameEl.style.transform = '';
        this.bg.style.opacity = '';
        if (cur && !reduce.matches) this.frameEl.animate([{ transform: cur }, { transform: 'none' }], { duration: ms('--dur-3', 320), easing: EXPRESSIVE });
      }
    };
    st.addEventListener('pointerup', (e) => end(e, false));
    st.addEventListener('pointercancel', (e) => end(e, true));
  }

  destroy() {
    if (this.isOpen) { this.dialog.close(); }
    this.items.forEach((it) => {
      if (it.trigger.isConnected) it.trigger.replaceWith(it.img);
      it.img.style.visibility = '';
    });
    this.dialog?.remove();
    delete this.group.lightbox;
    delete this.group.dataset.lightboxReady;
  }
}

export function init(root = document) {
  if (typeof HTMLDialogElement !== 'function' || !('showModal' in HTMLDialogElement.prototype)) return [];
  const out = [];
  const groups = root.matches?.('[data-lightbox]') ? [root] : [...root.querySelectorAll('[data-lightbox]')];
  for (const g of groups) {
    if (g.lightbox) continue;
    g.dataset.lightboxReady = '';
    const lb = new Lightbox(g);
    if (!lb.items.length) { lb.destroy(); continue; }
    out.push(g.lightbox);
  }
  return out;
}

init();
