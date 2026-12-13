// The card shader. Each card's quad is wider than the poster by a margin on
// both sides, so motion blur can smear past the card's edge instead of
// stopping at it. Blur runs along the card's width (the direction the ring
// moves it on screen); red and blue split slightly toward the screen's edges
// and with speed. Output is premultiplied alpha.

export const cardVertex = /* glsl */ `
  varying vec2 vUv;
  varying float vDepth;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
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
  uniform vec2 uDepth;      // near and far, for the falloff
  uniform vec2 uResolution;
  uniform vec3 uPaper;
  varying vec2 vUv;
  varying float vDepth;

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
    float light = mix(1.0, 0.38, far);
    if (!gl_FrontFacing) light *= 0.5;
    light = mix(light, 1.0, uLift * 0.6);
    // Fade toward the paper, not toward black, so depth reads as air.
    col = mix(uPaper * a, col, light);

    a *= uAlpha;
    gl_FragColor = vec4(col * uAlpha, a);
  }
`;

// The name knockout: a screen-space quad over the name's real text. Drawn
// after every card, it clears the canvas under the letters and a halo around
// them, so the HTML name above the ring always sits on plain paper.
export const cutVertex = /* glsl */ `
  uniform vec4 uRect; // x0, y0, x1, y1 in clip space
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(mix(uRect.xy, uRect.zw, uv), 0.0, 1.0);
  }
`;

export const cutFragment = /* glsl */ `
  precision highp float;
  uniform sampler2D uMask;
  uniform float uReveal; // the name's own entrance, left to right
  varying vec2 vUv;
  void main() {
    float m = texture2D(uMask, vUv).a * step(vUv.x, uReveal);
    gl_FragColor = vec4(0.0, 0.0, 0.0, m);
  }
`;
