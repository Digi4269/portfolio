// WebGL plumbing for haze.js and grade-shift.js: WebGL2 (mipmaps on any size), WebGL1 fallback,
// GLSL ES 1.00 shaders, one full-screen triangle.

const VERT = `attribute vec2 p;varying vec2 v_uv;void main(){v_uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;

// cheap value noise, shared by the fragment shaders
export const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(h21(i),h21(i+vec2(1.,0.)),f.x),mix(h21(i+vec2(0.,1.)),h21(i+1.),f.x),f.y);}`;

export function createGL(canvas, frag) {
  const o = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'low-power' };
  const g = canvas.getContext('webgl2', o) || canvas.getContext('webgl', o);
  if (!g) return null;
  const v2 = typeof WebGL2RenderingContext !== 'undefined' && g instanceof WebGL2RenderingContext;
  const prog = g.createProgram();
  for (const [type, src] of [[g.VERTEX_SHADER, VERT], [g.FRAGMENT_SHADER, 'precision mediump float;' + frag]]) {
    const s = g.createShader(type);
    g.shaderSource(s, src);
    g.compileShader(s);
    if (!g.getShaderParameter(s, g.COMPILE_STATUS) && !g.isContextLost()) { console.warn('[fx] shader:', g.getShaderInfoLog(s)); return null; }
    g.attachShader(prog, s);
  }
  g.bindAttribLocation(prog, 0, 'p');
  g.linkProgram(prog);
  if (!g.getProgramParameter(prog, g.LINK_STATUS)) return null;
  g.useProgram(prog);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  g.enableVertexAttribArray(0);
  g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);

  const locs = {};
  const u = (name) => (name in locs ? locs[name] : (locs[name] = g.getUniformLocation(prog, name)));
  return {
    g,
    set(name, ...v) { const l = u(name); if (l !== null) g[`uniform${v.length}f`](l, ...v); },
    /** upload an <img> as a mipmapped texture into unit i (WebGL1: resampled to power-of-two) */
    texture(img, i, name) {
      let src = img;
      const w = img.naturalWidth, h = img.naturalHeight;
      const max = Math.min(g.getParameter(g.MAX_TEXTURE_SIZE), 4096);
      const pot = (n) => 2 ** Math.round(Math.log2(n));
      if (!v2 || w > max || h > max) {
        const c = document.createElement('canvas');
        c.width = Math.min(v2 ? w : pot(w), max);
        c.height = Math.min(v2 ? h : pot(h), max);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        src = c;
      }
      const t = g.createTexture();
      g.activeTexture(g.TEXTURE0 + i);
      g.bindTexture(g.TEXTURE_2D, t);
      g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src);
      g.generateMipmap(g.TEXTURE_2D);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      const l = u(name);
      if (l !== null) g.uniform1i(l, i);
      return [w, h];
    },
    resize(w, h) {
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      g.viewport(0, 0, w, h);
    },
    draw() { g.drawArrays(g.TRIANGLES, 0, 3); },
    lose() { g.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}

/** uv scale/offset that makes an image `cover` a box, with a focus point (0..1, y from top) */
export function coverFit(iw, ih, bw, bh, fx = 0.5, fy = 0.5) {
  const ia = iw / ih, ba = bw / bh;
  let sx = 1, sy = 1;
  if (ia > ba) sx = ba / ia; else sy = ia / ba;
  return [sx, sy, (1 - sx) * fx, (1 - sy) * (1 - fy)];
}

/** resolve once an <img> is decoded and usable as a texture */
export const loaded = (img) =>
  img.complete && img.naturalWidth
    ? Promise.resolve(img)
    : new Promise((res, rej) => { img.addEventListener('load', () => res(img), { once: true }); img.addEventListener('error', rej, { once: true }); });
