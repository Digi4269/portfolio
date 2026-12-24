/* Het schot: a howitzer in orange fog, driven by scroll.

   What is drawn (WebGL2, one canvas, one tone per pixel):
   - the field: 130 stabilised frames of the film stacked into one sharp,
     graded still, continued to the left as fog and dark ground;
   - the barrel on a layer of its own, it recoils the way it did in the film;
   - the real smoke, taken out of the film frame by frame: how much smoke is
     behind the vehicle, how much in front of it, and how it is lit;
   - more smoke in the same tones, which grows out of the frame;
   - the two lines of text, so the smoke can roll over them.
   Every tone goes through the same ramp: #160803, #B9460E, #E06A26, #F6A25A.

   Scroll picks the moment. Only the shot itself runs on the clock: once it is
   reached it plays at the speed it had, and after that scroll takes over.
   Nothing here blocks or changes scrolling. */

const root = document.querySelector('[data-shot]');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

const DIR = new URL('../img/defensie-a/', import.meta.url).href;

/* film frames (60 per second) that have a smoke map, four to a sheet */
const range = (a, b, s) => { const r = []; for (let i = a; i < b; i += s) r.push(i); return r; };
const FRAMES = [...range(247, 254, 1), ...range(255, 300, 2), ...range(302, 343, 3), ...range(348, 475, 6)];
const ROWS = 4;
const START = 246;                       // the last still frame
const SHOT_END = 306;                    // up to here the shot plays by itself
const LAST = FRAMES[FRAMES.length - 1];

/* how far the barrel is pushed back, in film pixels, measured in the film */
const RECOIL = [[246, 0], [247, 1.5], [248, 9], [249, 14], [255, 15], [261, 13], [270, 9], [282, 6], [294, 3], [310, 0]];

/* the scroll track, 0 to 1. It begins when the picture stands still, and the
   shot follows one to two turns of the wheel later, never while it scrolls in. */
const AT_SHOT = 0.0933;
const FILM = [0.1136, 0.580];               // scroll takes the smoke further
const COVER = [0.289, 0.767];            // first the real smoke alone, then ours fills the screen
const WORDS = [0.673, 0.907];             // and lets go of the second line

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * (3 - 2 * t);
const part = (q, [a, b]) => clamp01((q - a) / (b - a));

const VERT = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uSize;      // canvas, device px
uniform float uDpr;
uniform vec3 uView;      // film px at the left and top edge, css px per film px
uniform vec2 uZoom;      // how close, css px per film px is multiplied by x
uniform vec2 uPlate;     // left edge and width of the field, film px
uniform vec3 uSun;
uniform float uTime, uFrame, uMix, uSmoke, uRecoil, uLeft, uCover, uFar, uWords, uReady, uPeek;
uniform vec2 uRowA;
uniform sampler2D tField, tGun, tA, tB, tCloud, tRamp, tText;
out vec4 o;

