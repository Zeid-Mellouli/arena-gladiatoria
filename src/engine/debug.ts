// F3 overlay (fps, draw calls, triangles) and an error panel. Every uncaught error is also kept
// in window.__errors so the Playwright checks can fail on it.
// Also the debug side of window.game.debug (TECH §7 n° 6, §8): renderer totals (info), the split
// main pass / all passes (passes, measured by Graphics.measurePasses) and the simulation timer
// (sim). All of them are built on demand, never per frame; the overlay text is built only while
// the panel is visible.
import type * as THREE from 'three';
import { t } from '../i18n';

declare global {
  interface Window { __errors: string[] }
}

/** Draw calls and triangles of one measure. */
export interface DrawCounts { calls: number; triangles: number }
/** debug.passes(): main pass alone, and every pass of a full frame (shadows, main, post). */
export interface PassReport { main: DrawCounts; total: DrawCounts }
/** debug.info(): totals of the last frame, all passes, plus GPU memory and compiled programs. */
export interface RenderInfo extends DrawCounts { fps: number; geometries: number; textures: number; programs: number }
/** debug.sim(): timed simulation steps since the last reset, mean and 95th percentile over the window. */
export interface SimReport { steps: number; avgMs: number; p95Ms: number }

/** Reads renderer.info into a plain object (call it after render, once autoReset is off). */
export function readRenderInfo(renderer: Pick<THREE.WebGLRenderer, 'info'>, fps: number): RenderInfo {
  const i = renderer.info;
  return {
    calls: i.render.calls,
    triangles: i.render.triangles,
    fps,
    geometries: i.memory.geometries,
    textures: i.memory.textures,
    programs: i.programs ? i.programs.length : 0,
  };
}

/** Default window of the simulation timer: 1200 steps (20 s), the TECH §9 measure. */
export const SIM_WINDOW = 1200;

/**
 * Times simulation steps (begin/end around stepWorld) in a ring buffer allocated once.
 * report() gives the steps timed since reset(), and the mean and p95 of the last `size` steps.
 */
export class SimTimer {
  private readonly samples: Float64Array;
  private readonly sorted: Float64Array;
  private readonly now: () => number;
  private count = 0;
  private head = 0;
  private start = -1;

  constructor(size: number = SIM_WINDOW, now: () => number = () => performance.now()) {
    this.samples = new Float64Array(Math.max(1, Math.floor(size)));
    this.sorted = new Float64Array(this.samples.length);
    this.now = now;
  }

  begin(): void { this.start = this.now(); }

  end(): void {
    if (this.start < 0) return;
    this.samples[this.head] = this.now() - this.start;
    this.start = -1;
    this.head = (this.head + 1) % this.samples.length;
    this.count++;
  }

  reset(): void {
    this.count = 0;
    this.head = 0;
    this.start = -1;
  }

  get steps(): number { return this.count; }

  report(): SimReport {
    const n = Math.min(this.count, this.samples.length);
    if (n === 0) return { steps: 0, avgMs: 0, p95Ms: 0 };
    let sum = 0;
    for (let i = 0; i < n; i++) { sum += this.samples[i]; this.sorted[i] = this.samples[i]; }
    const last = this.sorted.subarray(0, n);
    last.sort();
    return { steps: this.count, avgMs: sum / n, p95Ms: last[Math.ceil(0.95 * n) - 1] };
  }
}

export function installErrorCapture(): void {
  window.__errors = [];
  const panel = document.getElementById('errors');
  const push = (msg: string): void => {
    window.__errors.push(msg);
    if (panel) { panel.style.display = 'block'; panel.textContent += `${msg}\n`; }
  };
  addEventListener('error', (e) => push(t('error.script', { message: `${e.message} (${e.filename}:${e.lineno})` })));
  addEventListener('unhandledrejection', (e) => push(t('error.promise', { message: String(e.reason) })));
}

export class DebugOverlay {
  private shown = false;
  private frames = 0;
  private lastT: number;
  private fps = 0;
  private readonly el: HTMLElement | null;
  private readonly now: () => number;

  constructor(
    el: HTMLElement | null = typeof document !== 'undefined' ? document.getElementById('debug') : null,
    now: () => number = () => performance.now(),
  ) {
    this.el = el;
    this.now = now;
    this.lastT = now();
  }

  /** The panel is shown: only then is the debug text worth building. */
  get visible(): boolean { return this.shown; }

  setVisible(on: boolean): void {
    this.shown = on;
    if (this.el) this.el.style.display = on ? 'block' : 'none';
  }

  toggle(): void { this.setVisible(!this.shown); }

  /**
   * Call once per rendered frame, after render. Counts fps always; writes the panel only when it
   * is visible. `extra` may be a function, called only then (no string built per frame otherwise).
   */
  frame(renderer: Pick<THREE.WebGLRenderer, 'info'>, extra: string | (() => string) = ''): void {
    this.frames++;
    const now = this.now();
    if (now - this.lastT >= 500) {
      this.fps = (this.frames * 1000) / (now - this.lastT);
      this.frames = 0;
      this.lastT = now;
    }
    if (!this.shown || !this.el) return;
    const i = renderer.info;
    const tail = typeof extra === 'function' ? extra() : extra;
    this.el.textContent =
      `FPS        ${this.fps.toFixed(0)}\n` +
      `Draw calls ${i.render.calls}\n` +
      `Triangles  ${i.render.triangles}\n` +
      `Geometries ${i.memory.geometries}\n` +
      `Textures   ${i.memory.textures}\n` +
      `Programs   ${i.programs ? i.programs.length : 0}\n${tail}`;
  }

  get currentFps(): number { return this.fps; }

  /** debug.info() for window.game: renderer totals and the measured fps. */
  info(renderer: Pick<THREE.WebGLRenderer, 'info'>): RenderInfo { return readRenderInfo(renderer, this.fps); }
}
