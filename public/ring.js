// ring.js: the smart ring and the JSON glyphs that orbit it.
//
// Hand-written WebGL2, no dependencies. A lathed band is shaded against a small
// procedural studio environment; a few thousand point sprites, each one a
// character from the CLI's JSON output, fly between "shapes" (charts laid out
// in the ring's own plane). Callers decide which shape to show and with which
// values. Nothing here invents data.
//
// One renderer is shared by several stages on the page: mount() moves the
// canvas into whichever stage is on screen, so there is only ever one context
// and one animation loop.

const TAU = Math.PI * 2;
const CAM = 6.2; // camera distance, in ring radii
const NEAR = (CAM - 3) / CAM, FAR = (CAM + 3) / CAM;
const PB = 2 / (1 / FAR - 1 / NEAR), PA = 1 - PB / FAR;
const RC = 0.905; // centre radius of the band's cross-section
const GLYPHS = '0123456789{}:",.';

const PROJECT = `
uniform mat3 uR; uniform vec2 uC, uS;
vec4 project(vec3 v){
  float w = (${CAM.toFixed(2)} - v.z) / ${CAM.toFixed(2)};
  return vec4(uC * w + v.xy * uS, ${PA.toFixed(6)} * w + (${PB.toFixed(6)}), w);
}`;

const RING_VS = `#version 300 es
precision highp float;
in vec3 aPos; in vec3 aNor;
uniform float uSensor;
out vec3 vL, vN, vV;
${PROJECT}
void main(){
  vec3 p = aPos;
  float r = length(p.xy), th = atan(p.y, p.x);
  if (r < ${RC}) { // three sensor domes on the inner face
    for (int i = -1; i < 2; i++) {
      float d = th - uSensor - float(i) * .36;
      d = atan(sin(d), cos(d));
      float q = length(vec2(d * .82, p.z)) / .115;
      p.xy *= 1. - .022 * smoothstep(1., .25, q);
    }
  }
  vL = p; vN = uR * aNor; vV = uR * p;
  gl_Position = project(vV);
}`;

