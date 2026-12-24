// Letterbox: 2.39:1 bars. data-letterbox="open": close in as the scene arrives, open as you go deeper;
// "close": full-bleed first, widescreen at the end. CSS view timeline, else the same keyframes in JS.
import { define, track, onScroll, watch, state, clamp, ease } from './core.js?v=7e36e30f';

const NATIVE = !!window.CSS?.supports?.('animation-timeline: view()');

// [range, %, scaleY] — mirrors the @keyframes in fx.css
const KEYS = {
  'open-long': [['entry', 0, 0], ['entry', 100, 1], ['contain', 65, 0]],
  'open-short': [['entry', 0, 0], ['entry', 70, 1], ['exit', 50, 0]],
  'close-long': [['contain', 35, 0], ['contain', 100, 1], ['exit', 100, 1]],
  'close-short': [['entry', 60, 0], ['exit', 30, 1], ['exit', 100, 1]],
};

export const { init, destroy } = define('[data-letterbox]', (host) => {
  const mode = host.getAttribute('data-letterbox') === 'close' ? 'close' : 'open';
  const ratio = parseFloat(host.getAttribute('data-letterbox-ratio'));
  if (ratio > 1) host.style.setProperty('--fx-lb-ratio', ratio);
  const stage = host.querySelector(':scope > [data-stage]') || host;
  const bars = ['t', 'b'].map((k) => {
    const i = document.createElement('i');
    i.className = `fx-lb fx-lb--${k}`;
    i.setAttribute('aria-hidden', 'true');
    stage.append(i);
    return i;
  });
  host.classList.add('fx-lb-host', `fx-lb-${mode}`);
  const cleanup = () => { bars.forEach((b) => b.remove()); host.classList.remove('fx-lb-host', `fx-lb-${mode}`, 'fx-lb-long', 'fx-lb-js'); };
  if (state.reduced) { host.classList.add('fx-lb-still'); return () => { host.classList.remove('fx-lb-still'); cleanup(); }; }

  // long (pinned) and short hosts need different keyframes; the class only flips on resize
  const m = track(host);
  let long = null;
  const at = (range, pct) => {
    const { top, h } = m, vh = state.vh;
    const c0 = top + Math.min(0, h - vh), c1 = top + Math.max(0, h - vh);
    const [a, b] = range === 'entry' ? [top - vh, c0] : range === 'contain' ? [c0, c1] : [c1, top + h];
    return a + ((b - a) * pct) / 100;
  };
  const render = (s) => {
    const isLong = m.h > s.vh * 1.25;
    if (isLong !== long) { long = isLong; host.classList.toggle('fx-lb-long', long); }
    if (NATIVE) return;
    const keys = KEYS[`${mode}-${long ? 'long' : 'short'}`];
    let v = keys[0][2];
    for (let i = 0; i < keys.length; i++) {
      const y0 = at(keys[i][0], keys[i][1]);
      if (s.y < y0) break;
      const next = keys[i + 1];
      if (!next) { v = keys[i][2]; break; }
      const y1 = at(next[0], next[1]);
      v = keys[i][2] + (next[2] - keys[i][2]) * ease(clamp((s.y - y0) / Math.max(1, y1 - y0)));
    }
    const t = `scaleY(${v.toFixed(4)})`;
    bars[0].style.transform = bars[1].style.transform = t;
  };
  if (!NATIVE) host.classList.add('fx-lb-js');

  let off = null;
  const unwatch = watch(host, (vis) => {
    if (vis && !off) off = onScroll(render);
    else if (!vis && off) { off(); off = null; }
  });
  return () => { unwatch(); off?.(); m.off(); cleanup(); };
});
