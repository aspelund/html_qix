// All GLSL for the game. Three.js ShaderMaterial (GLSL ES 1.00 style).

const NOISE = /* glsl */ `
float h21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = h21(i);
  float b = h21(i + vec2(1.0, 0.0));
  float c = h21(i + vec2(0.0, 1.0));
  float d = h21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}
`

export const fieldVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

// The base playfield plane: unclaimed void, frontier lines, the player's trail, fuse glow.
export const fieldFrag = /* glsl */ `
uniform sampler2D uMask;   // r claimed, g slow-claimed, b trail, a border (all linear-filtered masks)
uniform float uTime;
uniform vec2 uFuse;        // fuse position in uv space
uniform float uFuseOn;
uniform float uPhaseFx;    // phase buff active → violet stix
uniform vec4 uSand[3];     // quicksand ellipses: xy center (uv), zw radii (uv)
uniform float uSandCount;
uniform vec3 uCyan;
uniform vec3 uMagenta;
uniform vec3 uAmber;
uniform vec3 uLine;
uniform vec3 uBg1;
uniform vec3 uBg2;
varying vec2 vUv;
${NOISE}
void main() {
  vec4 m = texture2D(uMask, vUv);
  vec2 cellp = vUv * vec2(176.0, 110.0);

  // unclaimed deep-space floor
  float n = fbm(vUv * vec2(6.0, 3.75) + uTime * 0.015);
  vec3 col = mix(uBg1, uBg2, clamp(n * 1.4 - 0.15, 0.0, 1.0));

  // faint survey grid, one line every 8 cells
  vec2 g8 = abs(fract(cellp / 8.0) - 0.5);
  float gridline = smoothstep(0.44, 0.5, max(g8.x, g8.y));
  col += uCyan * gridline * 0.022;

  // radial breathing
  col *= 0.80 + 0.20 * (1.0 - length(vUv - 0.5)) + 0.02 * sin(uTime * 0.7);

  // interference panels (quicksand): rectangular hazard zones, only on unclaimed ground
  for (int i = 0; i < 3; i++) {
    if (float(i) >= uSandCount) break;
    vec2 sd = abs(vUv - uSand[i].xy) / uSand[i].zw;
    float box = max(sd.x, sd.y);
    float inside = 1.0 - smoothstep(0.97, 1.0, box);
    if (inside > 0.002) {
      float openMask = 1.0 - smoothstep(0.0, 0.5, m.r);
      float k = inside * openMask;
      // drifting diagonal hazard hatching
      float stripe = sin(dot(cellp, vec2(0.62, 0.62)) - uTime * 1.8);
      float hatch = smoothstep(0.15, 0.55, stripe);
      // scan flicker + occasional glitch row
      float scan = 0.5 + 0.5 * sin(cellp.y * 2.4 + uTime * 3.5);
      float glitch = step(0.985, h21(vec2(floor(cellp.y * 0.5), floor(uTime * 7.0))));
      vec3 panel = vec3(0.045, 0.040, 0.018);
      panel += vec3(0.42, 0.28, 0.04) * hatch * (0.28 + 0.10 * scan);
      panel += vec3(0.5, 0.36, 0.08) * glitch * 0.35;
      col = mix(col, panel, k * 0.85);
      // amber frame, brighter at the corners (bracket look)
      float frame = smoothstep(0.90, 0.955, box) * (1.0 - smoothstep(0.975, 1.0, box));
      float corner = 0.35 + 0.65 * smoothstep(0.55, 0.85, min(sd.x, sd.y));
      col += vec3(0.95, 0.62, 0.12) * frame * corner * openMask * 0.55;
    }
  }

  // darken under and around claimed slabs (cheap AO)
  col *= 1.0 - smoothstep(0.05, 0.6, m.r) * 0.78;

  // frontier lines — the walkable network
  float line = smoothstep(0.32, 0.58, m.a);
  col = mix(col, uLine * 0.78, line);
  col += uLine * m.a * 0.08;

  // the stix: white-hot, pulsing (violet flicker while phased)
  float tl = smoothstep(0.30, 0.58, m.b);
  float tpulse = 1.0 + 0.4 * sin(uTime * 8.0) + 0.25 * uPhaseFx * sin(uTime * 31.0);
  vec3 tcol = mix(uCyan, vec3(1.0), 0.6);
  tcol = mix(tcol, vec3(0.72, 0.45, 1.0), uPhaseFx * 0.8);
  col = mix(col, tcol * tpulse, tl);
  col += mix(uCyan, vec3(0.6, 0.3, 1.0), uPhaseFx * 0.8) * m.b * 0.38;

  // fuse heat bloom
  vec2 fd = (vUv - uFuse) * vec2(16.0, 10.0);
  col += uAmber * uFuseOn * (1.7 + 0.7 * sin(uTime * 23.0)) * exp(-dot(fd, fd) * 14.0);

  gl_FragColor = vec4(col, 1.0);
}
`

