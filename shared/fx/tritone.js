// Tritone: <img class="fx-tritone-haze"> maps a picture onto #160803 > #B9460E > #E06A26 > #F6A25A.
// fx.css approximates it at once; this swaps in an exact SVG filter (same ramp as the haze shader).
import { define } from './core.js?v=7e36e30f';

const RAMP = [[22, 8, 3], [185, 70, 14], [224, 106, 38], [246, 162, 90]].map((c) => c.map((v) => v / 255));
const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.min(Math.max(t, 0), 1));
const ss = (a, b, v) => { const t = Math.min(Math.max((v - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const tri = (l) => (l < 0.46 ? mixc(RAMP[0], RAMP[1], ss(0.16, 0.46, l)) : l < 0.74 ? mixc(RAMP[1], RAMP[2], (l - 0.46) / 0.28) : mixc(RAMP[2], RAMP[3], (l - 0.74) / 0.26));

export const { init, destroy } = define('.fx-tritone-haze', () => {
  if (document.getElementById('fx-tritone-haze')) return;
  const steps = Array.from({ length: 21 }, (_, i) => tri(i / 20));
  const table = (ch) => steps.map((c) => c[ch].toFixed(4)).join(' ');
  const L = '.2126 .7152 .0722 0 0 ';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden');
  svg.innerHTML = `<filter id="fx-tritone-haze" color-interpolation-filters="sRGB">
    <feColorMatrix type="matrix" values="${L + L + L}0 0 0 1 0"/>
    <feComponentTransfer><feFuncR type="table" tableValues="${table(0)}"/><feFuncG type="table" tableValues="${table(1)}"/><feFuncB type="table" tableValues="${table(2)}"/></feComponentTransfer>
  </filter>`;
  document.body.append(svg);
  document.documentElement.classList.add('fx-tritone-svg');
});
