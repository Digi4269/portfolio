/* The ending of every page, "Mijn kaartje": one last swipe, with the feel of SwipeLibrary
   (shared/components/swipe-demo.js): 1:1 drag, vertical damped to 30%, a flick
   counts, an early release springs back.

   Right: the photo flies to the contact details, turns over halfway and lands
   underneath them. At the moment it is edge-on, and so invisible, it changes
   from above the text to below it. The links themselves never move.
   Left: the next photo. After the last one, they all come back.
   The row is the same both ways: what lies under a photo is the next photo.

   One rAF loop, transform and opacity only, no layout reads inside it. */

const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, p) => a + (b - a) * p;
const smooth = (p) => p * p * (3 - 2 * p);
const outCubic = (p) => 1 - (1 - p) ** 3;
// from a to b in time 1, leaving with speed v and arriving at rest
const hermite = (a, b, v, p) => {
  const p2 = p * p, p3 = p2 * p;
  return a * (2 * p3 - 3 * p2 + 1) + v * (p3 - 2 * p2 + p) + b * (3 * p2 - 2 * p3);
};

const SPRING_K = 230, SPRING_C = 16;  // the app's Animated.spring
const Y_DAMP = 0.3;
const FLY_MS = 760;
const OUT_MS = 260;
const TILT = -1.8;                    // how the kept card comes to rest

// how the pile lies, by depth: x, y, rotation, and where it is while the page scrolls in
const LAY = [[0, 0, -2], [12, 3, 4], [-10, 6, -6.5], [8, 8, 9], [0, 8, 2]];
const LOOSE = [[20, 26, 7], [-215, 60, -20], [120, 96, 21], [-120, 150, -38], [70, 190, 14]];
const lay = (d, k) => {
  const i = clamp(Math.floor(d), 0, 3), f = clamp(d - i, 0, 1);
  return LAY[0][k] + mix(LAY[i][k] - LAY[0][k], LAY[i + 1][k] - LAY[0][k], f) * fan;
};
let fan = 1;                          // a small pile lies a little tidier, so it leaves room for the buttons

const TEXT = {
  start: 'Swipe mij naar rechts en je krijgt mijn kaartje.',
  weg: [
    'Weg. Misschien werkt het beter met een nette jas aan.',
    'Ook weg. Dan ren ik nog een keer langs.',
    'Nog steeds niet? Dan verstop ik mijn gezicht.',
    'Weer weg. Dan ga ik wat verderop staan.',
    'Alle vijf weg. Dan begin ik gewoon opnieuw.',
  ],
  bewaard: 'Bewaard. Dit kaartje is nu van jou.',
};

