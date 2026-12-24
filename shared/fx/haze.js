// Haze: heat shimmer, warm bloom and (optional) drifting fog in one cheap WebGL pass.
// <div data-haze data-haze-strength="0.4" data-haze-depth="0.6" data-haze-tint="#E06A26"><img ...></div>
// With depth, the edges feather into exactly the tint, so the frame melts into a page of that colour.
// The <img> stays as the fallback (no WebGL, reduced motion, low power, Save-Data).
import { define, watch, onFrame, state, dpr, num, pair, hex, lowPower } from './core.js?v=7e36e30f';
import { createGL, coverFit, loaded, NOISE } from './gl.js?v=7e36e30f';

const FRAG = NOISE + `
uniform sampler2D u_img;
uniform vec2 u_res, u_fe;
uniform vec4 u_fit;
uniform vec3 u_tint, u_glow;
uniform float u_t, u_str, u_hor, u_band, u_bloom, u_depth, u_tri, u_thr;
varying vec2 v_uv;
const vec3 LUM = vec3(.2126, .7152, .0722);
vec3 tri(vec3 c){  // shadow -> mid -> haze -> glow (as tritone.js)
  float l = dot(c, LUM);
  return l < .46 ? mix(vec3(.086, .031, .012), vec3(.725, .275, .055), smoothstep(.16, .46, l))
       : l < .74 ? mix(vec3(.725, .275, .055), u_tint, (l - .46) / .28) : mix(u_tint, u_glow, (l - .74) / .26);
}
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
void main(){
  float y = 1. - v_uv.y;  // 0 = top, 1 = bottom
  float d = (y - u_hor) / u_band;
  float m = exp(-d * d) + smoothstep(u_hor, 1.15, y) * .5;  // shimmer: strongest on the horizon
  vec2 q = vec2(v_uv.x * u_res.x / u_res.y, y);
  float a = vnoise(q * vec2(30., 64.) + vec2(u_t * .3, u_t * 2.2));
  float b = vnoise(q * vec2(74., 140.) + vec2(-u_t * .5, u_t * 3.4));
  vec2 uv = u_fit.zw + clamp(v_uv + vec2((a - .5) * .3, a + b * .6 - .8) * u_str * m * .011, 0., 1.) * u_fit.xy;
  vec3 c = texture2D(u_img, uv).rgb;
  vec3 g = texture2D(u_img, uv, 5.).rgb;  // a blurred mip level: glow for free
  if (u_tri > .5) { c = tri(c); g = tri(g); }
  // colour-preserving: every step blends toward a target, nothing is added, so flat haze stays exact
  c = mix(c, g, u_bloom * .3 * exp(-d * d * .5));  // soft veil on the horizon
  c = mix(c, max(c, g), u_bloom * smoothstep(u_thr, u_thr + .25, dot(g, LUM)));  // bloom: only light above the haze
  float l = dot(c, LUM);
  c = lin(c);  // mix in linear light from here
  if (u_depth > 0.) {
    // fog: sky and distance dissolve, the foreground clears; dark silhouettes keep their weight
    float n = vnoise(q * vec2(1.3, 2.6) + vec2(u_t * .025, u_t * .006)) * .65 + vnoise(q * 3.1 - vec2(u_t * .04, 0.)) * .35;
    float f = u_depth * (.65 + .7 * n);  // at the horizon
    f = y < u_hor ? mix(1., f, sqrt(y / u_hor)) : f * exp(-(y - u_hor) * 4.);  // sky fills in, ground clears
    c = mix(c, lin(u_tint), clamp(f * mix(.08, 1., smoothstep(.05, .5, l)), 0., 1.));
  }
  vec2 e = smoothstep(vec2(0.), u_fe, v_uv) * smoothstep(vec2(0.), u_fe, 1. - v_uv);
  gl_FragColor = vec4(pow(mix(lin(u_tint), c, e.x * e.y), vec3(1. / 2.2)), 1.);  // edges: exactly the page colour
}`;

export const { init, destroy } = define('[data-haze]', (host) => {
  const img = host.querySelector('img');
  if (!img) return;
  const depth = num(host, 'data-haze-depth', 0);
  const tint = hex(host.getAttribute('data-haze-tint'), [0.878, 0.416, 0.149]);
  const [fx, fy] = pair(host, 'data-haze-feather', [0, depth > 0 ? 0.12 : 0]);
  host.style.setProperty('--fx-haze-tint', `rgb(${tint.map((v) => Math.round(v * 255))})`);
  host.style.setProperty('--fx-haze-horizon', `${num(host, 'data-haze-horizon', 0.62) * 100}%`);
  host.style.setProperty('--fx-haze-feather', `${fy * 100}%`);
  host.classList.toggle('fx-haze-atmos', depth > 0 || fy > 0);
  const unstyle = () => { host.classList.remove('fx-haze-atmos', 'fx-live'); ['--fx-haze-tint', '--fx-haze-horizon', '--fx-haze-feather'].forEach((p) => host.style.removeProperty(p)); };
  if (state.reduced || lowPower()) return unstyle;

  const canvas = document.createElement('canvas');
  canvas.className = 'fx-haze__gl';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = createGL(canvas, FRAG);
  if (!gl) return unstyle;
  img.after(canvas);

  const [ox, oy] = pair(host, 'data-haze-focus', [0.5, 0.5]);
  let size = [0, 0], t = Math.random() * 50, ready = false, off = null, dead = false, visible = false;

  const layout = () => {
    if (!ready) return;
    const r = dpr(1.5);
    const w = Math.max(1, Math.round(host.clientWidth * r)), h = Math.max(1, Math.round(host.clientHeight * r));
    gl.resize(w, h);
    gl.set('u_res', w, h);
    gl.set('u_fit', ...coverFit(size[0], size[1], w, h, ox, oy));
  };
  const draw = (s, dt = 0) => { t += dt / 1000; gl.set('u_t', t); gl.draw(); };
  const run = () => {
    if (visible && ready && !off) off = onFrame(draw);
    else if ((!visible || !ready) && off) { off(); off = null; }
  };
  const ro = new ResizeObserver(() => { layout(); draw(); });

  loaded(img).then(() => {
    if (dead) return;
    size = gl.texture(img, 0, 'u_img');
    gl.set('u_str', num(host, 'data-haze-strength', 0.4));
    gl.set('u_hor', num(host, 'data-haze-horizon', 0.62));
    gl.set('u_band', num(host, 'data-haze-band', 0.16));
    gl.set('u_bloom', num(host, 'data-haze-bloom', 0.35));
    gl.set('u_depth', depth);
    gl.set('u_fe', Math.max(fx, 1e-4), Math.max(fy, 1e-4));
    gl.set('u_tint', ...tint);
    gl.set('u_thr', Math.max(0.5, 0.2126 * tint[0] + 0.7152 * tint[1] + 0.0722 * tint[2] + 0.06));
    gl.set('u_glow', ...hex(host.getAttribute('data-haze-glow'), [0.965, 0.635, 0.353]));
    gl.set('u_tri', img.classList.contains('fx-tritone-haze') || host.getAttribute('data-haze-grade') === 'tritone' ? 1 : 0);
    ready = true;
    layout(); draw();
    host.classList.add('fx-live');
    ro.observe(host);
    run();
  }).catch(() => {});

  const unwatch = watch(host, (v) => { visible = v; run(); }, true);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); host.classList.remove('fx-live'); ready = false; run(); });

  return () => { dead = true; unwatch(); off?.(); ro.disconnect(); gl.lose(); canvas.remove(); unstyle(); };
});
