// Read design tokens from tokens.css at runtime, so the WebGL field and the
// canvas pulse use exactly the colours and loads the stylesheet declares.

const root = () => getComputedStyle(document.documentElement);

export function tokenString(name: string) {
  return root().getPropertyValue(name).trim();
}

export function tokenNumber(name: string, fallback: number) {
  const n = parseFloat(tokenString(name));
  return Number.isFinite(n) ? n : fallback;
}

export type Oklch = { l: number; c: number; h: number };

/** Parses `oklch(49% 0.145 45)` or `oklch(0.49 0.145 45)`. */
export function parseOklch(value: string): Oklch | null {
  const m = value.match(/oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)/i);
  if (!m) return null;
  const l = parseFloat(m[1]) / (m[2] === '%' ? 100 : 1);
  return { l, c: parseFloat(m[3]), h: parseFloat(m[4]) };
}

export function tokenOklch(name: string, fallback: Oklch): Oklch {
  return parseOklch(tokenString(name)) ?? fallback;
}

/** OKLCH to OKLab (L, a, b). */
export function toOklab({ l, c, h }: Oklch): [number, number, number] {
  const r = (h * Math.PI) / 180;
  return [l, c * Math.cos(r), c * Math.sin(r)];
}

/** OKLCH to an sRGB `rgb()` string (for canvas 2D), with optional alpha. */
export function toRgbString(col: Oklch, alpha = 1) {
  const [L, a, b] = toOklab(col);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  const enc = lin.map((v) => {
    const x = Math.min(Math.max(v, 0), 1);
    const e = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
    return Math.round(e * 255);
  });
  return `rgb(${enc[0]} ${enc[1]} ${enc[2]} / ${alpha})`;
}

/** A colour token as sRGB channels from 0 to 1 (for shaders). */
export function tokenRgb01(name: string, fallback: Oklch): [number, number, number] {
  const m = toRgbString(tokenOklch(name, fallback)).match(/rgb\((\d+) (\d+) (\d+)/);
  if (!m) return [0, 0, 0];
  return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
}

/** A colour token as a canvas 2D colour string. */
export function tokenCss(name: string, fallback: Oklch, alpha = 1) {
  return toRgbString(tokenOklch(name, fallback), alpha);
}