float ss(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
float cloud(vec2 q) { return texture(tCloud, q).r * 2. - 1.; }
vec3 smokeAt(sampler2D t, float row, vec2 w) {
  // three maps next to each other, four frames under each other
  vec2 q = clamp(w, vec2(.0022), vec2(.9978));
  float y = (row + q.y) / 4.;
  return vec3(texture(t, vec2(q.x / 3., y)).r, texture(t, vec2((q.x + 1.) / 3., y)).r, texture(t, vec2((q.x + 2.) / 3., y)).r);
}
float hash(vec2 q) { q = fract(q * vec2(.1031, .1030)); q += dot(q, q.yx + 33.33); return fract((q.x + q.y) * q.x); }

void main() {
  vec2 px = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);
  vec2 css = px / uDpr;
  vec2 n = uView.xy + css / uView.z;
  n = vec2(400., 700.) + (n - vec2(400., 700.)) / uZoom.x;

  // --- the field
  float T = n.y < 542. ? .7 : texture(tField, vec2((n.x - uPlate.x) / uPlate.y, (n.y - 540.) / 470.)).r;
  T = mix(T, .02, ss(960., 1005., n.y));
  float sky = ss(.52, .69, T) * ss(700., 640., n.y);
  float sd = distance(n, uSun.xy) / uSun.z;
  float sun = (.15 * ss(1.55, .35, sd) + .11 * exp(-sd * sd * .11)) * sky * ss(0., 160., css.y);

  // fog that drifts through the trees and over the ground
  float f1 = cloud(n / vec2(1150., 620.) + vec2(uTime * .0065, 0.));
  float f2 = cloud(n / vec2(640., 380.) + vec2(uTime * .011, .37));
  float low = ss(600., 690., n.y) * ss(800., 735., n.y);

  // --- the vehicle and its barrel
  vec2 g = (n - vec2(235., 570.)) / vec2(296., 210.);
  float inG = step(0., g.x) * step(g.x, 1.) * step(0., g.y) * step(g.y, 1.);
  float body = texture(tGun, vec2(clamp(g.x, .002, .998) / 3., g.y)).r * inG;
  vec2 b = (n + uRecoil * vec2(.8156, -.5786) - vec2(235., 570.)) / vec2(296., 210.);
  float inB = step(0., b.x) * step(b.x, 1.) * step(0., b.y) * step(b.y, 1.);
  float bx = clamp(b.x, .002, .998);
  float barA = ss(.25, .75, texture(tGun, vec2((bx + 2.) / 3., b.y)).r) * inB * (1. - ss(.6, .95, body));
  float barT = texture(tGun, vec2((bx + 1.) / 3., b.y)).r;

  T = mix(T, .70, clamp(low * (.22 + .34 * f1 + .22 * f2), 0., .6) * (1. - .75 * body));
  T += sun;
  T = mix(T, barT, barA);
  float gun = max(body, barA);

  // --- the real smoke
  // two layers at an angle, so the pattern never shows its repeat
  vec2 n1 = mat2(.88, .47, -.47, .88) * n, n2 = mat2(.77, -.64, .64, .77) * n;
  float nv = .72 * cloud(n1 / vec2(470., 390.) + vec2(uTime * .010, uTime * -.006) + .04 * vec2(f2, f1))
           + .62 * cloud(n2 / vec2(830., 690.) + vec2(uTime * -.007, uTime * .005));
  if (uSmoke > 0.) {
    vec2 w = (n - vec2(100., 150.)) / vec2(640., 660.);
    w += uSmoke * .006 * ss(255., 300., uFrame) * vec2(f2, nv);          // it keeps moving when you stop
    vec3 s = mix(smokeAt(tA, uRowA.x, w), smokeAt(tB, uRowA.y, w), uMix);
    float edge = ss(0., .10, w.y) * step(w.y, 1.);
    float seam = n.x + 38. * nv + 32. * f1;                                // no straight edge where the film stops
    float ours = mix(ss(118., 212., seam) * ss(101., 116., n.x), 1., ss(222., 240., n.x));
    float a = mix(s.x, s.y, gun) * edge * uSmoke * ours;
    T = mix(T, s.z, a);
    // and further to the left, where the film stops
    float x = n.x + 85. * f2 + 40. * nv;
    float e = ss(uLeft - 70., uLeft + 90., x) * (1. - ours) * (1. - gun)
            * ss(585., 660., n.y + 55. * f1 + 26. * nv) * ss(790., 764., n.y + 5. * nv) * uSmoke;
    T = mix(T, .785 + .075 * nv, e * .96);
  }

  // while the part is still scrolling in, its top edge is the plain haze above it
  T = mix(T, .70, uPeek * (1. - ss(0., 190., css.y)));

  // --- the words of then lie in the fog, under the smoke
  vec2 tx = texture(tText, px / uSize).rg;
  T = mix(T, .0, tx.x);

  // --- the smoke grows out of the frame
  float c = 0.;
  if (uCover > 0.) {
    vec2 d = (n - vec2(560., 720.)) * vec2(1., 1.18);
    float big = cloud(n / vec2(980., 760.) - vec2(uTime * .008, .2)) * .75 + nv * .42;
    float R = mix(-240., uFar + 420., uCover);
    c = ss(0., 1., (R - length(d) + 190. * big) / 330.);
    float calm = 1. - ss(.12, .95, uWords);
    float volume = .13 * nv + .07 * f2 + .05 * cloud(n / vec2(170., 130.) + vec2(uTime * .014, 0.));
    float y = css.y / (uSize.y / uDpr);
    float C = .70 + calm * (.055 + volume) + (1. - calm) * .30 * volume * ss(.86, .25, y);
    T = mix(T, C, c);
  }

  // --- and what it leaves behind
  if (uWords > 0.) {
    float order = .5 + .5 * clamp(nv * .8 + f2 * .5, -1., 1.);
    float v = ss(0., .34, uWords * 1.34 - (order * .62 + .38 * css.x / (uSize.x / uDpr)));
    T = mix(T, .0, tx.y * v);
  }

  T = mix(.7, T, uReady);
  float h = hash(px + fract(uTime) * 91.7) + hash(px + 47.3 + fract(uTime) * 53.1) - 1.;
  T += h * .010 * (1. - ss(.85, 1., uCover)) * uReady;
  o = vec4(texture(tRamp, vec2((clamp(T, 0., 1.) * 255. + .5) / 256., .5)).rgb + h * .5 / 255., 1.);
}`;

function start() {
  const track = root.querySelector('[data-shot-track]');
  const stage = root.querySelector('[data-shot-stage]');
  const canvas = root.querySelector('[data-shot-canvas]');
  const lines = [root.querySelector('[data-shot-then]'), root.querySelector('[data-shot-now]')];

  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) return null;

  const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(prog)); return null; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {};
  for (let i = 0, k = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i < k; i++) { const a = gl.getActiveUniform(prog, i); U[a.name] = gl.getUniformLocation(prog, a.name); }
  ['tField', 'tGun', 'tA', 'tB', 'tCloud', 'tRamp', 'tText'].forEach((name, i) => gl.uniform1i(U[name], i));

  const phone = matchMedia('(max-width: 700px)').matches;
  gl.uniform2f(U.uPlate, phone ? 100 : -565, phone ? 635 : 1300);

  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  function texture({ src = null, format = 'R8', repeat = false, mip = false }) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, t);
    const f = { R8: gl.RED, RG8: gl.RG, RGB8: gl.RGB }[format];
    if (src) gl.texImage2D(gl.TEXTURE_2D, 0, gl[format], f, gl.UNSIGNED_BYTE, src);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl[format], 1, 1, 0, f, gl.UNSIGNED_BYTE, new Uint8Array(4));
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }
  const bound = [];
  const bind = (unit, t) => { if (bound[unit] === t) return; bound[unit] = t; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
  const empty = texture({});
  for (let i = 0; i < 7; i++) bind(i, empty);

  /* ---------- loading: only when the part comes near ---------- */
  const image = async (name) => {
    const r = await fetch(DIR + name);
    if (!r.ok) throw new Error(name);
    return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  };
  const breathe = () => new Promise((ok) => { requestAnimationFrame(() => setTimeout(ok, 0)); });
  const sheets = [];
  let field = false;
  let loading = false;
  async function load() {
    if (loading) return;
    loading = true;
    const [a, b, c, d] = await Promise.all([image(phone ? 'veld-1270.webp' : 'veld-2600.webp'), image('stuk.webp'), image('wolk.webp'), image('toon.png')]);
    bind(0, texture({ src: a, mip: true }));
    bind(1, texture({ src: b }));
    bind(4, texture({ src: c, repeat: true, mip: true }));
    bind(5, texture({ src: d, format: 'RGB8' }));
    field = true;
    canvas.hidden = false;
    fit();
    const count = Math.ceil(FRAMES.length / ROWS);
    const coming = Array.from({ length: count }, (_, k) => image(`rook${phone ? '-m' : ''}-${String(k).padStart(2, '0')}.webp`));
    coming.forEach((p) => p.catch(() => {}));
    for (let k = 0; k < count; k++) {
      const img = await coming[k];
      await breathe();                       // one sheet per frame at most
      sheets[k] = texture({ src: img });
      img.close();
    }
  }

  /* ---------- size, and the words as a texture ---------- */
  let W = 0, H = 0, dpr = 1, top = 0, span = 1, view = null;
  const paper = document.createElement('canvas');
  const pen = paper.getContext('2d', { willReadFrequently: false });
  let words = null;

  function fit() {
    W = stage.clientWidth;
    H = stage.clientHeight;
    const small = window.innerHeight;        // the visible height on a phone with its bars
    dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3.4e6 / (W * H)));
    const cw = Math.round(W * dpr), ch = Math.round(H * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; gl.viewport(0, 0, cw, ch); }
    const r = track.getBoundingClientRect();
    top = r.top + window.scrollY;
    span = Math.max(1, r.height - small);

    if (W / H > 0.9) {
      const s = Math.max(W / 1120, (small * 0.8) / 600);
      view = { s, x: W / s >= 600 ? 737 - W / s : 380 - W / s / 2, y: 765 - (small * 0.81) / s, sun: [100, 566, 42] };
    } else {
      const s = Math.max(W / 400, (small * 0.72) / 612);
      view = { s, x: 382 - W / s / 2, y: 765 - (small * 0.73) / s, sun: [238, 470, 34] };
    }
    const corner = (x, y) => Math.hypot(x - 560, (y - 720) * 1.18);
    const x1 = view.x + W / view.s, y1 = view.y + H / view.s;
    view.far = Math.max(corner(view.x, view.y), corner(x1, view.y), corner(view.x, y1), corner(x1, y1));

    // the words, on the spot where the page puts them
    paper.width = cw; paper.height = ch;
    pen.fillStyle = '#000'; pen.fillRect(0, 0, cw, ch);
    pen.globalCompositeOperation = 'lighter';
    pen.textBaseline = 'alphabetic';
    const s0 = stage.getBoundingClientRect();
    lines.forEach((line, i) => {
      const cs = getComputedStyle(line);
      const size = parseFloat(cs.fontSize);
      pen.font = `800 expanded ${size * dpr}px Archivo, sans-serif`;
      if ('letterSpacing' in pen) pen.letterSpacing = `${-0.02 * size * dpr}px`;
      pen.fillStyle = i ? '#0f0' : '#f00';
      for (const span1 of line.children) {
        const b = span1.getBoundingClientRect();
        const m = pen.measureText(span1.textContent);
        const asc = m.fontBoundingBoxAscent, desc = m.fontBoundingBoxDescent;
        pen.fillText(span1.textContent, (b.left - s0.left) * dpr, (b.top - s0.top + b.height / 2) * dpr + (asc - desc) / 2);
      }
    });
    pen.globalCompositeOperation = 'source-over';
    if (words) gl.deleteTexture(words);
    words = texture({ src: paper, format: 'RG8' });
    bind(6, words);
  }

  /* ---------- the moment ---------- */
  let film = START;                          // where we are in the film
  let cover = 0, near = 0, said = 0;
  let ready = 0;
  let lastNow = 0;
  let time = 0;

  const recoil = (f) => {
    if (f <= RECOIL[0][0]) return 0;
    for (let i = 1; i < RECOIL.length; i++) if (f <= RECOIL[i][0]) {
      const [a, u] = RECOIL[i - 1], [b, v] = RECOIL[i];
      return u + ((f - a) / (b - a)) * (v - u);
    }
    return 0;
  };
  const loadedUpTo = () => { let k = 0; while (sheets[k]) k++; return k ? FRAMES[Math.min(k * ROWS, FRAMES.length) - 1] : START; };

  function step(dt, q) {
    if (field) ready = Math.min(1, ready + dt / 500);
    // the film: a still, the shot on the clock, then wherever scroll is
    if (q < AT_SHOT) film = Math.max(START, film - dt * 0.15);
    else {
      const goal = Math.min(loadedUpTo(), SHOT_END + part(q, FILM) * (LAST - SHOT_END));
      const lag = goal - film;
      if (lag > 0) film = Math.min(goal, film + dt * 0.06 * (lag > 70 ? 1.7 : 1));
      else if (loadedUpTo() > SHOT_END) film = Math.min(loadedUpTo(), film + dt * 0.006);   // smoke never stands still
    }
    const ease = 1 - Math.exp(-dt / 90);
    const to = (v, g) => (Math.abs(g - v) < 0.0004 ? g : v + (g - v) * ease);
    if (q === 1) { cover = said = near = 1; return; }     // past it: the edge with the next part is flat
    cover = to(cover, part(q, COVER));
    said = to(said, part(q, WORDS));
    near = to(near, clamp01(q / 0.787));
  }

  function draw() {
    gl.uniform2f(U.uSize, canvas.width, canvas.height);
    gl.uniform1f(U.uDpr, dpr);
    gl.uniform3f(U.uView, view.x, view.y, view.s);
    gl.uniform2f(U.uZoom, 1 + 0.07 * near, 0);
    gl.uniform3f(U.uSun, view.sun[0], view.sun[1], view.sun[2]);
    gl.uniform1f(U.uTime, time);
    gl.uniform1f(U.uReady, smooth(ready));
    gl.uniform1f(U.uPeek, clamp01((top - window.scrollY) / 160));
    let k = 0;
    while (k < FRAMES.length - 1 && FRAMES[k + 1] <= film) k++;
    const k2 = Math.min(k + 1, FRAMES.length - 1);
    const on = film > START && sheets[k >> 2] && sheets[k2 >> 2];
    if (on) {
      bind(2, sheets[k >> 2]);
      bind(3, sheets[k2 >> 2]);
      gl.uniform2f(U.uRowA, k % ROWS, k2 % ROWS);
      gl.uniform1f(U.uMix, k2 > k ? clamp01((film - FRAMES[k]) / (FRAMES[k2] - FRAMES[k])) : 0);
    }
    gl.uniform1f(U.uSmoke, on ? clamp01(film - START) : 0);
    gl.uniform1f(U.uFrame, film);
    gl.uniform1f(U.uRecoil, recoil(film));
    gl.uniform1f(U.uLeft, 210 - 640 * clamp01((film - 262) / (LAST - 262)) ** 0.8);
    gl.uniform1f(U.uCover, cover);
    gl.uniform1f(U.uFar, view.far);
    gl.uniform1f(U.uWords, said);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /* ---------- one loop, only while the part is on screen ---------- */
  let raf = 0;
  let inView = false;
  function frame(now) {
    raf = 0;
    if (!inView) { lastNow = 0; return; }
    const dt = lastNow ? Math.min(now - lastNow, 50) : 16;
    lastNow = now;
    time = (time + dt / 1000) % 3600;
    const q = clamp01((window.scrollY - top) / span);
    step(dt, q);
    if (field) draw();
    raf = requestAnimationFrame(frame);
  }
  const wake = () => { if (inView && !raf) raf = requestAnimationFrame(frame); };

  const nearby = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { nearby.disconnect(); load().catch(stop); } }, { rootMargin: '160% 0px' });
  const seen = new IntersectionObserver((es) => {
    const e = es[es.length - 1];
    inView = e.isIntersecting;
    // scrolled back above it: ready for the next shot, before it can be seen again
    if (!inView && e.boundingClientRect.top > 0) {
      film = START; cover = near = said = 0;
      if (field) draw();
    }
    wake();
  });
  let ro = null;
  const again = () => { fit(); wake(); };

  function stop() {                          // back to the still
    nearby.disconnect(); seen.disconnect(); if (ro) ro.disconnect();
    removeEventListener('resize', again);
    inView = false; cancelAnimationFrame(raf);
    root.classList.remove('shot--live');
    canvas.hidden = true;
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
  }

  root.classList.add('shot--live');
  fit();
  nearby.observe(track);
  seen.observe(stage);
  addEventListener('resize', again);
  ro = new ResizeObserver(() => { const r = track.getBoundingClientRect(); top = r.top + window.scrollY; });
  ro.observe(document.body);
  document.fonts.load('800 expanded 40px Archivo', 'Nu').then(again, () => {});
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (root.classList.contains('shot--live')) stop(); });
  return stop;
}

if (root) {
  let stop = null;
  const choose = () => {
    if (!reduce.matches && !stop) stop = start();
    // a canvas that gave up its context cannot be used again: the still stays
    else if (reduce.matches && stop) { stop(); stop = () => {}; }
  };
  choose();
  reduce.addEventListener('change', choose);
}
