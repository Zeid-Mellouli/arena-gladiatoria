// Decides once whether this machine is too slow for the full rendering: after a warm-up, it times real
// frames for a few seconds. One verdict only, so the quality never flips back and forth.

/** s ignored at the start (shader compilation, loading). */
export const WARMUP = 3;
/** s of frames the verdict is based on. */
export const WINDOW = 4;
/** s per frame above which the machine is weak (under 45 fps). */
export const SLOW_FRAME = 1 / 45;
/** Longer gaps are a hidden tab or a stall, not the machine's speed. */
const HICCUP = 0.25;

export class AutoQuality {
  private waited = 0;
  private time = 0;
  private frames = 0;
  done = false;

  /** dt: real seconds since the last frame. True exactly once, when the machine proves too slow. */
  sample(dt: number): boolean {
    if (this.done || !(dt > 0) || dt > HICCUP) return false;
    if (this.waited < WARMUP) {
      this.waited += dt;
      return false;
    }
    this.time += dt;
    this.frames++;
    if (this.time < WINDOW) return false;
    this.done = true;
    return this.time / this.frames > SLOW_FRAME;
  }
}
