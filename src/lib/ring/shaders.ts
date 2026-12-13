// The card shader. Each card's quad is wider than the poster by a margin on
// both sides, so motion blur can smear past the card's edge instead of
// stopping at it. Blur runs along the card's width (the direction the ring
// moves it on screen); red and blue split slightly toward the screen's edges
// and with speed. Output is premultiplied alpha.

// The bend: on the floor the world curves away from the camera like the
// surface of a planet, so the grid reads as endless. Cards share it, so they
// stay on the floor as it falls away.
const bend = /* glsl */ `
  uniform float uBend;
  vec4 bendWorld(vec4 w) {
    vec2 d = w.xz - cameraPosition.xz;
    w.y -= uBend * dot(d, d);
    return w;
  }
`;

export const cardVertex = /* glsl */ `
  ${bend}
  uniform vec3 uFocus;      // on the floor: where the camera is looking
  varying vec2 vUv;
  varying float vDepth;
  varying float vFocus;
  void main() {
    vUv = uv;
    vec4 w0 = modelMatrix * vec4(position, 1.0);
    vFocus = distance(w0.xz, uFocus.xz);
    vec4 w = bendWorld(w0);
    vec4 mv = viewMatrix * w;
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

// The plate drop: one ring travelling out from where the plate hit, a crest
// with a shallow trough behind it. uWave is the centre (x, z), the ring's
// radius and its height; uWaveWidth how wide the crest is.
const wave = /* glsl */ `
  uniform vec4 uWave;
  uniform float uWaveWidth;
  float waveAt(vec2 p) {
    float x = (distance(p, uWave.xy) - uWave.z) / uWaveWidth;
    return uWave.w * (exp(-x * x) - 0.35 * exp(-(x + 1.6) * (x + 1.6)));
  }
`;

// The floor: hairlines on the cell grid, fading to the paper with distance.
export const floorVertex = /* glsl */ `
  ${bend}
  ${wave}
  varying vec3 vWorld;
  varying float vDist;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vDist = distance(w.xz, cameraPosition.xz);
    w.y += waveAt(w.xz);
    w = bendWorld(w);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

export const floorFragment = /* glsl */ `
  precision highp float;
  ${wave}
  uniform vec3 uLine;
  uniform vec3 uLineLit;    // the lines on the crest of the ring
  uniform vec3 uBar;        // the bar: its line's z, and the x it spans from and to
  uniform vec3 uLineBar;
  uniform vec2 uCell;
  uniform vec2 uFade;
  uniform float uOpacity;
  varying vec3 vWorld;
  varying float vDist;
  void main() {
    vec2 g = vWorld.xz / uCell;
    vec2 w = fwidth(g);
    // Distance to the nearest line, in pixels: a 1px hairline at any depth.
    vec2 l = abs(fract(g - 0.5) - 0.5) / max(w, vec2(1e-5));
    float line = 1.0 - min(min(l.x, l.y), 1.0);
    // Far cells shrink under a pixel; fade them before they shimmer.
    float fine = 1.0 - smoothstep(0.25, 0.6, max(w.x, w.y));
    float fade = 1.0 - smoothstep(uFade.x, uFade.y, vDist);
    float a = line * fine * fade * uOpacity;
    // The crest lights the lines it passes, per pixel, so the ring stays
    // sharp where the floor's mesh is coarse.
    float crest = uWave.w > 0.0 ? clamp(waveAt(vWorld.xz) / 0.3, 0.0, 1.0) : 0.0;
    vec3 col = mix(uLine, uLineLit, crest);
    // The bar: one line of the grid, a little brighter and heavier, a bar's
    // width either side of the path. The path hooks over it.
    float bz = abs(vWorld.z - uBar.x) / max(fwidth(vWorld.z), 1e-5);
    float span = smoothstep(uBar.y - 0.6, uBar.y, vWorld.x) * (1.0 - smoothstep(uBar.z, uBar.z + 0.6, vWorld.x));
    float bar = (1.0 - smoothstep(1.0, 2.0, bz)) * span * fade * uOpacity;
    col = mix(col, uLineBar, bar);
    a = max(a, bar);
    gl_FragColor = vec4(col * a, a);
  }
`;