function init(root) {
  const q = (s) => root.querySelector(s);
  const pile = q('.ending__cards'), slot = q('.ending__slot'), say = q('.ending__say');
  const btn = { weg: q('[data-ending-do="weg"]'), bewaren: q('[data-ending-do="bewaren"]'), terug: q('[data-ending-do="terug"]') };

  const make = (el) => {
    el.firstElementChild.insertAdjacentHTML('beforeend',
      '<div class="ending__mark ending__mark--bewaren" aria-hidden="true"><span>Bewaren</span></div><div class="ending__mark ending__mark--weg" aria-hidden="true"><span>Weg</span></div>');
    el.insertAdjacentHTML('beforeend', '<div class="ending__back"></div>');
    const m = el.querySelectorAll('.ending__mark');
    return { el, keepMark: m[0], wegMark: m[1], x: 0, y: 0, depth: 0, to: 0, anim: null, css: {} };
  };
  const cards = [...root.querySelectorAll('[data-ending-card]')].reverse().map(make);
  cards.forEach((c, i) => { c.depth = c.to = i; });

  let index = 0, kept = null, busy = false, touched = false, drag = null, reduced = reduceMQ.matches;
  let lean = 0, gather = 1, tilt = 0, tiltAnim = null;
  let raf = 0, last = 0, visible = false;
  let W = 1, H = 1, geo = { x: 0, y: 0, sx: 1, sy: 1, left: 0, top: 0, from: 0, span: 1 };

  /* ---------- measuring (never inside the loop) ---------- */
  function measure() {
    // offsets, because they ignore every transform that is running
    const at = (el) => {
      let x = el.offsetWidth / 2, y = el.offsetHeight / 2;
      for (let n = el; n && n !== root; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
      return { x, y };
    };
    W = pile.offsetWidth; H = pile.offsetHeight;
    fan = clamp(W / 330, .55, 1);
    const a = at(pile), b = at(slot);
    const top = root.getBoundingClientRect().top + scrollY;
    geo = {
      x: b.x - a.x, y: b.y - a.y,
      sx: slot.offsetHeight / W, sy: slot.offsetWidth / H,   // the card lies on its side when it lands
      left: a.x,
      from: top + a.y - H * .5 - innerHeight,                // the pile's top edge enters the screen
      span: 1,
    };
    // done as soon as the whole pile is in view, and always before the page ends
    geo.span = Math.max(1, Math.min(H * 1.02, document.documentElement.scrollHeight - innerHeight - 24 - geo.from));
    onScroll();
    kick();
  }

  /* ---------- drawing ---------- */
  function set(c, key, value, apply) { if (c.css[key] !== value) { c.css[key] = value; apply(value); } }

  function draw(c) {
    const s = c.el.style;
    const x0 = lay(c.depth, 0), y0 = lay(c.depth, 1), r0 = lay(c.depth, 2);
    if (c.fly !== undefined) {
      const p = c.fly, turn = smooth(clamp((p - .06) / .82, 0, 1)), behind = turn >= .5;
      const f = c.from;
      const x = hermite(f.x, geo.x, f.vx, p), y = hermite(f.y, geo.y, f.vy, p) - Math.sin(Math.PI * p) * 46;
      const z = mix(f.r, 90, smooth(p)) + tilt;
      const up = 1 + Math.sin(Math.PI * clamp(p, 0, 1)) * .09;     // closer to you halfway
      const even = Math.min(geo.sx, geo.sy);
      const late = behind ? (turn - .5) * 2 : 0;                    // fit the exact format only once the blank side shows
      const sx = mix(mix(1, even, turn), geo.sx, late) * up, sy = mix(mix(1, even, turn), geo.sy, late) * up;
      s.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) perspective(1700px) rotateZ(${z.toFixed(3)}deg) rotateY(${(turn * 180).toFixed(2)}deg) scale(${sx.toFixed(4)},${sy.toFixed(4)})`;
      set(c, 'z', behind ? 1 : 30, (v) => { s.zIndex = v; });
      set(c, 'b', behind, (v) => c.el.classList.toggle('is-back', v));
    } else {
      const loose = reduced ? 0 : 1 - gather;
      const L = LOOSE[clamp(Math.round(c.to), 0, 4)], k = loose * Math.min(1, W / 330);
      const x = c.x + x0 + L[0] * k, y = c.y + y0 + L[1] * k;
      const r = r0 + (reduced ? 0 : clamp(c.x / (W * 1.6), -1, 1) * 15) + L[2] * loose;
      s.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) rotate(${r.toFixed(3)}deg)`;
      set(c, 'b', false, (v) => c.el.classList.toggle('is-back', v));
      set(c, 'z', c === cards[index] && !kept ? 30 : 20 - Math.round(c.to), (v) => { s.zIndex = v; });
    }
    const m = c.fly !== undefined ? 1 : clamp((Math.abs(c.x) - 12) / (W * .32), 0, 1);
    const right = c.fly !== undefined || c.x > 0;
    set(c, 'k', (right ? m : 0).toFixed(3), (v) => { c.keepMark.style.opacity = v; });
    set(c, 'w', (right ? 0 : m).toFixed(3), (v) => { c.wegMark.style.opacity = v; });
  }

  // the pile moves up: under the top photo lies the next one, whichever way you swipe
  function settle() { cards.forEach((c, i) => { c.to = Math.max(0, i - index - (kept && i > index ? 1 : 0)); }); }

  // under the last photo lies the first one again, so a kept card never leaves an empty place
  function under() {
    const first = cards[0], top = cards[index];
    if (index !== cards.length - 1 || index === 0 || first.anim) return;
    const show = !!kept || top.x > 1;
    first.x = show ? 0 : -(geo.left + W * .9); first.y = 0;
    if (show) first.to = kept ? 0 : 1;
    if (!kept) first.depth = 1;
    set(first, 'v', show ? 'visible' : 'hidden', (v) => { first.el.style.visibility = v; });
  }

  /* ---------- the loop ---------- */
  function kick() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  function frame(now) {
    raf = 0;
    const dt = clamp((now - last) / 1000, 0, .05); last = now;
    let moving = false;
    for (const c of cards) {
      const a = c.anim;
      if (a) {
        moving = true;
        if (a.spring) {
          for (let t = dt; t > 1e-6; t -= 1 / 240) {
            const h = Math.min(t, 1 / 240);
            a.vx += (-SPRING_K * (c.x - lean) - SPRING_C * a.vx) * h; c.x += a.vx * h;
            a.vy += (-SPRING_K * c.y - SPRING_C * a.vy) * h; c.y += a.vy * h;
          }
          if (Math.abs(c.x - lean) < .2 && Math.abs(c.y) < .2 && Math.abs(a.vx) + Math.abs(a.vy) < 8) { c.x = lean; c.y = 0; c.anim = null; }
        } else {
          const p = clamp((now - a.t0) / a.ms, 0, 1);
          a.step(p);
          if (p >= 1) { c.anim = null; if (a.done) a.done(); }
        }
      }
      if (Math.abs(c.to - c.depth) > .002) { c.depth += (c.to - c.depth) * (1 - Math.exp(-dt * 13)); moving = true; } else c.depth = c.to;
    }
    if (tiltAnim) {
      const t = (now - tiltAnim.t0) / 1000;
      tilt = tiltAnim.to === 0 ? tiltAnim.from * Math.max(0, 1 - t / .16) : TILT * (1 - Math.exp(-9 * t) * Math.cos(15 * t));
      if (t > (tiltAnim.to === 0 ? .16 : .8)) { tilt = tiltAnim.to; tiltAnim = null; }
      slot.style.transform = tilt ? `rotate(${tilt.toFixed(3)}deg)` : '';
      moving = true;
    }
    under();
    for (const c of cards) draw(c);
    if (moving) raf = requestAnimationFrame(frame);
  }

  const tween = (c, ms, step, done, delay = 0) => { c.anim = { t0: performance.now() + delay, ms, step, done }; kick(); };
  const spring = (c, vx = 0, vy = 0) => {
    if (reduced) { const x = c.x, y = c.y; tween(c, 120, (p) => { c.x = mix(x, 0, p); c.y = mix(y, 0, p); }); return; }
    c.anim = { spring: true, vx: vx * 1000, vy: vy * 1000 }; kick();
  };

  /* ---------- scroll: loose photos slide together into one pile ---------- */
  function onScroll() {
    if (reduced) { gather = 1; return; }
    const p = clamp((scrollY - geo.from) / geo.span, 0, 1);
    if (p !== gather) { gather = p; if (visible) kick(); }
  }

  /* ---------- the two directions ---------- */
  function speak(text) { say.textContent = text; }
  function aria() {
    const seen = kept ? cards[index + 1] || cards[0] : cards[index];
    for (const c of cards) if (c === seen) c.el.removeAttribute('aria-hidden'); else c.el.setAttribute('aria-hidden', 'true');
  }
  function controls() {
    const inside = root.contains(document.activeElement) && document.activeElement.closest('.ending__pile');
    const onButton = inside && document.activeElement !== pile;
    btn.weg.hidden = btn.bewaren.hidden = !!kept;
    btn.terug.hidden = !kept;
    root.classList.toggle('is-held', !!kept);
    if (onButton) (kept ? btn.terug : btn.bewaren).focus({ preventScroll: true });
  }

  function keep(vx = 1.1, vy = -.2) {
    const c = cards[index];
    if (busy || kept || !c) return;
    touched = true; busy = true; kept = c; lean = 0;
    speak(TEXT.bewaard);
    settle();
    const r = c.x / (W * 1.6) * 15 + LAY[0][2];
    c.from = { x: c.x, y: c.y, r, vx: clamp(vx, 0, 3.2) * FLY_MS, vy: vy * FLY_MS };
    controls(); aria();
    const land = () => { busy = false; root.classList.add('is-landed'); if (!reduced) { tiltAnim = { t0: performance.now(), to: TILT }; } };
    if (reduced) {
      c.anim = null; c.fly = 1;
      c.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
      land(); kick();
      return;
    }
    tween(c, FLY_MS, (p) => { c.fly = p; }, land);
  }

  function giveBack() {
    if (busy || !kept) return;
    const c = kept;
    busy = true; root.classList.remove('is-landed');
    if (tilt) tiltAnim = { t0: performance.now(), from: tilt, to: 0 };
    c.from = { x: 0, y: 0, r: LAY[0][2], vx: 0, vy: 0 };
    const done = () => { c.fly = undefined; c.x = c.y = 0; kept = null; busy = false; settle(); controls(); aria(); speak(TEXT.start); kick(); };
    if (reduced) { c.anim = null; done(); return; }
    tween(c, 620, (p) => { c.fly = 1 - smooth(p); }, done);
  }

  function toss(vx = 0, vy = 0) {
    const c = cards[index];
    if (busy || kept || !c) return;
    touched = true; lean = 0;
    speak(TEXT.weg[index]);
    const x = c.x, y = c.y, off = -(geo.left + W * .9), D = Math.abs(off - x);
    const a = clamp(Math.abs(Math.min(0, vx)) * OUT_MS / D, .2, 1);
    index++;
    settle();
    aria();
    c.gone = true; c.css.z = null; c.el.style.zIndex = 40;
    const end = index === cards.length;
    if (end) busy = true;
    const out = () => { c.x = off; c.el.style.visibility = 'hidden'; c.css.v = 'hidden'; if (end) setTimeout(comeBack, reduced ? 0 : 560); };
    if (reduced) {
      const f = c.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 });
      f.onfinish = () => { out(); kick(); };
      kick();
      return;
    }
    tween(c, OUT_MS, (p) => { c.x = mix(x, off, a * p + (1 - a) * p * p); c.y = y + vy * OUT_MS * p; }, out);
  }

  // nothing is really gone: the photos all come back, the last one first
  function comeBack() {
    index = 0;
    cards.forEach((c, i) => {
      c.to = c.depth = i; c.gone = false;
      c.el.style.visibility = 'visible'; c.css.v = 'visible';
      const fin = () => { c.x = c.y = 0; if (i === 0) { busy = false; aria(); } };
      if (reduced) { fin(); return; }
      const x = c.x;
      c.y = 0;
      tween(c, 480, (p) => { c.x = mix(x, 0, outCubic(p)); }, fin, (cards.length - 1 - i) * 110);
    });
    kick();
  }

  /* ---------- pointer ---------- */
  pile.addEventListener('pointerdown', (e) => {
    const c = cards[index];
    if (busy || kept || !c || drag || (e.pointerType === 'mouse' && e.button)) return;
    if (gather < 1) { gather = 1; }
    touched = true; c.anim = null; lean = 0;
    drag = { id: e.pointerId, mouse: e.pointerType === 'mouse', sx: e.clientX, sy: e.clientY, ox: c.x, oy: c.y, c, on: false, log: [[e.timeStamp, e.clientX, e.clientY]] };
    if (drag.mouse) pile.setPointerCapture(e.pointerId);
  });
  pile.addEventListener('pointermove', (e) => {
    const g = drag;
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.sx, dy = e.clientY - g.sy;
    if (!g.on) {
      if (Math.hypot(dx, dy) < (g.mouse ? 4 : 8)) return;
      if (!g.mouse && Math.abs(dy) > Math.abs(dx)) { drag = null; spring(g.c); return; }
      g.on = true; pile.classList.add('is-dragging');
      try { pile.setPointerCapture(e.pointerId); } catch (_) { /* the pointer is already gone */ }
    }
    g.c.x = g.ox + dx; g.c.y = g.oy + dy * Y_DAMP;
    g.log.push([e.timeStamp, e.clientX, e.clientY]);
    while (g.log.length > 2 && e.timeStamp - g.log[0][0] > 100) g.log.shift();
    kick();
  });
  function release(e, cancelled) {
    const g = drag;
    if (!g || e.pointerId !== g.id) return;
    drag = null; pile.classList.remove('is-dragging');
    const c = g.c;
    if (!g.on || cancelled) { spring(c); return; }
    const [t0, x0, y0] = g.log[0], [t1, x1, y1] = g.log[g.log.length - 1];
    const rested = e.timeStamp - t1 > 80, d = Math.max(8, t1 - t0);
    const vx = rested ? 0 : clamp((x1 - x0) / d, -5, 5), vy = rested ? 0 : clamp((y1 - y0) / d, -5, 5) * Y_DAMP;
    const th = Math.min(W * .34, 120), flick = .45;
    let dir = 0;
    if (Math.abs(c.x) > th) dir = Math.sign(vx) === -Math.sign(c.x) && Math.abs(vx) > flick ? 0 : Math.sign(c.x);
    else if (Math.abs(vx) > flick && Math.abs(c.x) > 12 && Math.sign(vx) === Math.sign(c.x)) dir = Math.sign(vx);
    if (dir > 0) keep(Math.max(vx, .6), clamp(vy, -.6, .6)); else if (dir < 0) toss(vx, vy); else spring(c, vx, vy);
  }
  pile.addEventListener('pointerup', (e) => release(e, false));
  pile.addEventListener('pointercancel', (e) => release(e, true));
  // iPhone: a sideways finger moves the card, the page keeps still
  pile.addEventListener('touchmove', (e) => {
    const g = drag, t = e.touches[0];
    if (g && e.cancelable && (g.on || Math.abs(t.clientX - g.sx) > Math.abs(t.clientY - g.sy))) e.preventDefault();
  }, { passive: false });
  pile.addEventListener('dragstart', (e) => e.preventDefault());

  /* ---------- keys and buttons ---------- */
  pile.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const back = kept && (e.key === 'ArrowLeft' || e.key === 'Backspace' || e.key === 'z');
    if (!back && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    if (e.repeat) return;
    if (back) giveBack(); else if (e.key === 'ArrowRight') keep(); else toss();
  });
  btn.weg.addEventListener('click', () => toss());
  btn.bewaren.addEventListener('click', () => keep());
  btn.terug.addEventListener('click', giveBack);
  // pointing at a button already moves the photo a little that way
  for (const [b, x] of [[btn.weg, -16], [btn.bewaren, 16]]) {
    const to = (v) => { if (reduced || busy || kept || drag || gather < 1) return; touched = true; lean = v; if (cards[index]) spring(cards[index]); };
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') to(x); });
    b.addEventListener('pointerleave', () => to(0));
  }

  /* ---------- start ---------- */
  root.classList.add('is-live');
  pile.tabIndex = 0;
  pile.setAttribute('role', 'group');
  pile.setAttribute('aria-label', "Stapel foto's van Pieter. Pijltje naar rechts is bewaren, pijltje naar links is weg.");
  pile.setAttribute('aria-describedby', say.id);
  say.hidden = false; say.textContent = TEXT.start;
  controls(); aria();
  measure();
  if (document.fonts) document.fonts.ready.then(measure);
  addEventListener('scroll', onScroll, { passive: true });
  new ResizeObserver(measure).observe(document.body);
  addEventListener('resize', measure);
  reduceMQ.addEventListener('change', () => { reduced = reduceMQ.matches; if (reduced) { tilt = 0; slot.style.transform = ''; } measure(); });

  let hint = 0;
  new IntersectionObserver((es) => {
    const e = es[es.length - 1];
    visible = e.isIntersecting; if (visible) kick();
    clearTimeout(hint);
    if (touched || reduced || e.intersectionRatio < .95) return;
    hint = setTimeout(() => {
      const c = cards[index];
      if (touched || kept || !c || c.anim || gather < 1) return;
      touched = true;
      tween(c, 380, (p) => { c.x = 62 * smooth(p); }, () => spring(c));
    }, 700);
  }, { threshold: [0, .95] }).observe(pile);
}

