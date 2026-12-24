/* ==========================================================================
   swipe-demo.js — a playable mini SwipeLibrary (SwipeClean) inside a phone.

   <div class="swipe-demo" data-swipe-demo data-lang="nl"
        data-images="a.webp,b.webp,c.webp"></div>

   Mirrors the real app (src/components/SwipeCard.js):
   - the card follows the pointer 1:1, vertical movement damped to 30%
   - tilt: ±15° over ±1 screen width
   - commit at 30% of the screen width; stamp + tint fade in linearly to it
   - fly-off 200 ms; early release springs back (Animated.spring friction 5)
   - undo flies the card back in from the side it left (history of 50)
   Added for the web: velocity-aware release (a flick commits below the
   threshold, a fling back cancels above it), buttons and keyboard,
   aria-live announcements and a reduced-motion path.

   Exports init(root). Auto-initialises on import. No dependencies.
   ========================================================================== */

const DEMOS = new WeakSet();

/* --- feel, taken from the app ------------------------------------------- */
const TILT_DEG = 15;          // rotate interpolation: ±SCREEN_WIDTH → ±15deg
const COMMIT = 0.3;           // SWIPE_THRESHOLD = SCREEN_WIDTH * 0.3
const Y_DAMP = 0.3;           // pan.setValue({ y: gesture.dy * 0.3 })
const EXIT_MS = 200;          // EXIT_DURATION
const EXIT_DIST = 1.5;        // toValue x: ±SCREEN_WIDTH * 1.5
const ENTER_MS = 240;         // undo fly-in (app: 200 ms; a touch longer reads better at this size)
const SPRING_K = 230.2;       // Animated.spring tension 40 → stiffness (origami)
const SPRING_C = 16;          // friction 5 → damping (origami)
const MAX_HISTORY = 50;       // AppContext MAX_HISTORY
/* --- web additions ---------------------------------------------------- */
const FLICK_MIN = 0.3;        // px/ms, lower bound of the flick speed
const FLICK_W = 0.0012;       // … or 1.2 screen widths per second, whichever is higher
const SLOP_TOUCH = 8;         // px before a touch becomes a horizontal drag
const SLOP_MOUSE = 4;
const VMAX = 6;               // px/ms, cap for release velocity
const FINISH_DELAY = 1100;    // ms on "Helemaal klaar!" before the Prullenbak opens

const reduceMQ = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false, addEventListener() {}, removeEventListener() {} };

/* --- strings (from the app's i18n files: src/i18n/nl.js and en.js) ------ */
const STRINGS = {
  nl: {
    region: 'Speelbare demo van SwipeLibrary',
    keep: 'BEWAREN', trash: 'WEG',                 // stamps on the card
    // button labels: shown in capitals (CSS), read as written; [visible, hidden suffix]
    btnTrash: ['Weg', ''], btnUndo: ['Ongedaan', ' maken'], btnKeep: ['Bewaren', ''],
    kept: '%{count} bewaard', trashed: '%{count} weggegooid', left: '%{count} over',
    stack: "Foto's beoordelen",
    photo: 'Foto %{n} van %{total}',
    help: "Sleep een foto naar rechts om hem te bewaren of naar links om hem weg te gooien. De pijltjestoetsen werken ook. Z of Backspace maakt de laatste keuze ongedaan.",
    tabs: ['Prullenbak', 'Swipe', 'Duplicaten', 'Statistieken'],
    tabsLabel: 'Tabbladen',
    trashTitle: 'Prullenbak',
    items: ['%{count} item', '%{count} items'],
    trashList: "Weggegooide foto's",
    deleteAll: 'Alles verwijderen (%{count})',
    confirmTitle: 'Alles definitief verwijderen?',
    confirmMsg: ['Dit verwijdert %{count} foto permanent van je apparaat. Dit kan niet ongedaan worden gemaakt.',
                 "Dit verwijdert %{count} foto's permanent van je apparaat. Dit kan niet ongedaan worden gemaakt."],
    cancel: 'Annuleren', confirm: 'Alles verwijderen',
    doneTitle: 'Klaar',
    doneMsg: "Alle foto's in de prullenbak zijn definitief verwijderd. In deze demo gelukkig niet echt.",
    emptyTitle: 'Prullenbak is leeg',
    emptyMsg: "Veeg foto's naar links op het Swipe-scherm om ze hier toe te voegen.",
    finishedTitle: 'Helemaal klaar!',
    finishedMsg: "Je hebt al je foto's doorgenomen. Ga naar de Prullenbak om verwijderingen te bevestigen.",
    restart: 'Opnieuw',
    saidKeep: 'Bewaard.', saidTrash: 'Weggegooid.', saidUndo: 'Ongedaan gemaakt.',
    saidLeft: ['Nog %{count} foto.', "Nog %{count} foto's."],
    saidFinished: "Alle foto's bekeken. De prullenbak staat open.",
    saidDeleted: ['%{count} foto verwijderd.', "%{count} foto's verwijderd."],
    saidReset: "Opnieuw begonnen. %{count} foto's.",
  },
  en: {
    region: 'Playable SwipeLibrary demo',
    keep: 'KEEP', trash: 'TRASH',
    btnTrash: ['Trash', ''], btnUndo: ['Undo', ''], btnKeep: ['Keep', ''],
    kept: '%{count} kept', trashed: '%{count} trashed', left: '%{count} left',
    stack: 'Review photos',
    photo: 'Photo %{n} of %{total}',
    help: 'Drag a photo to the right to keep it or to the left to trash it. The arrow keys work too. Z or Backspace undoes the last choice.',
    tabs: ['Trash', 'Swipe', 'Duplicates', 'Stats'],
    tabsLabel: 'Tabs',
    trashTitle: 'Trash Pile',
    items: ['%{count} item', '%{count} items'],
    trashList: 'Trashed photos',
    deleteAll: 'Delete All (%{count})',
    confirmTitle: 'Delete All Permanently?',
    confirmMsg: ['This will permanently remove %{count} photo from your device. This cannot be undone.',
                 'This will permanently remove %{count} photos from your device. This cannot be undone.'],
    cancel: 'Cancel', confirm: 'Delete All',
    doneTitle: 'Done',
    doneMsg: 'All trashed photos have been permanently deleted. Not really, this is a demo.',
    emptyTitle: 'Trash Pile is Empty',
    emptyMsg: 'Swipe photos to the left on the Swipe screen to add them here.',
    finishedTitle: 'All Done!',
    finishedMsg: "You've gone through all your photos. Check the Trash Pile to confirm deletions.",
    restart: 'Start over',
    saidKeep: 'Kept.', saidTrash: 'Trashed.', saidUndo: 'Undone.',
    saidLeft: ['%{count} photo left.', '%{count} photos left.'],
    saidFinished: 'All photos reviewed. The Trash Pile is open.',
    saidDeleted: ['%{count} photo deleted.', '%{count} photos deleted.'],
    saidReset: 'Started over. %{count} photos.',
  },
};