const RING_FS = `#version 300 es
precision highp float;
in vec3 vL, vN, vV;
uniform float uSensor, uArc, uLight, uTime, uGlow;
uniform vec3 uAcc, uLed;
uniform mat3 uR;
out vec4 o;
float softbox(vec3 d, vec3 n, vec3 up, vec2 half_, float soft){
  n = normalize(n);
  float k = dot(d, n);
  if (k <= .02) return 0.;
  vec3 t = normalize(cross(up, n)), b = cross(n, t);
  vec2 q = abs(vec2(dot(d, t), dot(d, b)) / k);
  vec2 e = smoothstep(half_ + soft, half_ - soft, q);
  return e.x * e.y;
}
vec3 env(vec3 d, float s){
  vec3 c = mix(vec3(.010,.008,.007), vec3(.060,.048,.042), smoothstep(-.7, 1., d.y));
  float ember = exp(-pow((d.y + .22) / (.15 + s), 2.));
  c += vec3(1., .33, .13) * ember * (.35 + .65 * smoothstep(-.4, .9, d.x)) * .9;
  float a = (uLight - 1.) * 2.6; // the key light swings in on load
  vec3 key = vec3(-.62 * cos(a) + sin(a) * .9, .74, .52 * cos(a));
  c += vec3(1., .92, .84) * softbox(d, key, vec3(0,1,0), vec2(.95,.30), .10 + s) * 4.2 * uLight;
  c += vec3(.66, .76, 1.) * softbox(d, vec3(.92,.05,.42), vec3(0,1,0), vec2(.09,1.1), .05 + s) * 1.9 * uLight;
  c += vec3(1., .50, .28) * softbox(d, vec3(.25,.30,-.95), vec3(0,1,0), vec2(1.5,.10), .06 + s) * 5. ;
  return c;
}
float hash(float n){ return fract(sin(n * 127.1) * 43758.5453); }
float noise(float x){ float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.), f * f * (3. - 2. * f)); }
void main(){
  vec3 N = normalize(vN);
  vec3 V = normalize(vec3(0., 0., ${CAM.toFixed(2)}) - vV);
  float r = length(vL.xy), th = atan(vL.y, vL.x);
  vec3 radial = uR * vec3(vL.xy / r, 0.), axis = uR * vec3(0., 0., 1.);
  float inner = smoothstep(.02, .5, -dot(N, radial));
  // brushed metal: fine streaks that run around the band
  float streak = noise(vL.z * 170. + 40.) - .5 + .6 * (noise(vL.z * 410.) - .5);
  vec3 Nm = normalize(N + axis * streak * .055 * (1. - inner));
  float nv = max(dot(Nm, V), 0.);
  float fr = .72 * pow(1. - nv, 5.);
  vec3 R = reflect(-V, Nm);
  vec3 F = mix(vec3(.40,.355,.33), vec3(1.), fr);
  vec3 metal = env(R, .10) * F;

  // inner face: smoked resin over a flex circuit, with three emitters
  vec3 resin = vec3(.010,.008,.0075);
  float ringY = vL.z;
  float d0 = atan(sin(th - uSensor), cos(th - uSensor));
  float trace = 0.;
  for (int i = 0; i < 4; i++) {
    float y = -.17 + .113 * float(i) + .022 * sign(sin(th * 7. + float(i) * 2.1));
    trace += smoothstep(.0075, .003, abs(ringY - y));
  }
  resin += vec3(.55,.22,.10) * trace * .10 * smoothstep(.45, .62, abs(d0));
  vec3 led = vec3(0.);
  for (int i = -1; i < 2; i++) {
    float d = atan(sin(d0 - float(i) * .36), cos(d0 - float(i) * .36));
    float q = length(vec2(d * .82, ringY));
    vec3 col = i == 0 ? uLed : mix(uLed, uAcc, .55);
    float on = .75 + .25 * sin(uTime * 2.1 + float(i) * 1.7);
    led += col * (smoothstep(.050, .020, q) * 5. + exp(-q * q * 90.) * 1.1 + .20 * exp(-q * 3.2)) * on;
    led += vec3(.5,.45,.42) * smoothstep(.012, .0, abs(q - .098)) * .10;
  }
  float nvI = max(dot(N, V), 0.);
  float fi = .05 + .95 * pow(1. - nvI, 5.);
  vec3 glass = resin + led * uGlow + env(reflect(-V, N), .03) * fi * .75;

  vec3 c = mix(metal, glass, inner);

  // a hairline of light on the front edge; its length is a value (uArc)
  float front = smoothstep(.55, .9, dot(N, axis));
  float turn = fract((1.5707963 - th) / ${TAU.toFixed(6)} + 1.);
  float seam = exp(-pow((r - ${RC}) / .0105, 2.)) * front;
  float lit = smoothstep(0., .004, uArc - turn) * step(.0005, uArc);
  c += (uAcc * 3.0 + .25) * seam * lit * uGlow + vec3(.10,.08,.07) * seam * (1. - lit);
  c += uAcc * exp(-pow((r - ${RC}) / .05, 2.)) * front * lit * .28 * uGlow;

  c *= 1.05;
  c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14);
  o = vec4(pow(clamp(c, 0., 1.), vec3(.4545)), 1.);
}`;

const HALO_VS = `#version 300 es
precision highp float;
in vec2 aQ; out vec2 vQ;
${PROJECT}
void main(){ vQ = aQ * 2.9; gl_Position = project(uR * vec3(vQ, 0.)); }`;

const HALO_FS = `#version 300 es
precision highp float;
in vec2 vQ; uniform vec3 uAcc; uniform float uGlow, uArc, uTime; out vec4 o;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  float r = length(vQ);
  float turn = fract((1.5707963 - atan(vQ.y, vQ.x)) / ${TAU.toFixed(6)} + 1.);
  float off = turn < uArc ? 0. : min(turn - uArc, 1. - turn);
  float lit = mix(.5, 1., smoothstep(.09, 0., off) * step(.001, uArc));
  float g = r > 1. ? exp(-(r - 1.) * 3.1) * .34 : exp(-(1. - r) * 5.5) * .20;
  g *= smoothstep(2.9, 1.8, r) * lit * uGlow;
  vec3 c = uAcc * g + (h(gl_FragCoord.xy) - .5) / 255.;
  c = max(c, 0.);
  o = vec4(c, max(c.r, max(c.g, c.b)) * .6);
}`;

