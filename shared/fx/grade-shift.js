// Grade shift: scroll-scrubbed change from grade .a (infrared) to .b (colour) of one frame.
// <div data-grade-shift data-grade-shift-length="200vh"><img class="a" ...><img class="b" ...></div>
// WebGL luma-keyed dissolve (bright areas and those nearest the light turn first); no .a = infrared
// built from .b in the shader. Fallbacks: CSS mask wipe; reduced motion: crossfade.
import { define, pin, track, pinned, onScroll, watch, state, dpr, num, pair, clamp, lowPower } from './core.js?v=7e36e30f';
import { createGL, coverFit, loaded, NOISE } from './gl.js?v=7e36e30f';

const FRAG = NOISE + `
uniform sampler2D u_a, u_b;
uniform vec4 u_fa, u_fb;
uniform vec2 u_res, u_light;
uniform float u_p, u_soft, u_synth, u_dir;
varying vec2 v_uv;
const vec3 LUM = vec3(.2126, .7152, .0722);
vec3 infrared(vec2 uv, vec3 c){
  vec3 g = texture2D(u_b, uv, 4.).rgb;
  float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  float leaf = max(c.g - max(c.r, c.b), 0.);  // foliage glows white (Wood effect)
  float ir = .5 * c.r + .72 * c.g - .7 * c.b + leaf * 2.8;  // blue sky falls to near black
  float L = mix(dot(c, LUM), ir, smoothstep(.04, .22, sat));
  L = smoothstep(.03, .92, L);
  L += max(dot(g, LUM) - .5, 0.) * .5;  // halation around highlights
  return vec3(L * 1.02, L, L * .97);
}
void main(){
  vec2 ub = u_fb.zw + v_uv * u_fb.xy;
  vec3 b = texture2D(u_b, ub).rgb;
  vec3 a = u_synth > .5 ? infrared(ub, b) : texture2D(u_a, u_fa.zw + v_uv * u_fa.xy).rgb;
  float lum = dot(texture2D(u_b, ub, 3.).rgb, LUM);  // soft key: whole bright regions turn together
  vec2 q = vec2((v_uv.x - u_light.x) * u_res.x / u_res.y, 1. - v_uv.y - u_light.y);
  float near = 1. - clamp(length(q) * .75, 0., 1.);
  float k = mix(lum, near, u_dir) + (vnoise(v_uv * u_res / 70.) - .5) * .12;
  float th = mix(1.12 + u_soft, -.12 - u_soft, u_p);
  float m = smoothstep(th - u_soft, th + u_soft, k);
  vec3 c = mix(a, b, m) + vec3(1., .72, .42) * m * (1. - m) * .3; // faint warm burn where colour arrives
  gl_FragColor = vec4(c, 1.);
}`;

export const { init, destroy } = define('[data-grade-shift]', (host) => {
  const b = host.querySelector('img.b') || host.querySelector('img:last-of-type');
  let a = host.querySelector('img.a');
  if (!b) return;
  if (a === b) a = null;
  const length = host.getAttribute('data-grade-shift-length');
  const pinning = length && !state.reduced ? pin(host, length) : null;
  const stage = pinning ? pinning.stage : host;
  const m = track(host);
  const [lx, ly] = pair(host, 'data-grade-shift-light', [0.85, 0.2]);
  const synth = !a || host.getAttribute('data-grade-shift-ir') === 'synth' || a.getAttribute('src') === b.getAttribute('src');
  host.style.setProperty('--fx-gs-angle', `${(Math.atan2(0.5 - lx, ly - 0.5) * 180) / Math.PI}deg`);

  const progress = () => (pinning ? pinned(m) : clamp((state.y - m.top + state.vh * 0.85) / (state.vh * 0.8)));

  let gl = null, canvas = null, ready = false, dead = false, size = [];
  if (!state.reduced && !lowPower()) {
    canvas = document.createElement('canvas');
    canvas.className = 'fx-gs__gl';
    canvas.setAttribute('aria-hidden', 'true');
    gl = createGL(canvas, FRAG);
    if (gl) b.after(canvas); else canvas = null;
  }
  host.classList.add(gl ? 'fx-gs-gl' : state.reduced ? 'fx-gs-fade' : 'fx-gs-css');
  host.classList.toggle('fx-gs-synth', synth);
  let clone = null;
  const ensureClone = () => {  // CSS stand-in for a missing .a: a grey, contrasty copy of .b
    if (a) { if (synth) a.classList.add('fx-gs-clone'); return; }
    if (clone) return;
    clone = Object.assign(b.cloneNode(), { className: 'a fx-gs-clone', alt: '' });
    clone.setAttribute('aria-hidden', 'true');
    b.before(clone);
  };
  if (!gl) ensureClone();

  const layout = () => {
    if (!ready) return;
    const r = dpr(1.5);
    const w = Math.max(1, Math.round(stage.clientWidth * r)), h = Math.max(1, Math.round(stage.clientHeight * r));
    gl.resize(w, h);
    gl.set('u_res', w, h);
    gl.set('u_fb', ...coverFit(size[0], size[1], w, h));
    if (!synth) gl.set('u_fa', ...coverFit(size[2], size[3], w, h));
  };
  const render = () => {
    const p = progress();
    if (gl) { if (ready) { gl.set('u_p', p); gl.draw(); } }
    else host.style.setProperty('--fx-gs', p.toFixed(4));
  };
  const ro = gl && new ResizeObserver(() => { layout(); render(); });
  const fallback = () => {
    ready = false; gl = null;
    host.classList.remove('fx-live');
    host.classList.replace('fx-gs-gl', 'fx-gs-css');
    ensureClone(); render();
  };

  if (gl) {
    Promise.all([loaded(b), synth ? null : loaded(a)]).then(() => {
      if (dead) return;
      size = gl.texture(b, 0, 'u_b');
      if (!synth) size.push(...gl.texture(a, 1, 'u_a'));
      gl.set('u_synth', synth ? 1 : 0);
      gl.set('u_soft', num(host, 'data-grade-shift-soft', 0.14));
      gl.set('u_dir', host.getAttribute('data-grade-shift-mode') === 'wipe' ? 0.85 : num(host, 'data-grade-shift-dir', 0.3));
      gl.set('u_light', lx, ly);
      ready = true;
      layout(); render();
      host.classList.add('fx-live');
      ro.observe(stage);
    }).catch(() => fallback());
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fallback(); });
  }

  let off = null;
  const unwatch = watch(host, (vis) => {
    if (vis && !off) off = onScroll(render);
    else if (!vis && off) { off(); off = null; }
  });
  render();

  return () => {
    dead = true; unwatch(); off?.(); m.off(); ro?.disconnect();
    gl?.lose(); canvas?.remove(); clone?.remove(); a?.classList.remove('fx-gs-clone');
    host.classList.remove('fx-gs-gl', 'fx-gs-css', 'fx-gs-fade', 'fx-gs-synth', 'fx-live');
    host.style.removeProperty('--fx-gs'); host.style.removeProperty('--fx-gs-angle');
    pinning?.undo();
  };
});
