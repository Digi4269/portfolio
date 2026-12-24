/* The header stays at the top (css/site.css, "The header stays"). This measures
   how much of it may scroll away, so a slim bar with the menu remains, and it
   gives the bar the colour of the part of the page that lies under it. */

const header = document.querySelector('.site-header');
const PAD = 12;                 // above and below the menu, in the bar
const PAPER = '#f5efe9', HAZE = '#e06a26', NIGHT = '#160803';
// paper to orange, the steps of .band--dusk
const WARM = [PAPER, '#f5ede5', '#f5e8db', '#f4e1cb', '#f3d6b7', '#f2c8a1', '#f0b98a', '#eda873', '#ea975d', '#e78649', '#e37837', '#e16e2b', HAZE];
const COOL = [...WARM].reverse();
const HERO = ['#311105', '#441808', '#571f09', '#67250a', '#772c0a', '#85320c', '#8e360d', '#983a0d', '#a34010', '#ac4511', '#b44b13'];
// The parts that are not paper: selector, colours from its top to its bottom, light text,
// and the length of a fade that is shorter than the part (from the bottom when negative).
// Later ones win. .drive and .shot are the army scenes on Over mij.
const ZONES = [
  ['.page-home .hero', HERO, true], ['.work > .band--dawn', ['#c45517', '#d8631f', HAZE]], ['.scene', [HAZE]], ['.intro.band--bleach', COOL],
  ['.work-list.band--bleach', COOL], ['.w-nacht', [NIGHT], true],
  ['.shot__rise', WARM], ['.shot__track', [HAZE]], ['.drive', [PAPER, PAPER, HAZE, HAZE, HAZE, HAZE]],
  ['.race', COOL, false, 'calc(-1 * var(--fade))'], ['.next-band', WARM], ['.ending', WARM, false, 'var(--ending-warm)'], ['.page-case .ending', [HAZE]],
];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const at = (stops, t) => {
  const p = Math.min(1, Math.max(0, t)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(p));
  if (stops.length < 2) return stops[0];
  const a = rgb(stops[i]), b = rgb(stops[i + 1]);
  return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * (p - i))).join(' ')})`;
};

function init() {
  const nav = header.querySelector('.nav'), root = document.documentElement;
  let off = 0, bar = 48, spots = [], tone = null, stuck = null, raf = 0;

  function measure() {
    const h = header.getBoundingClientRect(), n = nav.getBoundingClientRect();
    const edge = header.clientTop;                               // the coloured rule of a case page
    const top = n.top - h.top;
    const away = Math.max(0, top - PAD);
    bar = n.height + 2 * PAD;
    header.style.setProperty('--stick', `${-away}px`);
    header.style.setProperty('--bar-top', `${away - edge}px`);
    header.style.setProperty('--bar', `${bar}px`);
    off = -away;
    header.style.setProperty('--head', `${h.height}px`);
    spots = [];
    for (const [sel, stops, light, fade] of ZONES) {
      for (const el of document.querySelectorAll(sel)) {
        const box = el.getBoundingClientRect(), y = box.top + scrollY;
        let len = box.height, from = y;
        if (fade) {
          const probe = document.createElement('i');
          probe.style.cssText = `position:absolute;visibility:hidden;width:0;height:${fade.replace('-1 *', '1 *')}`;
          el.append(probe); len = probe.offsetHeight; probe.remove();
          if (fade.includes('-1')) from = y + box.height - len;
        }
        spots.push({ y, end: y + box.height, from, len: Math.max(1, len), stops, light });
      }
    }
    update();
  }
  function update() {
    raf = 0;
    const s = scrollY > Math.max(4, -off);
    if (s !== stuck) {
      stuck = s; header.classList.toggle('is-stuck', s);
      header.style.setProperty('--off', s ? `${off}px` : '0px');
    }
    const y = scrollY + bar / 2;
    let spot = null;
    for (const z of spots) if (y >= z.y && y < z.end) spot = z;
    const now = spot ? at(spot.stops, (y - spot.from) / spot.len) : PAPER;
    if (now === tone) return;
    tone = now;
    header.style.setProperty('--bar-bg', now);
    header.classList.toggle('on-night', !!(spot && spot.light));
  }
  header.classList.add('is-sticky');
  measure();
  addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(update); }, { passive: true });
  addEventListener('resize', measure);
  new ResizeObserver(measure).observe(document.body);
  if (document.fonts) document.fonts.ready.then(measure);
  root.classList.add('has-bar');
}

if (header && header.querySelector('.nav')) init();
