#!/usr/bin/env node
// Makes the strobe card's frames from a side-on clip of a muscle-up attempt.
//
//   npm run frames -- path/to/clip.mp4 [--count 10] [--start 0.4] [--end 3.2] [--model u2net_human_seg]
//
// 1. ffmpeg takes `count` evenly spaced frames (8 to 12) between --start and
//    --end, in seconds (the whole clip by default).
// 2. rembg removes the background, on this machine: nothing is uploaded. Its
//    model downloads once, on the first run.
// 3. Every frame is cropped to the same box (the union of all the figures, so
//    they stay in register), tinted to the site's ink and saved as WebP in
//    public/strobe/, with frames.json. Rebuild and the card shows them.
//
// Needs ffmpeg and rembg:  brew install ffmpeg   and   pipx install "rembg[cli]"
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.join(root, 'public', 'strobe');

function fail(msg) {
  console.error(`\nframes: ${msg}\n`);
  process.exit(1);
}

// Arguments.
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const count = Math.round(Number(opt('count', 10)));
const start = opt('start', null);
const end = opt('end', null);
const model = opt('model', 'u2net_human_seg');
const clip = args[0];
if (!clip) fail('give a clip: npm run frames -- path/to/clip.mp4');
if (!fs.existsSync(clip)) fail(`no file at ${clip}`);
if (!(count >= 8 && count <= 12)) fail('--count is 8 to 12');

// Tools.
const has = (cmd) => spawnSync('command', ['-v', cmd], { shell: true }).status === 0;
if (!has('ffmpeg')) fail('ffmpeg is missing. Install it with: brew install ffmpeg');
if (!has('rembg')) fail('rembg is missing. Install it with: brew install pipx && pipx ensurepath && pipx install "rembg[cli]"');

/** Runs ffmpeg and returns what it wrote to stderr (where it reports). */
function ffmpeg(params, { input } = {}) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-y', ...params], { input, maxBuffer: 1 << 28 });
  if (r.status !== 0) fail(`ffmpeg failed:\n${r.stderr.toString().split('\n').slice(-8).join('\n')}`);
  return r;
}

/** A media file's duration and frame size, read from ffmpeg's own report. */
function probe(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', file]);
  const text = r.stderr.toString();
  const d = text.match(/Duration: (\d+):(\d+):([\d.]+)/);
  const s = text.match(/Stream #.*?Video:.*?, (\d{2,5})x(\d{2,5})/);
  return {
    duration: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0,
    width: s ? Number(s[1]) : 0,
    height: s ? Number(s[2]) : 0,
  };
}

/** The site's ink, from tokens.css (oklch), as 8-bit sRGB. */
function inkRgb() {
  const css = fs.readFileSync(path.join(root, 'src', 'styles', 'tokens.css'), 'utf8');
  const m = css.match(/--color-ink:\s*oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)\s*\)/);
  if (!m) return [236, 241, 234];
  const L = Number(m[1]) / 100;
  const C = Number(m[2]);
  const h = (Number(m[3]) * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s,
  ];
  return lin.map((c) => {
    const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.max(c, 0) ** (1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, v)) * 255);
  });
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'strobe-'));
try {
  // 1. Frames, evenly spaced.
  const info = probe(clip);
  if (!info.duration) fail('could not read the clip’s length');
  const t0 = start !== null ? Number(start) : 0;
  const t1 = end !== null ? Number(end) : info.duration;
  if (!(t1 > t0)) fail('--end must come after --start');
  const span = t1 - t0;
  console.log(`frames: ${count} frames from ${t0.toFixed(2)}s to ${t1.toFixed(2)}s`);
  const raw = [];
  for (let i = 0; i < count; i++) {
    // A hair inside each end, so the last frame is never past the clip.
    const t = t0 + span * (0.01 + (0.98 * i) / (count - 1));
    const f = path.join(tmp, `raw-${String(i + 1).padStart(2, '0')}.png`);
    // At the very end of a clip ffmpeg can find no frame and write nothing:
    // step back a little until it does.
    for (let k = 0; k < 12 && !fs.existsSync(f); k++) {
      ffmpeg(['-ss', Math.max(0, t - k * 0.04).toFixed(3), '-i', clip, '-frames:v', '1', '-vf', "scale='min(900,iw)':-2", f]);
    }
    if (!fs.existsSync(f)) fail(`could not take a frame at ${t.toFixed(2)}s`);
    raw.push(f);
  }

  // 2. Backgrounds off, locally.
  console.log(`frames: removing backgrounds with rembg (${model}); the first run downloads the model`);
  const cut = raw.map((f) => {
    const o = f.replace('raw-', 'cut-');
    const r = spawnSync('rembg', ['i', '-m', model, f, o], { stdio: ['ignore', 'ignore', 'pipe'] });
    if (r.status !== 0 || !fs.existsSync(o)) fail(`rembg failed on ${path.basename(f)}:\n${r.stderr.toString().slice(-600)}`);
    return o;
  });

  // 3. One box for all: the union of every figure, with a little room.
  const { width: W, height: H } = probe(cut[0]);
  if (!W || !H) fail('could not read the frames’ size');
  let x0 = W;
  let y0 = H;
  let x1 = -1;
  let y1 = -1;
  for (const f of cut) {
    const r = ffmpeg(['-i', f, '-vf', 'alphaextract', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
    const px = r.stdout;
    for (let y = 0; y < H; y++) {
      const row = y * W;
      for (let x = 0; x < W; x++) {
        if (px[row + x] > 24) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
  }
  if (x1 < 0) fail('no figure found in any frame: is the subject in shot, side on?');
  const m = Math.round(Math.max(x1 - x0, y1 - y0) * 0.03);
  x0 = Math.max(0, x0 - m);
  y0 = Math.max(0, y0 - m);
  x1 = Math.min(W - 1, x1 + m);
  y1 = Math.min(H - 1, y1 + m);
  const cw = (x1 - x0 + 1) & ~1;
  const ch = (y1 - y0 + 1) & ~1;

  // Tinted to the ink, saved.
  const [r, g, b] = inkRgb();
  fs.mkdirSync(out, { recursive: true });
  for (const f of fs.readdirSync(out)) if (/^frame-\d+\.webp$/.test(f) || f === 'frames.json') fs.rmSync(path.join(out, f));
  const names = cut.map((f, i) => {
    const name = `frame-${String(i + 1).padStart(2, '0')}.webp`;
    ffmpeg([
      '-i', f,
      '-vf', `crop=${cw}:${ch}:${x0}:${y0},format=rgba,geq=r=${r}:g=${g}:b=${b}:a='alpha(X,Y)'`,
      '-c:v', 'libwebp', '-quality', '82', '-frames:v', '1',
      path.join(out, name),
    ]);
    return name;
  });
  fs.writeFileSync(path.join(out, 'frames.json'), JSON.stringify({ frames: names, width: cw, height: ch }, null, 2) + '\n');
  console.log(`frames: wrote ${names.length} frames (${cw} x ${ch}) and frames.json to public/strobe/`);
  console.log('frames: rebuild (npm run build) or reload the dev server, and the strobe card shows them');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