export const cardFragment = (taps: number) => /* glsl */ `
  precision highp float;
  uniform sampler2D uMap;
  uniform sampler2D uMedia;
  uniform float uHasMedia;
  uniform vec4 uMediaFit;   // scale.xy, offset.xy: cover fit of the clip
  uniform float uMargin;    // the quad's extra width each side, as a share of the card
  uniform float uBlur;      // blur length, in card widths
  uniform float uChroma;    // red and blue offset, in card widths
  uniform float uAlpha;
  uniform float uLift;      // hover: 0 to 1
  uniform vec3 uDepth;      // near, far, and the light left at far
  uniform vec3 uFocusFall;  // on the floor: lit radius, dark radius, how much
  uniform vec2 uResolution;
  uniform vec3 uPaper;
  uniform vec3 uAccent;
  uniform float uRing;      // the keyboard's focus ring, 0 to 1
  varying vec2 vUv;
  varying float vDepth;
  varying float vFocus;

  vec3 cardAt(vec2 uv, out float inside) {
    inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
    vec4 p = texture2D(uMap, uv);
    vec3 c = p.rgb;
    if (uHasMedia > 0.5) {
      vec3 m = texture2D(uMedia, uv * uMediaFit.xy + uMediaFit.zw).rgb;
      c = mix(m, p.rgb, p.a);
    }
    return c;
  }

  void main() {
    vec2 uv = vec2((vUv.x - 0.5) * (1.0 + 2.0 * uMargin) + 0.5, vUv.y);
    // The back of a card reads mirrored, as a print seen through the paper.
    if (!gl_FrontFacing) uv.x = 1.0 - uv.x;

    vec2 ndc = gl_FragCoord.xy / uResolution * 2.0 - 1.0;
    float edge = clamp(length(ndc * vec2(1.0, 0.6)), 0.0, 1.2);
    float ch = uChroma * (0.35 + edge);

    vec3 col = vec3(0.0);
    float a = 0.0;
    float inside;
    if (uBlur < 0.0015) {
      vec3 g = cardAt(uv, inside);
      a = inside;
      float ir, ib;
      vec3 r = cardAt(uv + vec2(ch, 0.0), ir);
      vec3 b = cardAt(uv - vec2(ch, 0.0), ib);
      col = vec3(r.r * ir, g.g * inside, b.b * ib);
    } else {
      // A per-pixel jitter on the taps turns ghost copies into a smooth smear.
      float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      for (int i = 0; i < ${taps}; i++) {
        float t = (float(i) + j) / float(${taps - 1}) - 0.5;
        vec2 o = vec2(t * uBlur, 0.0);
        float ir, ig, ib;
        float r = cardAt(uv + o + vec2(ch, 0.0), ir).r;
        float g = cardAt(uv + o, ig).g;
        float b = cardAt(uv + o - vec2(ch, 0.0), ib).b;
        col += vec3(r * ir, g * ig, b * ib);
        a += ig;
      }
      col /= float(${taps});
      a /= float(${taps});
    }

    // Distance and the back face take light away; a hovered card gets it back.
    float far = smoothstep(uDepth.x, uDepth.y, vDepth);
    float light = mix(1.0, uDepth.z, far);
    // On the floor only the chapter in view is lit; the others wait in the dark.
    light *= 1.0 - uFocusFall.z * smoothstep(uFocusFall.x, uFocusFall.y, vFocus);
    if (!gl_FrontFacing) light *= 0.5;
    light = mix(light, 1.0, uLift * 0.6);
    // Fade toward the paper, not toward black, so depth reads as air.
    col = mix(uPaper * a, col, light);

    // The keyboard's focus ring: an accent frame just inside the card's edge.
    vec2 cu = vec2((vUv.x - 0.5) * (1.0 + 2.0 * uMargin) + 0.5, vUv.y);
    float e = min(min(cu.x, 1.0 - cu.x), min(cu.y, 1.0 - cu.y) * 1.3333);
    float ring = uRing * step(0.0, e) * (1.0 - step(0.024, e));
    col = mix(col, uAccent, ring);
    a = max(a, ring);

    a *= uAlpha;
    gl_FragColor = vec4(col * uAlpha, a);
  }
`;

