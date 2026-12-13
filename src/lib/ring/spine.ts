// The bar path over the floor: a thin lime ribbon, the story's spine, drawn
// as far as the reader has come. Its points come from src/content/barpath.ts.
import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
} from 'three';
import { samplePath } from '../barpath';
import { laneAt, type Spine as Place } from '../story/path';
import { spineFragment, spineVertex } from './shaders';
import { tokenRgb01 } from '../tokens';

export class Spine {
  mesh: Mesh<BufferGeometry, ShaderMaterial>;

  constructor(phone: boolean) {
    const mat = new ShaderMaterial({
      vertexShader: spineVertex,
      fragmentShader: spineFragment,
      uniforms: {
        uBend: { value: 0 },
        uResolution: { value: [1, 1] },
        uWidth: { value: phone ? 2.25 : 2 },
        uColor: { value: tokenRgb01('--color-accent', { l: 0.929, c: 0.221, h: 124.4 }) },
        uDraw: { value: 0 },
        uOpacity: { value: 0.62 },
        uAlpha: { value: 0 },
        uFade: { value: [14, 30] },
      },
      transparent: true,
      // A strip's winding turns with its direction on screen: draw both faces.
      side: DoubleSide,
      depthWrite: false,
      depthTest: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    });
    this.mesh = new Mesh(new BufferGeometry(), mat);
    this.mesh.frustumCulled = false;
    // Over the cards: it floats above the floor.
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
  }

  /** Builds the ribbon in its place on the floor. */
  place(p: Place) {
    const s = samplePath(14);
    const minY = Math.min(...s.map((q) => q.y));
    const zAt = (k: number) => {
      const i = Math.min(p.keysZ.length - 2, Math.floor(k));
      return p.keysZ[i] + (p.keysZ[i + 1] - p.keysZ[i]) * (k - i);
    };
    const world = s.map((q) => {
      const z = zAt(q.k);
      return [laneAt(p.lane, z) + q.x * p.scale[0], p.base + (q.y - minY) * p.scale[1], z];
    });
    const n = world.length;
    const pos = new Float32Array(n * 2 * 3);
    const prev = new Float32Array(n * 2 * 3);
    const next = new Float32Array(n * 2 * 3);
    const side = new Float32Array(n * 2);
    const kk = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const a = world[Math.max(0, i - 1)];
      const b = world[Math.min(n - 1, i + 1)];
      for (let j = 0; j < 2; j++) {
        const v = i * 2 + j;
        pos.set(world[i], v * 3);
        prev.set(a, v * 3);
        next.set(b, v * 3);
        side[v] = j === 0 ? -1 : 1;
        kk[v] = s[i].k;
      }
    }
    const index: number[] = [];
    for (let i = 0; i < n - 1; i++) {
      const v = i * 2;
      index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aPrev', new BufferAttribute(prev, 3));
    g.setAttribute('aNext', new BufferAttribute(next, 3));
    g.setAttribute('aSide', new BufferAttribute(side, 1));
    g.setAttribute('aK', new BufferAttribute(kk, 1));
    g.setIndex(index);
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
  }
}