const DUST_VS = `#version 300 es
precision highp float;
in vec4 aA, aB; // r, theta, z, tint (sign) and strength (magnitude)
in vec4 aS;     // seeds
in float aG;
uniform float uMix, uPhA, uPhB, uTime, uSize, uBeat, uIn, uEmit, uDpr;
uniform vec4 uFrom;   // emitter rect in view units: centre xy, half-size
uniform vec3 uMouse;  // xy in view units, strength
uniform vec4 uQuiet;  // clip-space box (x0, y0, x1, y1) that holds copy
uniform vec3 uA0, uA1, uB0, uB1;
out vec4 vCol; flat out float vG;
${PROJECT}
vec3 local(vec4 p, float ph){
  float th = p.y + ph / pow(max(p.x, .6), 1.5);
  return vec3(cos(th) * p.x, sin(th) * p.x, p.z);
}
void main(){
  float k = clamp(uMix * 1.65 - aS.x * .65, 0., 1.);
  float e = k * k * (3. - 2. * k);
  vec4 A = aA, B = aB;
  B.x += uBeat * .075 * (1.2 - .5 * (B.x - 1.)) * step(.5, abs(B.w));
  vec3 a = uR * local(A, uPhA), b = uR * local(B, uPhB);
  float strA = abs(A.w), strB = abs(B.w);
  vec3 ca = A.w < 0. ? uA1 : uA0, cb = B.w < 0. ? uB1 : uB0;
  vec3 v; float str; vec3 col = mix(ca, cb, e);
  if (uEmit > .5 && aS.y < .42) {
    // these characters leave the terminal and fly into the chart
    float out_ = smoothstep(.0, .22, k), fly = clamp((k - .22) / .78, 0., 1.);
    float f = 1. - pow(1. - fly, 2.4);
    vec3 s = vec3(uFrom.xy + (aS.zw - .5) * 2. * uFrom.zw, .4);
    vec3 m = mix(s, b, .5) + vec3((aS.w - .5) * .9, .55 + aS.z * .4, .9);
    vec3 q = mix(mix(s, m, f), mix(m, b, f), f);
    bool gone = k < .22;
    v = gone ? a : q;
    str = gone ? strA * (1. - out_) : mix(1.25, strB, smoothstep(.55, 1., fly)) * smoothstep(0., .12, fly);
    col = gone ? ca : mix(vec3(1., .86, .74), cb, smoothstep(.35, 1., fly));
  } else {
    vec3 lift = vec3(0., 0., sin(e * 3.14159) * (.25 + .5 * aS.z));
    v = mix(a, b, e) + lift;
    str = mix(strA, strB, e);
  }
  vec2 dm = v.xy - uMouse.xy;
  float md = length(dm);
  v.xy += dm / max(md, .001) * uMouse.z * .17 * exp(-md * md * 9.);
  float born = clamp(uIn * 1.8 - aS.w * .8, 0., 1.);
  born = born * born * (3. - 2. * born);
  v = mix(v * 2.3 + vec3(0., -.6, 1.2), v, born);
  gl_Position = project(v);
  float w = gl_Position.w;
  float tw = .80 + .20 * sin(uTime * (1. + aS.z * 2.) + aS.w * 40.);
  float depth = mix(.42, 1.12, smoothstep(-1.7, 1.3, v.z));
  vec2 at = gl_Position.xy / w;
  vec2 q0 = smoothstep(uQuiet.xy - .10, uQuiet.xy, at), q1 = smoothstep(uQuiet.zw + .10, uQuiet.zw, at);
  float quiet = 1. - .93 * q0.x * q0.y * q1.x * q1.y; // stay clear of the text
  vCol = vec4(col, str * tw * depth * born * quiet);
  vG = aG;
  gl_PointSize = max(uSize * (.78 + .5 * aS.z * aS.z) / w, 4.5 * uDpr);
}`;

const DUST_FS = `#version 300 es
precision highp float;
in vec4 vCol; flat in float vG; uniform sampler2D uAtlas; out vec4 o;
void main(){
  vec2 cell = vec2(mod(vG, 4.), floor(vG / 4.));
  float m = texture(uAtlas, (cell + gl_PointCoord) / 4.).a;
  float a = m * vCol.a;
  if (a < .004) discard;
  vec3 c = vCol.rgb * a;
  o = vec4(c, a * .7);
}`;

/* ---------- shapes: values in, points out ---------- */

const turnToTheta = (t) => Math.PI / 2 - t * TAU;

// Fill an annular sector with an even lattice of points.
function sector(out, r0, r1, t0, t1, step, w, tint = 1) {
  const rows = Math.max(1, Math.round((r1 - r0) / step));
  for (let i = 0; i < rows; i++) {
    const r = r0 + (i + 0.5) * ((r1 - r0) / rows);
    const n = Math.max(1, Math.round(((t1 - t0) * TAU * r) / step));
    for (let j = 0; j < n; j++) {
      out.push(r, turnToTheta(t0 + ((j + 0.5) / n) * (t1 - t0)), 0, w * tint);
    }
  }
}

const R0 = 1.15, STEP = 0.047;