// the accessible name is the visible label (+ an optional visually hidden suffix), so it always contains the visible text
const label = ([shown, extra]) =>
  `<span class="sd__label">${shown}${extra ? `<span class="sd__sr">${extra}</span>` : ''}</span>`;
const fmt = (s, vars) => s.replace(/%\{(\w+)\}/g, (_, k) => (k in vars ? vars[k] : ''));
const plural = (pair, count) => fmt(pair[count === 1 ? 0 : 1], { count });
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const sign = (v) => (v < 0 ? -1 : 1);
const easeOutCubic = (p) => 1 - Math.pow(1 - p, 3);
const easeInOutCubic = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
let uid = 0;

/* --- icons (inline SVG, stroke/fill = currentColor) ---------------------- */
const svg = (body, vb = '0 0 24 24') =>
  `<svg viewBox="${vb}" aria-hidden="true" focusable="false">${body}</svg>`;
const ICON = {
  close: svg('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  check: svg('<path d="M5 12.6l4.6 4.6L19.2 7.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'),
  undo: svg('<path d="M240 424v-96c116.4 0 159.39 33.76 208 96 0-119.23-39.57-240-208-240V88L64 256z" fill="currentColor"/>', '0 0 512 512'),
  photos: svg('<rect x="7" y="7" width="13.5" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M4 15.5V6a2 2 0 0 1 2-2h10.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>'),
  refresh: svg('<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4.6h-4.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'),
  tabTrash: svg('<path d="M4.5 6.5h15M9.5 6.5V4.8c0-.7.5-1.3 1.2-1.3h2.6c.7 0 1.2.6 1.2 1.3v1.7M6.5 6.5l.9 12.3c.1 1 .9 1.7 1.9 1.7h5.4c1 0 1.8-.7 1.9-1.7l.9-12.3M10 10.5v6M14 10.5v6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'),
  tabSwipe: svg('<path d="M16 3.5L20 7.5l-4 4M19.5 7.5H5M8 12.5l-4 4 4 4M4.5 16.5H19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'),
  tabCopy: svg('<rect x="8.5" y="8.5" width="12" height="12" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M15.5 8.5V5.7c0-1.2-1-2.2-2.2-2.2H5.7c-1.2 0-2.2 1-2.2 2.2v7.6c0 1.2 1 2.2 2.2 2.2h2.8" fill="none" stroke="currentColor" stroke-width="1.6"/>'),
  tabStats: svg('<path d="M5 20.5v-6M10 20.5V9.5M15 20.5V4M20 20.5v-9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'),
};

/* ======================================================================== */

class SwipeDemo {
  constructor(el) {
    this.el = el;
    this.lang = STRINGS[el.dataset.lang] ? el.dataset.lang : 'nl';
    this.t = STRINGS[this.lang];
    this.images = (el.dataset.images || '').split(',').map((s) => s.trim()).filter(Boolean);
    this.alts = (el.dataset.alts || '').split('|').map((s) => s.trim());
    this.captions = el.dataset.captions ? el.dataset.captions.split('|').map((s) => s.trim()) : null;
    this.n = this.images.length;
    this.index = 0;
    this.decisions = [];
    this.history = [];
    this.purged = new Set();
    this.live = new Map();      // idx → card in the stack (top + next)
    this.flying = new Set();    // cards leaving the screen
    this.running = new Set();   // cards with an animation
    this.view = 'swipe';
    this.reduced = reduceMQ.matches;
    this.g = null;              // current gesture
    this.W = 0;
    this.id = `sd${++uid}`;
    this.originalHTML = el.innerHTML;

    this.frame = this.frame.bind(this);
    this.onDown = this.onDown.bind(this);
    this.onMove = this.onMove.bind(this);
    this.onUp = this.onUp.bind(this);
    this.onCancel = this.onCancel.bind(this);
    this.onKey = this.onKey.bind(this);
    this.onClick = this.onClick.bind(this);
    this.onMotionPref = () => { this.reduced = reduceMQ.matches; this.el.classList.toggle('sd--reduced', this.reduced); };

    this.build();
    this.bind();
    this.measure();
    this.sync();
    this.update();
    this.setupHint();
  }

  /* ---------- DOM ---------- */
  build() {
    const t = this.t, id = this.id;
    const el = this.el;
    // iOS lays two alert buttons side by side, or stacks them (cancel last) when the labels are long
    const stackAlert = t.cancel.length + t.confirm.length > 20;
    const btnCancel = `<button type="button" class="sd__alert-btn sd__alert-btn--cancel" data-act="cancel">${t.cancel}</button>`;
    const btnDelete = `<button type="button" class="sd__alert-btn sd__alert-btn--destructive" data-act="delete">${t.confirm}</button>`;
    el.classList.add('swipe-demo');
    el.classList.toggle('sd--reduced', this.reduced);
    if (!el.hasAttribute('role')) el.setAttribute('role', 'region');
    if (!el.hasAttribute('aria-label') && !el.hasAttribute('aria-labelledby')) el.setAttribute('aria-label', t.region);
    if (!el.hasAttribute('lang')) el.setAttribute('lang', this.lang);

    el.innerHTML = `
<div class="sd__app">
  <div class="sd__main">
    <div class="sd__view sd__view--swipe is-active" data-view="swipe">
      <div class="sd__top">
        <p class="sd__stats"><span class="sd__stat sd__stat--keep"></span><span class="sd__stat sd__stat--trash"></span></p>
        <span class="sd__left">${ICON.photos}<span class="sd__left-n"></span></span>
      </div>
      <div class="sd__stack" tabindex="0" role="group" aria-roledescription="${t.stack}" aria-describedby="${id}-help">
        <div class="sd__base" aria-hidden="true"></div>
        <div class="sd__finished">
          <p class="sd__h1">${t.finishedTitle}</p>
          <p class="sd__msg">${t.finishedMsg}</p>
          <p class="sd__sum"><span class="sd__stat sd__stat--keep"></span><span class="sd__stat sd__stat--trash"></span></p>
        </div>
      </div>
      <div class="sd__actions">
        <button type="button" class="sd__btn sd__btn--trash" data-act="trash">
          <span class="sd__circle">${ICON.close}</span>${label(t.btnTrash)}
        </button>
        <button type="button" class="sd__btn sd__btn--undo" data-act="undo">
          <span class="sd__circle">${ICON.undo}</span>${label(t.btnUndo)}
        </button>
        <button type="button" class="sd__btn sd__btn--keep" data-act="keep">
          <span class="sd__circle">${ICON.check}</span>${label(t.btnKeep)}
        </button>
      </div>
    </div>

    <div class="sd__view sd__view--trash" data-view="trash">
      <div class="sd__head">
        <div>
          <p class="sd__title" tabindex="-1">${t.trashTitle}</p>
          <p class="sd__sub"></p>
        </div>
        <button type="button" class="sd__outline" data-act="reset">${t.restart}</button>
      </div>
      <ul class="sd__grid" aria-label="${t.trashList}"></ul>
      <div class="sd__empty">
        <p class="sd__h2"></p>
        <p class="sd__msg"></p>
        <button type="button" class="sd__restart" data-act="reset">${ICON.refresh}<span>${t.restart}</span></button>
      </div>
      <button type="button" class="sd__delete" data-act="confirm"></button>
    </div>
  </div>

  <div class="sd__tabs" role="group" aria-label="${t.tabsLabel}">
    <button type="button" class="sd__tab" data-tab="trash">${ICON.tabTrash}<span>${t.tabs[0]}</span></button>
    <button type="button" class="sd__tab" data-tab="swipe" aria-current="page">${ICON.tabSwipe}<span>${t.tabs[1]}</span></button>
    <span class="sd__tab sd__tab--inert" aria-hidden="true">${ICON.tabCopy}<span>${t.tabs[2]}</span></span>
    <span class="sd__tab sd__tab--inert" aria-hidden="true">${ICON.tabStats}<span>${t.tabs[3]}</span></span>
  </div>
  <span class="sd__home" aria-hidden="true"></span>

  <div class="sd__scrim" hidden>
    <div class="sd__alert" role="alertdialog" aria-modal="true" aria-labelledby="${id}-at" aria-describedby="${id}-am">
      <div class="sd__alert-body">
        <p class="sd__alert-title" id="${id}-at">${t.confirmTitle}</p>
        <p class="sd__alert-msg" id="${id}-am"></p>
      </div>
      <div class="sd__alert-btns${stackAlert ? ' sd__alert-btns--stack' : ''}">${stackAlert ? btnDelete + btnCancel : btnCancel + btnDelete}</div>
    </div>
  </div>

  <p class="sd__sr" id="${id}-help">${t.help}</p>
  <p class="sd__sr" aria-live="polite" aria-atomic="true"></p>
</div>`;

    const q = (s) => el.querySelector(s);
    this.app = q('.sd__app');
    this.views = { swipe: q('.sd__view--swipe'), trash: q('.sd__view--trash') };
    this.stack = q('.sd__stack');
    this.statKeep = el.querySelectorAll('.sd__stat--keep');
    this.statTrash = el.querySelectorAll('.sd__stat--trash');
    this.leftN = q('.sd__left-n');
    this.btn = { trash: q('[data-act="trash"]'), undo: q('[data-act="undo"]'), keep: q('[data-act="keep"]') };
    this.tabs = { trash: q('[data-tab="trash"]'), swipe: q('[data-tab="swipe"]') };
    this.trashTitle = q('.sd__title');
    this.trashSub = q('.sd__sub');
    this.grid = q('.sd__grid');
    this.empty = q('.sd__empty');
    this.deleteBtn = q('.sd__delete');
    this.scrim = q('.sd__scrim');
    this.alertMsg = q('.sd__alert-msg');
    this.live_ = el.querySelector('[aria-live]');
  }

  bind() {
    const s = this.stack;
    // Fingers go through touch events: on an iPhone the browser may take a pointer away
    // halfway to scroll the page (pointercancel), a prevented touchmove stays with the card.
    const fingers = 'ontouchstart' in window;
    const pen = (fn) => (e) => { if (!fingers || e.pointerType !== 'touch') fn(e); };
    s.addEventListener('pointerdown', pen(this.onDown));
    s.addEventListener('pointermove', pen(this.onMove));
    s.addEventListener('pointerup', pen(this.onUp));
    s.addEventListener('pointercancel', pen(this.onCancel));
    if (fingers) this.bindTouch(s);
    // implicit touch capture moving from the card to the stack fires (bubbling) lostpointercapture
    // on the card: only a capture lost by the stack itself ends the gesture
    s.addEventListener('lostpointercapture', (e) => { if (e.target === s) this.onCancel(e); });
    s.addEventListener('dragstart', (e) => e.preventDefault());
    this.el.addEventListener('keydown', this.onKey);
    this.el.addEventListener('click', this.onClick);
    reduceMQ.addEventListener('change', this.onMotionPref);
    if (typeof ResizeObserver === 'function') {
      this.ro = new ResizeObserver(() => this.measure());
      this.ro.observe(this.el);
    } else {
      window.addEventListener('resize', () => this.measure());
    }
  }

  measure() {
    this.W = this.el.clientWidth || 300;
  }

  /* ---------- cards ---------- */
  makeCard(i) {
    const t = this.t;
    const el = document.createElement('div');
    el.className = 'sd__card';
    el.innerHTML = `
<div class="sd__card-inner">
  <img alt="" draggable="false" decoding="${i ? 'async' : 'sync'}">
  <div class="sd__ov sd__ov--keep" aria-hidden="true"><div class="sd__badge"><span class="sd__badge-t">${t.keep}</span><span class="sd__badge-n"></span></div></div>
  <div class="sd__ov sd__ov--trash" aria-hidden="true"><div class="sd__badge"><span class="sd__badge-t">${t.trash}</span><span class="sd__badge-n"></span></div></div>
</div>`;
    const img = el.querySelector('img');
    img.src = this.images[i];
    img.alt = this.alts[i] || fmt(t.photo, { n: i + 1, total: this.n });
    if (this.captions && this.captions[i]) {
      const pill = document.createElement('span');
      pill.className = 'sd__pill';
      pill.textContent = this.captions[i];
      el.firstElementChild.appendChild(pill);
    }
    const card = {
      idx: i, el, img,
      keep: el.querySelector('.sd__ov--keep'),
      trash: el.querySelector('.sd__ov--trash'),
      keepN: el.querySelector('.sd__ov--keep .sd__badge-n'),
      trashN: el.querySelector('.sd__ov--trash .sd__badge-n'),
      x: 0, y: 0, anim: null, stamp: 0,
    };
    // next cards go underneath in DOM order too
    this.stack.appendChild(el);
    return card;
  }

  render(c) {
    const W = this.W || 1;
    const rot = this.reduced ? 0 : clamp(c.x / W, -1, 1) * TILT_DEG;
    c.el.style.transform = `translate3d(${c.x.toFixed(2)}px, ${c.y.toFixed(2)}px, 0) rotate(${rot.toFixed(3)}deg)`;
    const th = W * COMMIT;
    let k = clamp(c.x / th, 0, 1);
    let r = clamp(-c.x / th, 0, 1);
    if (c.stamp > 0) k = 1;          // reduced-motion commit: show the stamp, no travel
    if (c.stamp < 0) r = 1;
    c.keep.style.opacity = k;
    c.trash.style.opacity = r;
  }

  /** keep the DOM at exactly [top, next] + whatever is still flying.
      defer: build a missing *next* card after the fly-off, so the first frames of the exit stay light */
  sync(defer = false) {
    clearTimeout(this.syncTimer);
    const want = [this.index, this.index + 1].filter((i) => i < this.n);
    for (const [i, c] of this.live) {
      if (!want.includes(i)) { this.stop(c); c.el.remove(); this.live.delete(i); }
    }
    for (const i of want) {
      if (this.live.has(i)) continue;
      if (defer && i !== this.index) this.syncTimer = setTimeout(() => this.sync(), EXIT_MS + 30);
      else this.live.set(i, this.makeCard(i));
    }
    for (const [i, c] of this.live) {
      const top = i === this.index;
      c.el.classList.toggle('is-top', top);
      c.el.classList.toggle('is-next', !top);
      if (top) c.el.removeAttribute('aria-hidden'); else c.el.setAttribute('aria-hidden', 'true');
      this.render(c);
    }
    // the next card must sit under the top card in DOM order as well
    const top = this.live.get(this.index), next = this.live.get(this.index + 1);
    if (top && next && next.el.compareDocumentPosition(top.el) & Node.DOCUMENT_POSITION_PRECEDING) {
      this.stack.insertBefore(next.el, top.el);
    }
    // warm the cache for the card after next
    for (let i = this.index + 2; i < Math.min(this.n, this.index + 4); i++) {
      const im = new Image(); im.decoding = 'async'; im.src = this.images[i];
    }
  }

  /* ---------- animation ---------- */
  stop(c) { c.anim = null; this.running.delete(c); }

  tween(c, x1, y1, dur, ease, done) {
    c.anim = { type: 'tween', t0: performance.now(), dur, x0: c.x, y0: c.y, x1, y1, ease, done };
    this.kick(c);
  }

  spring(c, vx = 0, vy = 0, done) {
    if (this.reduced) {
      this.tween(c, 0, 0, 140, easeOutCubic, done);
      return;
    }
    c.anim = { type: 'spring', vx: vx * 1000, vy: vy * 1000, last: performance.now(), done };
    this.kick(c);
  }

  kick(c) {
    this.running.add(c);
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  frame(now) {
    this.raf = 0;
    for (const c of this.running) {
      const a = c.anim;
      if (!a) { this.running.delete(c); continue; }
      let finished = false;
      if (a.type === 'tween') {
        const p = clamp((now - a.t0) / a.dur, 0, 1);
        const e = a.ease(p);
        c.x = a.x0 + (a.x1 - a.x0) * e;
        c.y = a.y0 + (a.y1 - a.y0) * e;
        finished = p >= 1;
      } else {
        // damped spring, semi-implicit Euler in small fixed steps
        let dt = Math.min(0.064, Math.max(0, (now - a.last) / 1000));
        a.last = now;
        const h = 1 / 240;
        while (dt > 1e-6) {
          const s = Math.min(h, dt);
          a.vx += (-SPRING_K * c.x - SPRING_C * a.vx) * s;
          a.vy += (-SPRING_K * c.y - SPRING_C * a.vy) * s;
          c.x += a.vx * s;
          c.y += a.vy * s;
          dt -= s;
        }
        if (Math.abs(c.x) < 0.25 && Math.abs(c.y) < 0.25 && Math.abs(a.vx) < 6 && Math.abs(a.vy) < 6) {
          c.x = 0; c.y = 0; finished = true;
        }
      }
      this.render(c);
      if (finished) {
        this.stop(c);
        if (a.done) a.done();
      }
    }
    if (this.running.size && !this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  /* ---------- gestures ---------- */
  bindTouch(s) {
    // its own kind of id: on an iPhone a touch and its pointer share one number, and the
    // pointer loses its capture just before touchend, which would cancel the swipe
    const as = (e, t) => ({ pointerId: `touch-${t.identifier}`, pointerType: 'touch', clientX: t.clientX, clientY: t.clientY, timeStamp: e.timeStamp, target: t.target });
    const mine = (e) => (this.g && this.g.type === 'touch' ? [...e.changedTouches].find((t) => `touch-${t.identifier}` === this.g.id) : null);
    s.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) this.onDown(as(e, e.changedTouches[0]));
      else if (this.g) this.release(this.g, 0, 0);            // a second finger: zooming, not swiping
    }, { passive: true });
    s.addEventListener('touchmove', (e) => {
      const t = mine(e);
      if (!t) return;
      const g = this.g;
      const sideways = Math.abs(t.clientX - g.sx) > Math.abs(t.clientY - g.sy);
      if ((g.active || sideways) && e.cancelable) e.preventDefault();   // the page keeps still
      this.onMove(as(e, t));
    }, { passive: false });
    s.addEventListener('touchend', (e) => { const t = mine(e); if (t) this.onUp(as(e, t)); });
    s.addEventListener('touchcancel', (e) => { const t = mine(e); if (t) this.onCancel(as(e, t)); });
  }

  onDown(e) {
    if (this.view !== 'swipe' || (e.pointerType === 'mouse' && e.button !== 0) || this.g) return;
    const top = this.live.get(this.index);
    if (!top || e.target.closest('.sd__card') !== top.el) return;
    this.interacted();
    const wasMoving = !!top.anim;
    this.stop(top);           // catch a springing card where it is
    this.g = {
      id: e.pointerId, type: e.pointerType, sx: e.clientX, sy: e.clientY,
      ox: top.x, oy: top.y, card: top, active: false, wasMoving,
      samples: [{ t: e.timeStamp, x: e.clientX, y: e.clientY }],
    };
    if (e.pointerType === 'mouse') {
      e.preventDefault();
      try { this.stack.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    }
  }

  onMove(e) {
    const g = this.g;
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.sx, dy = e.clientY - g.sy;
    if (!g.active) {
      const ax = Math.abs(dx), ay = Math.abs(dy);
      if (g.type === 'mouse') {
        if (Math.hypot(dx, dy) < SLOP_MOUSE) return;
      } else {
        if (ax < SLOP_TOUCH && ay < SLOP_TOUCH) return;
        if (ay > ax) { this.release(g, 0, 0); return; }   // vertical: the page scrolls
      }
      g.active = true;
      g.card.el.classList.add('is-dragging');
      this.stack.classList.add('is-dragging');
      if (typeof g.id === 'number') try { this.stack.setPointerCapture(g.id); } catch (_) { /* ignore */ }
    }
    const c = g.card;
    c.x = g.ox + dx;
    c.y = g.oy + dy * Y_DAMP;
    g.samples.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
    while (g.samples.length > 2 && e.timeStamp - g.samples[0].t > 100) g.samples.shift();
    this.render(c);
  }

  velocity(g, now) {
    const s = g.samples;
    if (s.length < 2) return { vx: 0, vy: 0 };
    const last = s[s.length - 1];
    if (now - last.t > 80) return { vx: 0, vy: 0 };         // finger rested before lifting
    let first = s[0];
    for (const p of s) { if (last.t - p.t <= 100) { first = p; break; } }
    const dt = Math.max(8, last.t - first.t);
    const vx = clamp((last.x - first.x) / dt, -VMAX, VMAX);
    const vy = clamp((last.y - first.y) / dt, -VMAX, VMAX) * Y_DAMP;
    return { vx, vy };
  }

  onUp(e) {
    const g = this.g;
    if (!g || e.pointerId !== g.id) return;
    if (!g.active) { this.release(g, 0, 0); return; }
    g.samples.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
    const { vx, vy } = this.velocity(g, e.timeStamp);
    const c = g.card;
    const th = this.W * COMMIT;
    const flick = Math.max(FLICK_MIN, this.W * FLICK_W);
    let dir = 0;
    if (Math.abs(c.x) > th) {
      dir = sign(c.x);
      if (sign(vx) === -dir && Math.abs(vx) > flick) dir = 0;     // flung back toward the centre
    } else if (Math.abs(vx) > flick && Math.abs(c.x) > 12 && sign(vx) === sign(c.x)) {
      dir = sign(vx);                                            // fast flick below the threshold
    }
    this.endGesture();
    if (dir) this.commit(dir, vx, vy);
    else this.spring(c, vx, vy);
  }

  onCancel(e) {
    const g = this.g;
    if (!g || (e.pointerId !== undefined && e.pointerId !== g.id)) return;
    this.release(g, 0, 0);
  }

  release(g, vx, vy) {
    this.endGesture();
    const c = g.card;
    if (this.live.get(this.index) === c && (c.x || c.y || g.wasMoving)) this.spring(c, vx, vy);
  }

  endGesture() {
    const g = this.g;
    if (!g) return;
    this.g = null;
    g.card.el.classList.remove('is-dragging');
    this.stack.classList.remove('is-dragging');
    if (typeof g.id === 'number') try { if (this.stack.hasPointerCapture(g.id)) this.stack.releasePointerCapture(g.id); } catch (_) { /* ignore */ }
  }

  /* ---------- actions ---------- */
  swipe(direction) {
    const dir = direction === 'left' || direction < 0 ? -1 : 1;
    if (this.index >= this.n || this.view !== 'swipe') return false;
    if (this.g && this.g.active) return false;
    this.interacted();
    this.commit(dir, 0, 0);
    return true;
  }

  commit(dir, vx, vy) {
    const idx = this.index;
    const c = this.live.get(idx);
    if (!c) return;
    this.decisions[idx] = dir > 0 ? 'keep' : 'trash';
    this.history.push({ idx, dir });
    if (this.history.length > MAX_HISTORY) this.history.shift();
    this.index++;
    this.live.delete(idx);
    this.flying.add(c);
    c.el.classList.remove('is-top', 'is-next');
    c.el.classList.add('is-flying');
    c.el.setAttribute('aria-hidden', 'true');
    this.flyOut(c, dir, vx, vy);
    this.sync(true);
    this.update();

    const left = this.n - this.index;
    this.say(`${dir > 0 ? this.t.saidKeep : this.t.saidTrash} ${left ? plural(this.t.saidLeft, left) : ''}`);
    this.emit('swipe', { direction: dir > 0 ? 'right' : 'left', index: idx, src: this.images[idx], ...this.counts() });

    if (left === 0) {
      this.emit('done', this.counts());
      clearTimeout(this.finishTimer);
      this.finishTimer = setTimeout(() => {
        if (this.index < this.n || this.view !== 'swipe') return;
        const hadFocus = this.views.swipe.contains(document.activeElement);
        this.setView('trash', hadFocus);
        this.say(this.t.saidFinished);
      }, FINISH_DELAY);
    }
  }

  flyOut(c, dir, vx, vy) {
    const remove = () => { this.flying.delete(c); this.stop(c); c.el.remove(); };
    if (this.reduced) {
      c.stamp = dir;
      this.render(c);
      c.el.style.transition = 'opacity 180ms linear';
      requestAnimationFrame(() => { c.el.style.opacity = '0'; });
      c.timer = setTimeout(remove, 220);
      return;
    }
    const xT = dir * this.W * EXIT_DIST;
    const D = Math.abs(xT - c.x);
    const v0 = Math.max(0, vx * dir);                // px/ms along the exit direction
    let dur, ease;
    if (v0 * EXIT_MS >= D) {
      dur = Math.max(90, D / v0);                    // faster than the nominal exit: keep the finger's speed
      ease = (p) => p;
    } else {
      const a = clamp((v0 * EXIT_MS) / D, 0.18, 1);  // start at release speed, accelerate out
      dur = EXIT_MS;
      ease = (p) => a * p + (1 - a) * p * p;
    }
    const yT = c.y + (vy || 0) * dur;
    this.tween(c, xT, yT, dur, ease, remove);
  }

  undo() {
    if (!this.history.length) return false;
    this.interacted();
    if (this.g) this.release(this.g, 0, 0);
    clearTimeout(this.finishTimer);
    const { idx, dir } = this.history.pop();
    this.decisions[idx] = undefined;
    this.index = idx;
    let c = null;
    for (const f of this.flying) if (f.idx === idx) c = f;
    if (c) {
      // still on its way out: turn it around from where it is
      this.flying.delete(c);
      clearTimeout(c.timer);
      c.el.classList.remove('is-flying');
      c.el.style.transition = '';
      c.el.style.opacity = '';
      c.stamp = 0;
    } else {
      c = this.makeCard(idx);
      if (!this.reduced) { c.x = dir * this.W * EXIT_DIST; c.y = 0; }
    }
    this.live.set(idx, c);
    if (this.view !== 'swipe') this.setView('swipe', false);
    this.sync();
    this.update();
    if (this.reduced) {
      this.stop(c);
      c.x = 0; c.y = 0;
      this.render(c);
      c.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'linear' });
    } else {
      this.tween(c, 0, 0, ENTER_MS, easeOutCubic);
    }
    this.say(`${this.t.saidUndo} ${plural(this.t.saidLeft, this.n - this.index)}`);
    this.emit('undo', { index: idx, ...this.counts() });
    return true;
  }

  reset() {
    clearTimeout(this.finishTimer);
    this.closeAlert(false);
    if (this.g) this.endGesture();
    for (const c of [...this.live.values(), ...this.flying]) { this.stop(c); clearTimeout(c.timer); c.el.remove(); }
    this.live.clear();
    this.flying.clear();
    this.index = 0;
    this.decisions = [];
    this.history = [];
    this.purged = new Set();
    this.sync();
    this.update();
    this.setView('swipe', this.el.contains(document.activeElement));
    for (const c of this.live.values()) {
      c.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'linear' });
    }
    this.say(fmt(this.t.saidReset, { count: this.n }));
    this.emit('reset', this.counts());
  }

  counts() {
    let kept = 0, trashed = 0;
    for (const d of this.decisions) { if (d === 'keep') kept++; else if (d === 'trash') trashed++; }
    return { kept, trashed, remaining: this.n - this.index, total: this.n };
  }

  /* ---------- UI state ---------- */
  update() {
    const t = this.t;
    const { kept, trashed, remaining } = this.counts();
    this.statKeep.forEach((n) => { n.textContent = fmt(t.kept, { count: kept }); });
    this.statTrash.forEach((n) => { n.textContent = fmt(t.trashed, { count: trashed }); });
    this.leftN.textContent = fmt(t.left, { count: remaining });
    const done = this.index >= this.n;
    this.btn.trash.disabled = done;
    this.btn.keep.disabled = done;
    this.btn.undo.disabled = !this.history.length;
    this.stack.classList.toggle('is-finished', done);
    this.stack.setAttribute('aria-label', done ? t.finishedTitle : fmt(t.photo, { n: this.index + 1, total: this.n }));
    // the stamp shows the running count, like the app (totalKept + 1)
    const top = this.live.get(this.index);
    if (top) {
      top.keepN.textContent = kept + 1;
      top.trashN.textContent = trashed + 1;
    }
    if (this.view === 'trash') this.renderTrash();
  }

  renderTrash() {
    const t = this.t;
    const ids = [];
    this.decisions.forEach((d, i) => { if (d === 'trash' && !this.purged.has(i)) ids.push(i); });
    this.trashSub.textContent = plural(t.items, ids.length);
    const frag = document.createDocumentFragment();
    for (const i of ids) {
      const li = document.createElement('li');
      li.className = 'sd__thumb';
      const img = document.createElement('img');
      img.src = this.images[i];
      img.alt = this.alts[i] || fmt(t.photo, { n: i + 1, total: this.n });
      img.decoding = 'async';
      img.draggable = false;
      li.appendChild(img);
      frag.appendChild(li);
    }
    this.grid.replaceChildren(frag);
    this.grid.hidden = !ids.length;
    const purgedAll = !ids.length && this.purged.size > 0;
    this.empty.hidden = ids.length > 0;
    this.empty.querySelector('.sd__h2').textContent = purgedAll ? t.doneTitle : t.emptyTitle;
    this.empty.querySelector('.sd__msg').textContent = purgedAll ? t.doneMsg : t.emptyMsg;
    this.deleteBtn.hidden = !ids.length;
    this.deleteBtn.textContent = fmt(t.deleteAll, { count: ids.length });
    this.trashIds = ids;
  }

  setView(v, moveFocus) {
    if (this.view === v && this.views[v].classList.contains('is-active')) return;
    this.view = v;
    for (const k of Object.keys(this.views)) this.views[k].classList.toggle('is-active', k === v);
    for (const k of Object.keys(this.tabs)) {
      if (k === v) this.tabs[k].setAttribute('aria-current', 'page');
      else this.tabs[k].removeAttribute('aria-current');
    }
    if (v === 'trash') this.renderTrash();
    if (moveFocus) {
      const target = v === 'trash' ? this.trashTitle : this.stack;
      target.focus({ preventScroll: true });
    }
  }

  /* ---------- Prullenbak confirmation ---------- */
  openAlert() {
    const ids = this.trashIds || [];
    if (!ids.length) return;
    this.alertMsg.textContent = plural(this.t.confirmMsg, ids.length);
    this.scrim.hidden = false;
    this.alertOpen = true;
    this.returnFocus = document.activeElement;
    this.scrim.querySelector('.sd__alert-btn--cancel').focus({ preventScroll: true });
    if (!this.reduced) {
      this.scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'linear' });
      this.scrim.firstElementChild.animate(
        [{ transform: 'scale(1.1)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }],
        { duration: 220, easing: 'cubic-bezier(0.2, 0, 0.38, 0.9)' });
    }
  }

  closeAlert(restoreFocus = true) {
    if (!this.alertOpen) return;
    this.alertOpen = false;
    this.scrim.hidden = true;
    if (restoreFocus && this.returnFocus && this.el.contains(this.returnFocus) && this.returnFocus.offsetParent) {
      this.returnFocus.focus({ preventScroll: true });
    }
  }

  purge() {
    const ids = this.trashIds || [];
    this.closeAlert(false);
    if (!ids.length) return;
    ids.forEach((i) => this.purged.add(i));
    this.history = [];   // deleted is deleted: nothing left to undo
    const finish = () => {
      this.update();
      this.renderTrash();
      const btn = this.empty.querySelector('.sd__restart');
      if (btn) btn.focus({ preventScroll: true });
    };
    if (this.reduced) finish();
    else {
      const anim = this.grid.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'linear', fill: 'forwards' });
      anim.onfinish = () => { anim.cancel(); finish(); };
    }
    this.say(plural(this.t.saidDeleted, ids.length));
    this.emit('delete', { count: ids.length, indices: ids });
  }

  /* ---------- input: keys and clicks ---------- */
  onKey(e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (this.alertOpen) {
      if (e.key === 'Escape') { e.preventDefault(); this.closeAlert(); }
      else if (e.key === 'Tab') {
        const btns = [...this.scrim.querySelectorAll('button')];
        const i = btns.indexOf(document.activeElement);
        e.preventDefault();
        btns[(i + (e.shiftKey ? btns.length - 1 : 1)) % btns.length].focus();
      }
      return;
    }
    if (this.view !== 'swipe') return;
    const k = e.key;
    const isUndo = k === 'Backspace' || k === 'z' || k === 'Z';
    if (k !== 'ArrowLeft' && k !== 'ArrowRight' && !isUndo) return;
    e.preventDefault();
    if (e.repeat) return;
    if (k === 'ArrowLeft') this.swipe('left');
    else if (k === 'ArrowRight') this.swipe('right');
    else this.undo();
  }

  onClick(e) {
    const b = e.target.closest('button');
    if (!b || !this.el.contains(b)) return;
    const act = b.dataset.act, tab = b.dataset.tab;
    if (tab) { this.interacted(); this.setView(tab, false); return; }
    switch (act) {
      case 'trash': this.swipe('left'); break;
      case 'keep': this.swipe('right'); break;
      case 'undo': this.undo(); break;
      case 'reset': this.reset(); break;
      case 'confirm': this.openAlert(); break;
      case 'cancel': this.closeAlert(); break;
      case 'delete': this.purge(); break;
      default: break;
    }
  }

  /* ---------- one-time affordance hint ---------- */
  setupHint() {
    if (this.el.dataset.hint === 'off' || this.reduced || typeof IntersectionObserver !== 'function') return;
    this.io = new IntersectionObserver((entries) => {
      if (!entries.some((en) => en.isIntersecting && en.intersectionRatio >= 0.6)) return;
      this.io.disconnect();
      this.io = null;
      this.hintTimer = setTimeout(() => this.playHint(), 700);
    }, { threshold: [0.6] });
    this.io.observe(this.el);
  }

  playHint() {
    if (this.touched || this.reduced || this.index !== 0 || this.view !== 'swipe') return;
    const c = this.live.get(0);
    if (!c || c.anim || this.g) return;
    this.tween(c, this.W * 0.16, 0, 420, easeInOutCubic, () => {
      if (this.live.get(this.index) === c && !this.g) this.spring(c, 0, 0);
    });
  }

  interacted() {
    this.touched = true;
    clearTimeout(this.hintTimer);
    if (this.io) { this.io.disconnect(); this.io = null; }
  }

  /* ---------- helpers ---------- */
  say(text) {
    const r = this.live_;
    r.textContent = '';
    clearTimeout(this.sayTimer);
    this.sayTimer = setTimeout(() => { r.textContent = text.trim(); }, 60);
  }

  emit(name, detail) {
    this.el.dispatchEvent(new CustomEvent(`swipedemo:${name}`, { bubbles: true, detail }));
  }

  destroy() {
    clearTimeout(this.syncTimer);
    clearTimeout(this.finishTimer);
    clearTimeout(this.hintTimer);
    clearTimeout(this.sayTimer);
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.io) this.io.disconnect();
    if (this.ro) this.ro.disconnect();
    reduceMQ.removeEventListener('change', this.onMotionPref);
    this.el.removeEventListener('keydown', this.onKey);
    this.el.removeEventListener('click', this.onClick);
    this.el.innerHTML = this.originalHTML;
    this.el.classList.remove('sd--reduced');
    delete this.el.swipeDemo;
    DEMOS.delete(this.el);
  }
}

/* ---------- public API ---------- */
export function init(root = document) {
  const scope = root && root.querySelectorAll ? root : document;
  const list = [];
  const els = [...scope.querySelectorAll('[data-swipe-demo]')];
  if (scope !== document && scope.matches && scope.matches('[data-swipe-demo]')) els.unshift(scope);
  for (const el of els) {
    if (DEMOS.has(el)) continue;
    DEMOS.add(el);
    const demo = new SwipeDemo(el);
    el.swipeDemo = {
      el,
      swipe: (direction) => demo.swipe(direction),
      undo: () => demo.undo(),
      reset: () => demo.reset(),
      destroy: () => demo.destroy(),
      get state() { return { ...demo.counts(), index: demo.index, view: demo.view }; },
    };
    list.push(el.swipeDemo);
  }
  return list;
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => init(), { once: true });
  else init();
}
