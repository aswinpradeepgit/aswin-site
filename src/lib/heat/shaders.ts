// GLSL for the body-heat field. GLSL ES 1.00 so it runs on WebGL1 and 2.

export const vertex = /* glsl */ `
attribute vec2 uv;
attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

const noise = /* glsl */ `
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i), b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
`;

// The simulation: one channel of heat that rises, spreads, cools, and is fed
// by the pointer's path and by flexed letters.
export const simFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uPrev;
uniform sampler2D uGlyph;
uniform vec2 uTexel;
uniform float uAspect;
uniform float uDt;
uniform float uTime;
uniform vec2 uA;
uniform vec2 uB;
uniform float uSplat;
uniform float uRadius;
uniform float uCool;
uniform float uRise;
uniform float uSpread;
uniform float uGlyphHeat;
uniform float uLowPrecision;
${noise}
float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0.0, 1.0);
  return length(pa - ba * h);
}
void main() {
  // Heat rises, hotter air faster, and wavers as it climbs.
  float here = texture2D(uPrev, vUv).r;
  float lift = uRise * (0.35 + 1.3 * here);
  float w = vnoise(vec2(vUv.x * 5.0, vUv.y * 3.0 - uTime * 0.4)) - 0.5;
  vec2 uv = vUv - vec2(w * 0.6 * lift, lift) * uDt;
  float c = texture2D(uPrev, uv).r;
  float n = texture2D(uPrev, uv + vec2(0.0, uTexel.y)).r;
  float s = texture2D(uPrev, uv - vec2(0.0, uTexel.y)).r;
  float e = texture2D(uPrev, uv + vec2(uTexel.x, 0.0)).r;
  float o = texture2D(uPrev, uv - vec2(uTexel.x, 0.0)).r;
  float h = mix(c, (n + s + e + o) * 0.25, 1.0 - exp(-uSpread * uDt));
  // The top of the frame is a cool band, so the small type up there always
  // sits on dark ground however much heat rises into it.
  float coolBand = 1.0 + 6.0 * smoothstep(0.84, 0.97, vUv.y);
  h *= exp(-uCool * coolBand * uDt);

  // The hand: heat laid along the pointer's path this frame.
  vec2 k = vec2(uAspect, 1.0);
  float d = segDist(vUv * k, uA * k, uB * k);
  h += uSplat * exp(-(d * d) / (uRadius * uRadius));

  // Flexed letters warm the field behind them.
  h += texture2D(uGlyph, vUv).r * uGlyphHeat * uDt;

  // 8-bit fallback: dither so small values keep cooling instead of sticking.
  h += uLowPrecision * (hash(gl_FragCoord.xy + uTime) - 0.5) / 255.0;
  gl_FragColor = vec4(clamp(h, 0.0, 1.0), 0.0, 0.0, 1.0);
}
`;

// The picture: ambient body heat plus the simulation, read through the
// thermal ramp from tokens.css (passed in as OKLab stops).
export const displayFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uHeat;
uniform float uTime;
uniform float uWarmth;
uniform float uBeat;
uniform float uAspect;
uniform float uIntro;
uniform vec3 uRamp0;
uniform vec3 uRamp1;
uniform vec3 uRamp2;
uniform vec3 uRamp3;
uniform vec3 uRamp4;
uniform vec3 uRamp5;
${noise}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}
vec3 ramp(float t) {
  t = clamp(t, 0.0, 1.0) * 5.0;
  if (t < 1.0) return mix(uRamp0, uRamp1, t);
  if (t < 2.0) return mix(uRamp1, uRamp2, t - 1.0);
  if (t < 3.0) return mix(uRamp2, uRamp3, t - 2.0);
  if (t < 4.0) return mix(uRamp3, uRamp4, t - 3.0);
  return mix(uRamp4, uRamp5, t - 4.0);
}
vec3 oklabToLinear(vec3 c) {
  float l_ = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
  float m_ = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
  float s_ = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
  float l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
  return vec3(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  );
}
vec3 toSrgb(vec3 x) {
  x = clamp(x, 0.0, 1.0);
  vec3 lo = 12.92 * x;
  vec3 hi = 1.055 * pow(x, vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), x));
}
void main() {
  vec2 p = vec2(vUv.x * uAspect, vUv.y);
  // The body: a warm mass low in the frame, convecting slowly upward.
  float body = smoothstep(1.08, 0.0, vUv.y);
  body = pow(body, 1.6);
  float n = fbm(p * 1.3 + vec2(0.0, -uTime * 0.03));
  float n2 = fbm(p * 2.7 + vec2(uTime * 0.015, -uTime * 0.055));
  float ambient = body * (0.2 + 0.85 * n * n) + 0.18 * n2 * body;
  ambient *= mix(0.62, 1.4, uWarmth);
  ambient += uBeat * 0.06 * body;
  ambient *= uIntro;

  float t = ambient + texture2D(uHeat, vUv).r;
  t = 1.0 - exp(-t * 2.4);

  // Isotherms: the field settles into soft bands, the way a thermal camera reads.
  float steps = 10.0;
  float fr = fract(t * steps);
  float stepped = (floor(t * steps) + smoothstep(0.38, 0.62, fr)) / steps;
  t = mix(t, stepped, 0.62);

  vec3 col = toSrgb(oklabToLinear(ramp(t)));
  // Dither against banding in the dark.
  col += (hash(gl_FragCoord.xy + fract(uTime) * 91.0) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;