export const claimVert = /* glsl */ `
varying vec3 vW;
varying vec3 vN;
void main() {
  vW = (modelMatrix * vec4(position, 1.0)).xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}
`

// Raised crystal slabs of claimed territory. Sweep reveal driven by uSweep + uClaimTime.
export const claimFrag = /* glsl */ `
uniform sampler2D uMask;
uniform sampler2D uSweep;  // r: BFS fill order of the LATEST claim (0 for older claims)
uniform float uTime;
uniform float uClaimTime;
uniform vec3 uCyan;
uniform vec3 uMagenta;
varying vec3 vW;
varying vec3 vN;
void main() {
  vec2 uv = vec2((vW.x + 8.0) / 16.0, 1.0 - (vW.z + 5.0) / 10.0);
  float o = texture2D(uSweep, uv).r;
  float p = clamp((uTime - uClaimTime) / 0.9, 0.0, 1.001);
  if (o > 0.004 && o > p) discard;

  vec4 m = texture2D(uMask, uv);
  vec3 base = mix(uCyan, uMagenta, smoothstep(0.35, 0.65, m.g));
  vec3 col;

  if (vN.y > 0.5) {
    // top face: dark glass with a moving sheen and micro-grid
    float sheen = 0.5 + 0.5 * sin(dot(vW.xz, vec2(1.8, 1.2)) - uTime * 1.3);
    col = base * 0.30 + base * sheen * sheen * 0.10;
    vec2 mg = abs(fract(vW.xz * 2.4) - 0.5);
    col += base * smoothstep(0.43, 0.5, max(mg.x, mg.y)) * 0.06;
    // neon rim where the slab meets open field
    float edge = 1.0 - smoothstep(0.5, 0.95, m.r);
    col += base * edge * 0.7;
    // white-hot sweep front on freshly claimed land
    float front = exp(-abs(o - p) * 26.0) * step(0.004, o) * (1.0 - step(1.0, p));
    col += (base * 0.5 + vec3(0.9)) * front * 1.3;
  } else {
    // side walls: light gathers toward the top edge
    float hf = clamp(vW.y / 0.22, 0.0, 1.0);
    col = base * (0.10 + 0.50 * hf * hf);
    col += base * pow(hf, 4.0) * 0.95;
    col *= 0.85 + 0.15 * sin(vW.y * 70.0);
  }

  gl_FragColor = vec4(col, 1.0);
}
`

export const nebulaFrag = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
${NOISE}
void main() {
  vec3 col = vec3(0.012, 0.014, 0.030);
  float n1 = fbm(vUv * 2.2 + uTime * 0.008);
  float n2 = fbm(vUv * 3.1 - uTime * 0.006 + 7.3);
  col += vec3(0.050, 0.000, 0.090) * pow(n1, 2.2) * 0.8;
  col += vec3(0.000, 0.060, 0.080) * pow(n2, 2.4) * 0.7;
  float vig = 1.0 - smoothstep(0.2, 0.75, length(vUv - 0.5));
  gl_FragColor = vec4(col * vig, 1.0);
}
`

export const starsVert = /* glsl */ `
attribute float aSize;
attribute float aPhase;
attribute float aTint;
uniform float uTime;
varying float vTint;
varying float vTwinkle;
void main() {
  vTint = aTint;
  vTwinkle = 0.55 + 0.45 * sin(uTime * (0.6 + aPhase * 2.0) + aPhase * 40.0);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * vTwinkle * (140.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
}
`

export const starsFrag = /* glsl */ `
uniform vec3 uCyan;
uniform vec3 uMagenta;
varying float vTint;
varying float vTwinkle;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  vec3 col = mix(uCyan, uMagenta, vTint);
  gl_FragColor = vec4(col * a * vTwinkle * 0.6, 1.0);
}
`

// Final full-screen pass: chromatic aberration, scanlines, grain, vignette.
export const finalFrag = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uTime;
uniform vec2 uRes;
uniform float uFocus; // bullet-time grade, 0..1
varying vec2 vUv;
float h21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
void main() {
  vec2 uv = vUv;
  vec2 c = uv - 0.5;
  float r2 = dot(c, c);

  float ab = (0.012 + 0.02 * uFocus) * r2;
  vec3 col;
  col.r = texture2D(tDiffuse, uv + c * ab).r;
  col.g = texture2D(tDiffuse, uv).g;
  col.b = texture2D(tDiffuse, uv - c * ab).b;

  col *= 0.965 + 0.035 * sin(uv.y * uRes.y * 3.14159);
  col += (h21(uv * uRes + mod(uTime, 10.0) * 100.0) - 0.5) * 0.030;
  col *= 1.0 - smoothstep(0.18, 0.62, r2) * (0.45 + 0.18 * uFocus);

  // focus: cooler, slightly dimmed world
  col = mix(col, col * vec3(0.80, 0.95, 1.12), uFocus * 0.7);
  col *= 1.0 - 0.10 * uFocus;

  gl_FragColor = vec4(col, 1.0);
}
`

export const finalVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`
