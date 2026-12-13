// Paints one moment as a poster on a 2D canvas, the card's texture. The words
// come from the page's own list; the colours and faces from the tokens. A card
// with a photo gets the photo full bleed under a solid band of type; a card
// with a clip gets a transparent window the shader fills with the video.
import { tokenCss, tokenString } from '../tokens';

export type CardData = {
  id: string;
  big: string;
  label: string;
  detail: string;
  chapter: string;
  accent: boolean;
  phone: boolean;
  media?: string;
  kind?: 'image' | 'video';
};

export type Palette = {
  paper: string;
  paper2: string;
  ink: string;
  ink2: string;
  rule: string;
  accent: string;
  accentInk: string;
  accentText: string;
  display: string;
  body: string;
  mono: string;
};

const FB = { l: 0.5, c: 0, h: 0 };

export function readPalette(): Palette {
  // A canvas font string takes the family list as written in CSS.
  return {
    paper: tokenCss('--color-paper', FB),
    paper2: tokenCss('--color-paper-2', FB),
    ink: tokenCss('--color-ink', FB),
    ink2: tokenCss('--color-ink-2', FB),
    rule: tokenCss('--color-rule', FB),
    accent: tokenCss('--color-accent', FB),
    accentInk: tokenCss('--color-accent-ink', FB),
    accentText: tokenCss('--color-accent-text', FB),
    display: tokenString('--font-display'),
    body: tokenString('--font-body'),
    mono: tokenString('--font-mono'),
  };
}

/** Canvas 2D can set a font's width only through fontStretch, where supported. */
function setFont(ctx: CanvasRenderingContext2D, font: string, stretch: CanvasFontStretch = 'normal') {
  ctx.font = font;
  if ('fontStretch' in ctx) ctx.fontStretch = stretch;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, maxLines: number) {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > width && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '') + '…';
  }
  return lines;
}

export type PosterOpts = {
  index: number;
  total: number;
  /** The card's place on the ring, in degrees. */
  angle: number;
  image?: HTMLImageElement | null;
  /** Leave the top open for a video the shader draws underneath. */
  videoWindow?: boolean;
};

/** Paints the poster. The canvas is 3:4; every size is a share of its width. */
export function paintPoster(canvas: HTMLCanvasElement, card: CardData, pal: Palette, o: PosterOpts) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  const u = W / 100;
  const pad = 6.5 * u;
  const inner = W - pad * 2;
  const onAccent = card.accent && !o.image && !o.videoWindow;
  const bg = onAccent ? pal.accent : pal.paper2;
  const ink = onAccent ? pal.accentInk : pal.ink;
  const soft = onAccent ? pal.accentInk : pal.ink2;
  // The accent marks a card's details: its frame number and its label.
  const mark = onAccent ? pal.accentInk : pal.accentText;
  const hasPicture = !!o.image || !!o.videoWindow;

  ctx.clearRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';

  // Where the type sits: the lower part of the card, on its own band when a
  // picture fills the rest.
  const bandTop = H * 0.54;
  if (hasPicture) {
    if (o.image) {
      const iw = o.image.naturalWidth;
      const ih = o.image.naturalHeight;
      const s = Math.max(W / iw, H / ih);
      ctx.drawImage(o.image, (W - iw * s) / 2, (H - ih * s) / 2, iw * s, ih * s);
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, bandTop, W, H - bandTop);
  } else {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
  }

  // The top row: chapter on the left, frame number on the right, a hairline under.
  const topBase = pad + 3.2 * u;
  if (!hasPicture) {
    ctx.fillStyle = soft;
    setFont(ctx, `500 ${3.6 * u}px ${pal.body}`);
    ctx.textAlign = 'left';
    ctx.fillText(card.chapter, pad, topBase);
    ctx.fillStyle = mark;
    setFont(ctx, `400 ${3.2 * u}px ${pal.mono}`);
    ctx.textAlign = 'right';
    ctx.fillText(`${String(o.index + 1).padStart(2, '0')}/${String(o.total).padStart(2, '0')}`, W - pad, topBase);
    ctx.fillStyle = onAccent ? pal.accentInk : pal.rule;
    ctx.fillRect(pad, topBase + 2.6 * u, inner, Math.max(1, 0.25 * u));
  }

  // The bottom: detail over a hairline, the label above it, the big line above that.
  ctx.textAlign = 'left';
  setFont(ctx, `500 ${3.5 * u}px ${pal.body}`);
  const detail = wrap(ctx, card.detail, inner, 2);
  const lh = 4.6 * u;
  const detailTop = H - pad - (detail.length - 1) * lh;
  ctx.fillStyle = soft;
  detail.forEach((l, i) => ctx.fillText(l, pad, detailTop + i * lh));

  const ruleY = detailTop - 3.5 * u - 3.4 * u;
  ctx.fillStyle = onAccent ? pal.accentInk : pal.rule;
  ctx.fillRect(pad, ruleY, inner, Math.max(1, 0.25 * u));

  const labelBase = ruleY - 3.2 * u;
  ctx.fillStyle = mark;
  setFont(ctx, `italic 800 ${6.6 * u}px ${pal.display}`, 'condensed');
  const label = card.label.toUpperCase();
  const lw = ctx.measureText(label).width;
  const ls = lw > inner ? (6.6 * u * inner) / lw : 6.6 * u;
  setFont(ctx, `italic 800 ${ls}px ${pal.display}`, 'condensed');
  ctx.fillText(label, pad, labelBase);

  // The big line: as large as the card's width allows, up to 58% of it tall,
  // so a short word ("IBS", "2022") becomes the poster.
  const big = card.big.toUpperCase();
  let size = 58 * u;
  setFont(ctx, `italic 900 ${size}px ${pal.display}`, 'extra-condensed');
  const bw = ctx.measureText(big).width;
  if (bw > inner) size *= inner / bw;
  setFont(ctx, `italic 900 ${size}px ${pal.display}`, 'extra-condensed');
  ctx.fillStyle = ink;
  ctx.fillText(big, pad - 0.6 * u, labelBase - 7.6 * u - size * 0.02);

  // The card's angle on the ring: a small figure in the corner of the band.
  ctx.fillStyle = soft;
  setFont(ctx, `400 ${2.8 * u}px ${pal.mono}`);
  ctx.textAlign = 'right';
  ctx.fillText(`${o.angle.toFixed(0).padStart(3, '0')}°`, W - pad, labelBase);

  if (o.videoWindow) {
    // Clear the top for the clip; the shader draws it beneath.
    ctx.clearRect(0, 0, W, bandTop);
  }
}