/* The mail link. A mailto does nothing visible on a computer without a mail
   app, so the click also copies the address and says so in the place of the
   address itself. The mailto keeps working where there is an app for it. */
function initMail(link) {
  const status = link.closest('li').querySelector('[role="status"]');
  const tip = link.closest('li').querySelector('.ending__tip');
  const text = link.querySelector('.ending__address');
  const address = text.textContent;
  let timer = 0;

  const show = (state, words, ms) => {
    clearTimeout(timer);
    link.classList.toggle('is-copied', state === 'copied');
    tip.hidden = state !== 'selected';
    status.textContent = '';
    requestAnimationFrame(() => { status.textContent = words; });   // so a second click is announced again
    timer = setTimeout(() => { link.classList.remove('is-copied'); tip.hidden = true; status.textContent = ''; }, ms);
  };
  const byHand = () => {
    getSelection().selectAllChildren(text);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* not allowed either */ }
    if (ok) { getSelection().removeAllRanges(); return true; }
    return false;                                                    // the address stays selected
  };
  link.addEventListener('click', async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(address); ok = true; } catch { ok = byHand(); }
    if (ok) show('copied', 'Mailadres gekopieerd', 2400);
    else show('selected', tip.textContent, 7000);
  });
}

document.querySelectorAll('[data-ending]').forEach(init);
document.querySelectorAll('[data-ending-mail]').forEach(initMail);