// The name, drawn in the scene: a screen-space quad over the name's real text,
// carrying its letters in ink on a halo of paper. It is sorted at the ring's
// centre, so the ring's back half draws before it and the front half after:
// back cards pass behind the name, front cards cross over it.
export const nameVertex = /* glsl */ `
  uniform vec4 uRect; // x0, y0, x1, y1 in clip space
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(mix(uRect.xy, uRect.zw, uv), 0.0, 1.0);
  }
`;

export const NAME_CELLS = 16;

export const nameFragment = /* glsl */ `
  precision highp float;
  uniform sampler2D uMask;  // premultiplied: ink letters on a paper halo
  uniform float uReveal;    // the name's own entrance, left to right
  // The kinetic name: each letter is a cell of the mask (x0, y0, x1, y1, with
  // its edges along the italic's slant), leaned about its baseline and
  // stretched about its middle. At rest it is one plain sample.
  uniform vec4 uCells[16];
  uniform float uBase[16];
  uniform float uLean[16];
  uniform float uStretch[16];
  uniform float uCount;
  uniform float uActive;
  uniform float uAspect;    // the mask's height over its width
  uniform float uSlant;     // the italic's slant, x per y
  varying vec2 vUv;
  void main() {
    vec4 col;
    if (uActive < 0.5) {
      col = texture2D(uMask, vUv);
    } else {
      col = vec4(0.0);
      for (int i = 0; i < 16; i++) {
        if (float(i) >= uCount) break;
        vec4 c = uCells[i];
        if (vUv.y < c.y || vUv.y > c.w) continue;
        float h = (vUv.y - uBase[i]) * uAspect;
        float w = vUv.x - uSlant * h - uLean[i] * h;
        float mid = 0.5 * (c.x + c.z);
        w = mid + (w - mid) / (1.0 + uStretch[i]);
        if (w < c.x || w > c.z) continue;
        vec4 s = texture2D(uMask, vec2(w + uSlant * h, vUv.y));
        col = s + col * (1.0 - s.a);
      }
    }
    gl_FragColor = col * step(vUv.x, uReveal);
  }
`;

// The strobe card: a chronophotograph. Up to 12 copies of a pose (frames of
// one atlas, or one layer for all of them) over the card's poster, spread
// from one stacked pose across the card as uSpread goes 0 to 1. The earlier
// copies are fainter; the last is the accent. Output is premultiplied alpha.
export const STROBE_MAX = 12;

