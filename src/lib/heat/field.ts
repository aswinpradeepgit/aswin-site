// The body-heat field: a thermal-camera picture of the page.
// A small heat simulation (ping-pong render targets) runs under a display
// pass that maps heat through the thermal ramp in tokens.css.
import { Renderer, Program, Mesh, Triangle, RenderTarget, Texture } from 'ogl';
import type { OGLRenderingContext } from 'ogl';
import { vertex, simFragment, displayFragment } from './shaders';
import { tokenOklch, toOklab } from '../tokens';

export interface FieldQuality {
  /** Display resolution as a fraction of CSS pixels */
  display: number;
  /** Simulation resolution as a fraction of CSS pixels */
  sim: number;
}

export interface GlyphSource {
  /** Draws the heat-emitting shapes into a canvas the size of the sim */
  draw(ctx: CanvasRenderingContext2D, scaleX: number, scaleY: number): boolean;
}

type RT = RenderTarget;

const RAMP = ['--heat-0', '--heat-1', '--heat-2', '--heat-3', '--heat-4', '--heat-5'];

export class HeatField {
  readonly canvas: HTMLCanvasElement;
  private renderer: Renderer;
  private gl: OGLRenderingContext;
  private read!: RT;
  private write!: RT;
  private simMesh: Mesh;
  private displayMesh: Mesh;
  private simProgram: Program;
  private displayProgram: Program;
  private glyphCanvas = document.createElement('canvas');
  private glyphCtx: CanvasRenderingContext2D;
  private glyphTex: Texture;
  private glyphLive = false;
  private lowPrecision = false;
  private width = 1;
  private height = 1;
  private simW = 1;
  private simH = 1;

  quality: FieldQuality;
  warmth = 0.18;
  targetWarmth = 0.18;
  intro = 0;
  /** Pointer in field UV (0 to 1, y up) */
  private ptr = { x: 0.5, y: 0.5, px: 0.5, py: 0.5, in: false, travel: 0, fresh: true };
  glyphs: GlyphSource | null = null;