export const shapes = {
  // one sector per value (0..1)
  bars(out, values, { reach = 0.66, gap = 0.012 } = {}) {
    const n = values.length;
    values.forEach((v, i) => {
      const a = i / n + gap / 2, b = (i + 1) / n - gap / 2;
      sector(out, R0, R0 + reach * v, a, b, STEP, 0.95, i % 2 ? -1 : 1);
      sector(out, R0 + reach + 0.03, R0 + reach + 0.05, a, b, STEP * 1.5, 0.26);
    });
  },
  // thin beams, one per value (0..1)
  beams(out, values, { reach = 0.7 } = {}) {
    const n = values.length, half = 0.30 / n;
    values.forEach((v, i) => {
      const c = (i + 0.5) / n;
      sector(out, R0, R0 + reach * v, c - half, c + half, STEP * 0.9, 1, v > 0.66 ? -1 : 1);
    });
  },
  // a heartbeat trace whose spikes scale with each value (0..1)
  pulse(out, values) {
    const n = values.length, N = 1000;
    const ecg = (x) => 0.12 * Math.exp(-(((x - 0.3) / 0.045) ** 2)) - 0.16 * Math.exp(-(((x - 0.44) / 0.016) ** 2))
      + Math.exp(-(((x - 0.5) / 0.022) ** 2)) - 0.26 * Math.exp(-(((x - 0.56) / 0.02) ** 2)) + 0.2 * Math.exp(-(((x - 0.74) / 0.06) ** 2));
    for (let i = 0; i < N; i++) {
      const t = i / N, s = t * n, k = Math.floor(s), v = values[k];
      const y = ecg(s - k) * v;
      for (let l = 0; l < 2; l++) out.push(1.36 + y * 0.5 + l * 0.035, turnToTheta(t), y * 0.22, (l ? 0.6 : 1.1) * (v > 0.7 ? -1 : 1));
    }
    sector(out, 1.355, 1.365, 0, 1, STEP, 0.3);
  },
  // stepped levels (0..3) around the ring, like a hypnogram
  steps(out, levels) {
    const n = levels.length, at = (l) => 1.2 + l * 0.17;
    levels.forEach((l, i) => {
      const a = i / n, b = (i + 1) / n;
      sector(out, at(l) - 0.06, at(l) + 0.07, a + 0.002, b - 0.002, STEP * 0.86, 1.1, l === 0 || l === 2 ? -1 : 1);
      sector(out, R0 - 0.02, at(l) - 0.09, a + 0.004, b - 0.004, STEP * 1.7, 0.26, l === 0 || l === 2 ? -1 : 1);
      const next = levels[(i + 1) % n];
      const lo = at(Math.min(l, next)), hi = at(Math.max(l, next));
      for (let r = lo; r < hi; r += STEP * 0.7) out.push(r, turnToTheta(b), 0, 0.8);
    });
  },
  // concentric progress tracks, one per value (0..1)
  tracks(out, values, { r0 = R0, span = 0.68 } = {}) {
    const n = values.length, h = span / n;
    values.forEach((v, i) => {
      const r = r0 + i * h;
      sector(out, r, r + h * 0.68, 0, Math.max(v, 0.004), STEP * 0.92, n > 4 ? 1.35 : 1, i % 2 ? -1 : 1);
      sector(out, r + h * 0.3, r + h * 0.36, v + 0.01, 1, STEP * 1.6, 0.22);
    });
  },
  // two shares of one whole
  split(out, [a, b]) {
    const s = a / (a + b);
    sector(out, R0, 1.62, 0.006, s - 0.006, STEP, 0.9, 1);
    sector(out, R0, 1.86, s + 0.006, 0.994, STEP, 1.1, -1);
  },
  // n ticks; ticks inside [from, to) are tall
  dial(out, { count, from = 0, to = 0, every = 5, tick = 0.1, weight = 0.5 }) {
    for (let i = 0; i < count; i++) {
      const on = to > count ? i >= from || i < to - count : i >= from && i < to;
      const len = on ? 0.6 : i % every ? tick : tick * 2;
      const c = i / count, w = Math.min(0.32 / count, 0.0045);
      sector(out, R0, R0 + len, c - w, c + w, STEP * 0.84, on ? 1.15 : weight, on || (weight > 0.5 && i % every === 0) ? -1 : 1);
    }
  },
  // petals that open and close with the breath
  petals(out, values, { reach = 0.7 } = {}) {
    const n = values.length, N = 2600;
    for (let i = 0; i < N; i++) {
      const t = i / N, x = t * n, v = values[Math.floor(x)];
      const edge = R0 + reach * v * Math.pow(Math.abs(Math.sin((x % 1) * Math.PI)), 0.75);
      const q = i % 5;
      out.push(q < 2 ? edge : R0 + (edge - R0) * ((q - 2) / 3 + 0.1), turnToTheta(t), 0, (q < 2 ? 1.15 : 0.5) * (Math.floor(x) % 2 ? -1 : 1));
    }
  },
  // one small constellation per item
  clusters(out, n) {
    for (let i = 0; i < n; i++) {
      const t = i / n, r = 1.5 + (i % 2) * 0.2;
      for (let j = 0; j < 210; j++) {
        const a = j * 2.39996, q = 0.0125 * Math.sqrt(j) * 1.25;
        const x = Math.cos(turnToTheta(t)) * r + Math.cos(a) * q, y = Math.sin(turnToTheta(t)) * r + Math.sin(a) * q;
        out.push(Math.hypot(x, y), Math.atan2(y, x), 0, (j < 40 ? 1.2 : 0.75) * (i % 2 ? -1 : 1));
      }
    }
  },
  // glyphs settle onto the band itself, as a wireframe
  shell(out) {
    for (let i = 0; i < 72; i++) {
      for (let j = 0; j < 30; j++) {
        const a = (j / 30) * TAU, s = (x) => Math.sign(x) * Math.pow(Math.abs(x), 0.55);
        out.push(RC + 0.135 * s(Math.cos(a)), (i / 72) * TAU, 0.335 * s(Math.sin(a)), 0.95 * (i % 6 ? 1 : -1));
      }
    }
  },
  // an error: nothing to draw, so everything drifts apart
  scatter(out) {
    for (let i = 0; i < 1500; i++) out.push(1.3 + Math.random() * 1.7, Math.random() * TAU, (Math.random() - 0.5) * 2.2, 0.4 + Math.random() * 0.6);
  },
  orbit() {},
};

