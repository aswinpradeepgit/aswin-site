// Letter-by-letter light-up. Each [data-light] block starts dim and lights
// from its first letter to its last as it scrolls up the screen, with a soft
// edge a few letters long, so the lit line runs through the text rather than
// hopping word to word.
//
// The real text stays in the page for screen readers and search; the split
// copy beside it is aria-hidden. Only opacity changes, and only on letters
// whose value moved since the last frame.

const RAMP = 7; // letters in the soft edge
const DIM = 0.16;

type Block = { el: HTMLElement; chars: HTMLElement[]; last: Float32Array; done: boolean };

export class LightText {
  private blocks: Block[] = [];

  constructor(els: Iterable<HTMLElement>) {
    for (const el of els) this.blocks.push(split(el));
  }

  /** Light each block by where it stands on the screen. */
  update(vh: number) {
    const start = vh;
    for (const b of this.blocks) {
      const r = b.el.getBoundingClientRect();
      if (r.bottom < -vh || r.top > vh * 1.5) continue;
      // From its top entering the screen to its top at 68%, plus a quarter of
      // its own height: lit by the time the camera settles on its chapter.
      // On a phone the words sit at the foot of the screen: lit, too, by the
      // time their last line is in place.
      const settle = window.innerWidth < 640 ? vh * 0.06 + r.height : Infinity;
      const span = Math.min(vh * 0.32 + r.height * 0.25, settle);
      const p = Math.min(1, Math.max(0, (start - r.top) / span));
      const n = b.chars.length;
      const lit = p * (n + RAMP);
      for (let i = 0; i < n; i++) {
        const v = DIM + (1 - DIM) * Math.min(1, Math.max(0, (lit - i) / RAMP));
        const q = Math.round(v * 50) / 50;
        if (q !== b.last[i]) {
          b.last[i] = q;
          b.chars[i].style.opacity = String(q);
        }
      }
    }
  }

  /** Everything lit, for reduced motion or a pause. */
  all() {
    for (const b of this.blocks) {
      b.chars.forEach((c, i) => {
        b.last[i] = 1;
        c.style.opacity = '1';
      });
    }
  }
}

function split(el: HTMLElement): Block {
  // A hidden copy of the real text for assistive technology.
  const real = document.createElement('span');
  real.className = 'visually-hidden';
  real.textContent = el.textContent;
  const shown = document.createElement('span');
  shown.setAttribute('aria-hidden', 'true');
  shown.className = 'lit';
  const chars: HTMLElement[] = [];

  const walk = (from: Node, into: Node) => {
    for (const node of [...from.childNodes]) {
      if (node.nodeType === Node.TEXT_NODE) {
        const parts = (node.textContent ?? '').split(/(\s+)/);
        for (const part of parts) {
          if (!part) continue;
          if (/^\s+$/.test(part)) {
            into.appendChild(document.createTextNode(part));
            continue;
          }
          // A word never breaks inside itself.
          const word = document.createElement('span');
          word.className = 'lit__w';
          for (const ch of part) {
            const s = document.createElement('span');
            s.className = 'lit__c';
            s.textContent = ch;
            word.appendChild(s);
            chars.push(s);
          }
          into.appendChild(word);
        }
      } else if (node instanceof HTMLElement) {
        const copy = node.cloneNode(false) as HTMLElement;
        copy.removeAttribute('id');
        walk(node, copy);
        into.appendChild(copy);
      }
    }
  };
  walk(el, shown);
  el.replaceChildren(real, shown);
  const last = new Float32Array(chars.length).fill(-1);
  return { el, chars, last, done: false };
}