  constructor(canvas: HTMLCanvasElement, quality: FieldQuality) {
    this.canvas = canvas;
    this.quality = quality;
    this.renderer = new Renderer({
      canvas,
      dpr: quality.display,
      alpha: false,
      depth: false,
      antialias: false,
      premultipliedAlpha: false,
      powerPreference: 'low-power',
      webgl: 2,
    });
    this.gl = this.renderer.gl;
    this.renderer.getExtension('EXT_color_buffer_half_float');

    const ctx = this.glyphCanvas.getContext('2d', { willReadFrequently: false });
    if (!ctx) throw new Error('No 2D context for the glyph mask');
    this.glyphCtx = ctx;
    this.glyphTex = new Texture(this.gl, {
      image: this.glyphCanvas,
      generateMipmaps: false,
      minFilter: this.gl.LINEAR,
      magFilter: this.gl.LINEAR,
      flipY: true,
    });

    const geometry = new Triangle(this.gl);
    this.simProgram = new Program(this.gl, {
      vertex,
      fragment: simFragment,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uPrev: { value: null },
        uGlyph: { value: this.glyphTex },
        uTexel: { value: [1, 1] },
        uAspect: { value: 1 },
        uDt: { value: 0 },
        uTime: { value: 0 },
        uA: { value: [0.5, 0.5] },
        uB: { value: [0.5, 0.5] },
        uSplat: { value: 0 },
        uRadius: { value: 0.034 },
        uCool: { value: 0.42 },
        uRise: { value: 0.04 },
        uSpread: { value: 4.5 },
        uGlyphHeat: { value: 3.2 },
        uLowPrecision: { value: 0 },
      },
    });
    const ramp = RAMP.map((name, i) => toOklab(tokenOklch(name, { l: 0.12 + i * 0.075, c: 0.02 + i * 0.025, h: 30 })));
    this.displayProgram = new Program(this.gl, {
      vertex,
      fragment: displayFragment,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uHeat: { value: null },
        uTime: { value: 0 },
        uWarmth: { value: this.warmth },
        uBeat: { value: 0 },
        uAspect: { value: 1 },
        uIntro: { value: 0 },
        uRamp0: { value: ramp[0] },
        uRamp1: { value: ramp[1] },
        uRamp2: { value: ramp[2] },
        uRamp3: { value: ramp[3] },
        uRamp4: { value: ramp[4] },
        uRamp5: { value: ramp[5] },
      },
    });
    this.simMesh = new Mesh(this.gl, { geometry, program: this.simProgram });
    this.displayMesh = new Mesh(this.gl, { geometry, program: this.displayProgram });

    this.resize();
  }

  /** Builds a pair of sim targets, half float where the GPU can render to it. */
  private makeTarget(w: number, h: number): RT {
    const gl = this.gl;
    const base = { width: w, height: h, depth: false, minFilter: gl.LINEAR, magFilter: gl.LINEAR };
    if (!this.lowPrecision && this.renderer.isWebgl2) {
      const rt = new RenderTarget(gl, {
        ...base,
        type: (gl as WebGL2RenderingContext).HALF_FLOAT,
        format: gl.RGBA,
        internalFormat: (gl as WebGL2RenderingContext).RGBA16F,
      });
      this.renderer.bindFramebuffer(rt);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      this.renderer.bindFramebuffer();
      if (ok) return rt;
      this.dispose(rt);
    }
    this.lowPrecision = true;
    return new RenderTarget(gl, { ...base, type: gl.UNSIGNED_BYTE });
  }

  private dispose(rt?: RT) {
    if (!rt) return;
    this.gl.deleteFramebuffer(rt.buffer);
    this.gl.deleteTexture(rt.texture.texture);
  }

  resize() {
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    this.width = w;
    this.height = h;
    this.renderer.dpr = this.quality.display;
    this.renderer.setSize(w, h);
    // OGL sizes the canvas inline; the stylesheet owns its size.
    this.canvas.style.width = '';
    this.canvas.style.height = '';

    const sw = Math.max(32, Math.round(w * this.quality.sim));
    const sh = Math.max(32, Math.round(h * this.quality.sim));
    if (sw !== this.simW || sh !== this.simH || !this.read) {
      this.simW = sw;
      this.simH = sh;
      this.dispose(this.read);
      this.dispose(this.write);
      this.read = this.makeTarget(sw, sh);
      this.write = this.makeTarget(sw, sh);
      this.clearTargets();
      this.glyphCanvas.width = sw;
      this.glyphCanvas.height = sh;
      this.glyphLive = true;
    }
    const aspect = w / h;
    this.simProgram.uniforms.uTexel.value = [1 / sw, 1 / sh];
    this.simProgram.uniforms.uAspect.value = aspect;
    this.simProgram.uniforms.uLowPrecision.value = this.lowPrecision ? 1 : 0;
    this.displayProgram.uniforms.uAspect.value = aspect;
  }

  private clearTargets() {
    const gl = this.gl;
    for (const rt of [this.read, this.write]) {
      this.renderer.bindFramebuffer(rt);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    this.renderer.bindFramebuffer();
  }

  /** Pointer position in client pixels. */
  pointer(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    const x = (clientX - rect.left) / rect.width;
    const y = 1 - (clientY - rect.top) / rect.height;
    if (this.ptr.fresh || !this.ptr.in) {
      this.ptr.px = x;
      this.ptr.py = y;
      this.ptr.fresh = false;
    }
    this.ptr.travel += Math.hypot((x - this.ptr.x) * (this.width / this.height), y - this.ptr.y);
    this.ptr.x = x;
    this.ptr.y = y;
    this.ptr.in = true;
  }

  pointerLeave() {
    this.ptr.in = false;
    this.ptr.fresh = true;
  }

  /** One frame of simulation and display. */
  frame(time: number, dt: number, beatEnv: number) {
    const sim = this.simProgram.uniforms;
    const disp = this.displayProgram.uniforms;

    this.warmth += (this.targetWarmth - this.warmth) * (1 - Math.exp(-dt * 1.5));

    // Heat laid down this frame. Like a hand on skin: the longer it stays over a
    // spot, the hotter the spot, so a resting pointer warms where it rests and
    // a moving one leaves a trail that thins as it speeds up.
    const travel = this.ptr.travel;
    this.ptr.travel = 0;
    const radius = sim.uRadius.value as number;
    const moving = Math.min(travel / radius, 4);
    sim.uSplat.value = this.ptr.in ? Math.min(0.055 * dt * 60 + moving * 0.12, 0.5) : 0;
    sim.uA.value = [this.ptr.px, this.ptr.py];
    sim.uB.value = [this.ptr.x, this.ptr.y];
    this.ptr.px = this.ptr.x;
    this.ptr.py = this.ptr.y;

    // The flexed letters, drawn as a mask the size of the sim.
    if (this.glyphs) {
      const ctx = this.glyphCtx;
      const drew = this.glyphs.draw(ctx, this.simW / this.width, this.simH / this.height);
      if (drew || this.glyphLive) {
        this.glyphTex.needsUpdate = true;
        this.glyphLive = drew;
      }
    }

    sim.uPrev.value = this.read.texture;
    sim.uDt.value = dt;
    sim.uTime.value = time;
    this.renderer.render({ scene: this.simMesh, target: this.write, clear: false });
    [this.read, this.write] = [this.write, this.read];

    disp.uHeat.value = this.read.texture;
    disp.uTime.value = time;
    disp.uWarmth.value = this.warmth;
    disp.uBeat.value = beatEnv;
    disp.uIntro.value = this.intro;
    this.renderer.render({ scene: this.displayMesh, clear: false });
  }

  /** A still frame, for reduced motion and paused motion. */
  still(time = 12.5) {
    const disp = this.displayProgram.uniforms;
    disp.uHeat.value = this.read.texture;
    disp.uTime.value = time;
    disp.uWarmth.value = this.warmth;
    disp.uBeat.value = 0;
    disp.uIntro.value = 1;
    this.renderer.render({ scene: this.displayMesh, clear: false });
  }
}