function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

// Particles a chart does not need stay in loose, Saturn-like orbits.
function orbits(target, start, count, wide) {
  const rnd = rng(start + 11);
  const bands = wide ? [[1.16, 1.34], [1.4, 1.72], [1.78, 1.9], [2.02, 2.5]] : [[1.98, 2.12], [2.2, 2.6]];
  for (let i = start; i < count; i++) {
    const b = bands[Math.floor(Math.pow(rnd(), wide ? 0.9 : 1) * bands.length)];
    const r = b[0] + rnd() * (b[1] - b[0]);
    target.set([r, rnd() * TAU, (rnd() - 0.5) * 0.035 * r, (wide ? 0.34 + 0.5 * rnd() * (r < 1.75 ? 1 : 0.6) : 0.16 + 0.2 * rnd()) * (rnd() < 0.3 ? -1 : 1)], i * 4);
  }
}

const hex = (h) => [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 1));

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p));
  }
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const n = gl.getActiveUniform(p, i).name;
    u[n] = gl.getUniformLocation(p, n);
  }
  return { p, u, a: (n) => gl.getAttribLocation(p, n) };
}

const POSES = { orbit: [-1.05, 0.30, 0.10], chart: [-0.74, 0.24, 0.04], shell: [-0.75, 0.62, 0.05] };