export const strobeFragment = /* glsl */ `
  precision highp float;
  uniform sampler2D uBase;   // the poster: the card, its rules and labels
  uniform sampler2D uSprite; // the poses, in a grid; alpha is the shape
  uniform vec2 uGrid;        // the atlas's columns and rows
  uniform float uCopies;
  uniform float uSingle;     // 1: every copy is the atlas's first cell
  uniform vec4 uBox;         // a pose's centre (x, y) and size (w, h), in card uv
  uniform vec2 uRange;       // the first and last copy's centre x, spread
  uniform float uSpread;
  uniform vec3 uInk;
  uniform vec3 uAccent;
  uniform vec3 uPaper;
  uniform vec3 uDepth;
  uniform vec3 uFocusFall;
  uniform float uAlpha;
  varying vec2 vUv;
  varying float vDepth;
  varying float vFocus;
  void main() {
    vec3 col = texture2D(uBase, vUv).rgb;
    float last = max(uCopies - 1.0, 1.0);
    for (int i = 0; i < ${STROBE_MAX}; i++) {
      float fi = float(i);
      if (fi >= uCopies) break;
      float k = fi / last;
      float cx = mix(uBox.x, mix(uRange.x, uRange.y, k), uSpread);
      vec2 s = (vUv - vec2(cx, uBox.y)) / uBox.zw + 0.5;
      if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0) continue;
      float cell = uSingle > 0.5 ? 0.0 : fi;
      float cc = mod(cell, uGrid.x);
      float cr = floor(cell / uGrid.x);
      vec2 a = vec2((cc + s.x) / uGrid.x, 1.0 - (cr + 1.0 - s.y) / uGrid.y);
      float m = texture2D(uSprite, a).a;
      bool isLast = fi >= uCopies - 1.0;
      float op = isLast ? 1.0 : mix(0.16, 0.62, k);
      col = mix(col, isLast ? uAccent : uInk, m * op);
    }
    float far = smoothstep(uDepth.x, uDepth.y, vDepth);
    float light = mix(1.0, uDepth.z, far);
    light *= 1.0 - uFocusFall.z * smoothstep(uFocusFall.x, uFocusFall.y, vFocus);
    col = mix(uPaper, col, light);
    gl_FragColor = vec4(col * uAlpha, uAlpha);
  }
`;

// The bar path's ribbon: a strip a few pixels wide at any depth, each side
// pushed out across the line's direction on screen. It follows the floor's
// bend, and shows only as far as the story has drawn it (uDraw, in k).
export const spineVertex = /* glsl */ `
  ${bend}
  attribute vec3 aPrev;
  attribute vec3 aNext;
  attribute float aSide;
  attribute float aK;
  uniform vec2 uResolution;
  uniform float uWidth;     // pixels
  varying float vK;
  varying float vSide;
  varying float vDepth;
  vec4 clipOf(vec3 p) {
    return projectionMatrix * viewMatrix * bendWorld(modelMatrix * vec4(p, 1.0));
  }
  void main() {
    vec4 c = clipOf(position);
    vec4 a = clipOf(aPrev);
    vec4 b = clipOf(aNext);
    vec2 aspect = vec2(uResolution.x / uResolution.y, 1.0);
    vec2 sa = a.xy / max(a.w, 1e-3) * aspect;
    vec2 sb = b.xy / max(b.w, 1e-3) * aspect;
    vec2 dir = sb - sa;
    dir = length(dir) > 1e-6 ? normalize(dir) : vec2(1.0, 0.0);
    vec2 n = vec2(-dir.y, dir.x) / aspect;
    c.xy += n * aSide * uWidth / uResolution.y * c.w;
    vK = aK;
    vSide = aSide;
    vDepth = c.w;
    gl_Position = c;
  }
`;

export const spineFragment = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uDraw;      // drawn up to here, in k
  uniform float uOpacity;   // the drawn path; its tip is full
  uniform float uAlpha;     // the whole ribbon: it arrives with the floor
  uniform vec2 uFade;       // depth where it starts and ends fading
  uniform float uWidth;
  varying float vK;
  varying float vSide;
  varying float vDepth;
  void main() {
    if (vK > uDraw) discard;
    // A crisp edge: one pixel of feather on each side.
    float edge = clamp((1.0 - abs(vSide)) * uWidth * 0.5 + 0.5, 0.0, 1.0);
    // The newest stretch, where the drawing has reached, is the brightest.
    float tip = smoothstep(uDraw - 0.35, uDraw, vK);
    float far = 1.0 - smoothstep(uFade.x, uFade.y, vDepth);
    float a = edge * far * mix(uOpacity, 1.0, tip) * uAlpha;
    gl_FragColor = vec4(uColor * a, a);
  }
`;