export function createRing({ still = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'ring-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  if (!gl) return null;

  const small = Math.min(innerWidth, screen.width) < 700;
  const COUNT = small ? 3600 : 5600;
  let dprCap = small ? 2 : 1.75;

  let ringP, haloP, dustP, ringVao, haloVao, dustVao, bufA, bufB, indexCount;
  const A = new Float32Array(COUNT * 4), B = new Float32Array(COUNT * 4), S = new Float32Array(COUNT * 4);
  const rnd = rng(77);
  for (let i = 0; i < S.length; i++) S[i] = rnd();
  orbits(B, 0, COUNT, true); A.set(B);

  function attr(prog, name, size, buffer, data, usage) {
    const loc = prog.a(name);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    if (data) gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW);
    if (loc < 0) return;
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  }

  function init() {
    ringP = program(gl, RING_VS, RING_FS);
    haloP = program(gl, HALO_VS, HALO_FS);
    dustP = program(gl, DUST_VS, DUST_FS);

    // band: a superellipse cross-section swept around z
    const U = small ? 200 : 288, W = 72, pos = [], nor = [], idx = [];
    const e = 2 / 3.4, a = 0.095, b = 0.30, sp = (x, k) => Math.sign(x) * Math.pow(Math.abs(x), k);
    for (let i = 0; i <= U; i++) {
      const th = (i / U) * TAU, c = Math.cos(th), s = Math.sin(th);
      for (let j = 0; j <= W; j++) {
        const t = (j / W) * TAU, ct = Math.cos(t), st = Math.sin(t);
        const r = RC + a * sp(ct, e), z = b * sp(st, e);
        let nr = sp(ct, 2 - e) / a, nz = sp(st, 2 - e) / b;
        const l = Math.hypot(nr, nz); nr /= l; nz /= l;
        pos.push(r * c, r * s, z); nor.push(nr * c, nr * s, nz);
        if (i < U && j < W) { const q = i * (W + 1) + j, k = q + W + 1; idx.push(q, k, q + 1, q + 1, k, k + 1); }
      }
    }
    indexCount = idx.length;
    ringVao = gl.createVertexArray(); gl.bindVertexArray(ringVao);
    attr(ringP, 'aPos', 3, gl.createBuffer(), new Float32Array(pos));
    attr(ringP, 'aNor', 3, gl.createBuffer(), new Float32Array(nor));
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);

    haloVao = gl.createVertexArray(); gl.bindVertexArray(haloVao);
    attr(haloP, 'aQ', 2, gl.createBuffer(), new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));

    dustVao = gl.createVertexArray(); gl.bindVertexArray(dustVao);
    bufA = gl.createBuffer(); bufB = gl.createBuffer();
    attr(dustP, 'aA', 4, bufA, A, gl.DYNAMIC_DRAW);
    attr(dustP, 'aB', 4, bufB, B, gl.DYNAMIC_DRAW);
    attr(dustP, 'aS', 4, gl.createBuffer(), S);
    const G = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) G[i] = Math.floor(rnd() * (rnd() < 0.62 ? 10 : 16));
    attr(dustP, 'aG', 1, gl.createBuffer(), G);
    gl.bindVertexArray(null);
    atlas();
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
  }

  function atlas() {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d');
    x.font = '600 50px "Martian Mono", ui-monospace, Menlo, monospace';
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff';
    [...GLYPHS].forEach((g, i) => x.fillText(g, (i % 4) * 64 + 32, Math.floor(i / 4) * 64 + 34));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  try { init(); } catch (err) { console.warn('ring: falling back to the still image', err); return null; }

  /* ---------- state ---------- */
  const T0 = { c0: hex('#f08a5f'), c1: hex('#f7c59a'), acc: hex('#f08a5f'), led: hex('#62e6a4') };
  let from = T0, to = T0;
  let mix = 1, phA = 0, phB = 0, spin = 0.16, arc = 0, arcTo = 0, beatHz = 0, beatPh = 0, breathe = false;
  let intro = still ? 1 : 0, light = still ? 1 : 0, emit = 0;
  let pose = [...POSES.orbit], poseTo = POSES.orbit, scroll = 0;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0, vx: 9, vy: 9, k: 0, kt: 0 };
  let yaw = 0, yawV = 0, drag = null;
  let quiet = [9, 9, 9, 9];
  let stage = null, anchor = null, box = { w: 1, h: 1, cx: 0, cy: 0, s: 1 }, emitter = [0, -1, 0.3, 0.2];
  let raf = 0, last = 0, time = 0, visible = false, slow = 0, frames = 0;

  const lerp3 = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const smooth = (k) => k * k * (3 - 2 * k);

  // Freeze the in-flight state into A so a new shape can start from anywhere.
  function bake() {
    for (let i = 0; i < COUNT; i++) {
      const o = i * 4, k = Math.min(1, Math.max(0, mix * 1.65 - S[o] * 0.65)), e = smooth(k);
      const ta = A[o + 1] + phA / Math.pow(Math.max(A[o], 0.6), 1.5), tb = B[o + 1] + phB / Math.pow(Math.max(B[o], 0.6), 1.5);
      const x = Math.cos(ta) * A[o] * (1 - e) + Math.cos(tb) * B[o] * e, y = Math.sin(ta) * A[o] * (1 - e) + Math.sin(tb) * B[o] * e;
      A[o] = Math.hypot(x, y); A[o + 1] = Math.atan2(y, x); A[o + 2] += (B[o + 2] - A[o + 2]) * e;
      A[o + 3] = (Math.abs(A[o + 3]) * (1 - e) + Math.abs(B[o + 3]) * e) * Math.sign(e > 0.5 ? B[o + 3] : A[o + 3]);
    }
  }

  function show({ shape = 'orbit', args = [], colors = ['#f08a5f', '#f7c59a'], led = '#62e6a4', arc: a = 0, spin: sp, bpm = 0, breath = false, emitFrom = null, pose: at = null }) {
    bake();
    const pts = [];
    shapes[shape](pts, ...args);
    let n = pts.length / 4;
    const room = shape === 'orbit' ? 0 : Math.floor(COUNT * 0.9);
    const order = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    n = Math.min(n, room);
    orbits(B, n, COUNT, shape === 'orbit');
    for (let i = 0; i < n; i++) { const p = order[i] * 4, o = i * 4; B[o] = pts[p]; B[o + 1] = pts[p + 1]; B[o + 2] = pts[p + 2]; B[o + 3] = pts[p + 3]; }
    gl.bindBuffer(gl.ARRAY_BUFFER, bufA); gl.bufferSubData(gl.ARRAY_BUFFER, 0, A);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, B);
    const k = smooth(mix);
    from = { c0: lerp3(from.c0, to.c0, k), c1: lerp3(from.c1, to.c1, k), acc: lerp3(from.acc, to.acc, k), led: lerp3(from.led, to.led, k) };
    to = { c0: hex(colors[0]), c1: hex(colors[1]), acc: hex(colors[0]), led: hex(led) };
    phA = 0; phB = 0; mix = 0; arcTo = a;
    spin = sp ?? (shape === 'orbit' ? 0.16 : 0);
    beatHz = bpm / 60; breathe = breath; beatPh = 0;
    poseTo = at || POSES[shape] || (shape === 'scatter' ? POSES.orbit : POSES.chart);
    emit = 0;
    if (emitFrom && stage) {
      const r = emitFrom.getBoundingClientRect(), s = stage.getBoundingClientRect();
      emitter = [(r.left - s.left + r.width / 2 - box.cx) / box.s, -(r.top - s.top + r.height / 2 - box.cy) / box.s, r.width / 2 / box.s * 0.9, r.height / 2 / box.s * 0.8];
      emit = 1;
    }
    if (still) { mix = 1; arc = arcTo; pose = [...poseTo]; draw(); }
  }

  function measure() {
    if (!stage) return;
    const s = stage.getBoundingClientRect(), a = anchor.getBoundingClientRect();
    if (!s.width) return;
    const dpr = Math.min(Math.max(devicePixelRatio || 1, 1.5), dprCap);
    box = { w: s.width, h: s.height, cx: a.left - s.left + a.width / 2, cy: a.top - s.top + a.height / 2, s: Math.min(a.width, a.height) / 3.62, dpr };
    const q = stage.querySelector('[data-quiet]')?.getBoundingClientRect();
    quiet = q ? [((q.left - s.left) / s.width) * 2 - 1, 1 - ((q.bottom - s.top) / s.height) * 2, ((q.right - s.left) / s.width) * 2 - 1, 1 - ((q.top - s.top) / s.height) * 2] : [9, 9, 9, 9];
    const W = Math.round(s.width * dpr), H = Math.round(s.height * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    if (!raf) draw();
  }

  function draw() {
    if (!stage || gl.isContextLost()) return;
    const [px, py, pz] = pose;
    const rx = px + mouse.y * 0.16 + scroll * 0.75, ry = py + mouse.x * 0.26 + yaw, rz = pz + scroll * 0.35;
    const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
    // Ry * Rx * Rz, column-major
    const R = [
      cy * cz + sy * sx * sz, cx * sz, -sy * cz + cy * sx * sz,
      -cy * sz + sy * sx * cz, cx * cz, sy * sz + cy * sx * cz,
      sy * cx, -sx, cy * cx,
    ];
    const C = [(box.cx / box.w) * 2 - 1, 1 - (box.cy / box.h) * 2], Sc = [(box.s / box.w) * 2, (box.s / box.h) * 2];
    const e = smooth(mix), acc = lerp3(from.acc, to.acc, e), led = lerp3(from.led, to.led, e);
    const bp = beatPh % 1;
    const beat = breathe ? 0.5 - 0.5 * Math.cos(beatPh * TAU * 0.16) : beatHz ? Math.exp(-bp * 7) + 0.45 * Math.exp(-(((bp - 0.28) / 0.07) ** 2)) : 0;
    const glow = (0.86 + 0.5 * beat) * light;

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const common = (P) => { gl.useProgram(P.p); gl.uniformMatrix3fv(P.u.uR, false, R); gl.uniform2fv(P.u.uC, C); gl.uniform2fv(P.u.uS, Sc); };

    gl.disable(gl.BLEND);
    common(ringP);
    gl.uniform1f(ringP.u.uSensor, 1.45 + Math.sin(time * 0.11) * 0.3); gl.uniform1f(ringP.u.uArc, arc);
    gl.uniform1f(ringP.u.uLight, light); gl.uniform1f(ringP.u.uTime, time); gl.uniform1f(ringP.u.uGlow, glow);
    gl.uniform3fv(ringP.u.uAcc, acc); gl.uniform3fv(ringP.u.uLed, led);
    gl.bindVertexArray(ringVao); gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_INT, 0);

    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    common(haloP);
    gl.uniform3fv(haloP.u.uAcc, acc); gl.uniform1f(haloP.u.uGlow, glow); gl.uniform1f(haloP.u.uArc, arc);
    gl.bindVertexArray(haloVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    common(dustP);
    const u = dustP.u;
    gl.uniform1f(u.uMix, mix); gl.uniform1f(u.uPhA, phA); gl.uniform1f(u.uPhB, phB); gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uSize, box.s * box.dpr * 0.058); gl.uniform1f(u.uDpr, box.dpr); gl.uniform1f(u.uBeat, beat); gl.uniform1f(u.uIn, intro); gl.uniform1f(u.uEmit, emit);
    gl.uniform4fv(u.uFrom, emitter); gl.uniform4fv(u.uQuiet, quiet); gl.uniform3f(u.uMouse, mouse.vx, mouse.vy, mouse.k);
    gl.uniform3fv(u.uA0, from.c0); gl.uniform3fv(u.uA1, from.c1); gl.uniform3fv(u.uB0, to.c0); gl.uniform3fv(u.uB1, to.c1);
    gl.bindVertexArray(dustVao); gl.drawArrays(gl.POINTS, 0, COUNT);
    gl.bindVertexArray(null);
  }

  function tick(now) {
    raf = requestAnimationFrame(tick);
    const raw = (now - last) / 1000;
    last = now;
    const dt = Math.min(raw, 0.05);
    // On a slow GPU, trade resolution for frame rate.
    if (raw < 0.2 && ++frames > 20) {
      slow = slow * 0.95 + raw * 0.05;
      if (slow > 0.026 && dprCap > 1) { dprCap = Math.max(1, dprCap - 0.35); frames = 0; slow = 0; measure(); }
    }
    time += dt;
    mix = Math.min(1, mix + dt / (emit ? 2.0 : 1.7));
    intro = Math.min(1, intro + dt / 2.4); light += (1 - light) * (1 - Math.exp(-dt * 1.7));
    phB += dt * spin; phA += dt * 0.03; beatPh += dt * (breathe ? 1 : beatHz);
    const f = 1 - Math.exp(-dt * 2.6), g = 1 - Math.exp(-dt * 5);
    arc += (arcTo - arc) * f;
    for (let i = 0; i < 3; i++) pose[i] += (poseTo[i] - pose[i]) * f;
    mouse.x += (mouse.tx - mouse.x) * g; mouse.y += (mouse.ty - mouse.y) * g; mouse.k += (mouse.kt - mouse.k) * g;
    if (!drag) { yaw += yawV * dt; yawV *= Math.exp(-dt * 1.6); yaw -= yaw * (1 - Math.exp(-dt * 0.9)); }
    draw();
  }

  function sync() {
    const run = visible && !still && !document.hidden && stage;
    if (run && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    if (!run && raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  const point = (ev) => {
    if (ev.pointerType === 'touch' || !stage) return;
    const r = stage.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    mouse.tx = (x - box.cx) / box.w; mouse.ty = (y - box.cy) / box.h;
    mouse.vx = (x - box.cx) / box.s; mouse.vy = -(y - box.cy) / box.s;
    mouse.kt = x >= 0 && y >= 0 && x <= r.width && y <= r.height ? 1 : 0;
    if (drag) { const d = (ev.clientX - drag.x) / box.s; yawV = Math.max(-7, Math.min(7, (d * 0.9 - (yaw - drag.yaw)) * 18)); yaw = drag.yaw + d * 0.9; }
  };
  if (!still) {
    addEventListener('pointermove', point, { passive: true });
    addEventListener('pointerdown', (ev) => {
      if (ev.pointerType === 'touch' || ev.button || !anchor || ev.target.closest('a,button,pre,code,p,h1,h2')) return;
      const a = anchor.getBoundingClientRect();
      if (Math.hypot(ev.clientX - a.left - a.width / 2, ev.clientY - a.top - a.height / 2) < a.width / 2) { drag = { x: ev.clientX, yaw }; ev.preventDefault(); }
    });
    addEventListener('pointerup', () => { drag = null; });
    addEventListener('pointercancel', () => { drag = null; });
  }
  document.addEventListener('visibilitychange', sync);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; });
  canvas.addEventListener('webglcontextrestored', () => { init(); measure(); sync(); });
  const ro = new ResizeObserver(measure);
  document.fonts?.ready.then(() => { if (!gl.isContextLost()) { atlas(); if (!raf) draw(); } });

  return {
    canvas, show, measure,
    mount(s, a) { if (stage === s) return; if (stage) ro.disconnect(); stage = s; anchor = a; s.prepend(canvas); ro.observe(s); ro.observe(a); measure(); sync(); },
    setVisible(v) { visible = v; sync(); },
    setScroll(v) { scroll = v; if (still) scroll = 0; },
    // used to render the still image
    settle() { intro = light = mix = 1; arc = arcTo; pose = [...poseTo]; draw(); },
    get running() { return !!raf; },
  };
}
