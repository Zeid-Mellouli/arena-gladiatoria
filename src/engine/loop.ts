// Fixed-step loop: the simulation always advances in STEP-sized ticks, whatever the frame rate,
// and the renderer receives `alpha` (0..1) to interpolate between the last two ticks.
// Frame time is clamped so a background tab or a breakpoint never makes the game "jump".

export const STEP = 1 / 60;
export const MAX_FRAME = 0.1;

export interface LoopCallbacks {
  update(dt: number): void;
  render(alpha: number): void;
}

export class FixedLoop {
  private acc = 0;
  private last = -1;
  private running = false;
  steps = 0;

  constructor(private readonly cb: LoopCallbacks, private readonly now: () => number = () => performance.now() / 1000) {}

  /** Advance by a real elapsed time (seconds). Returns the number of simulation steps run. */
  advance(elapsed: number): number {
    this.acc += Math.min(Math.max(elapsed, 0), MAX_FRAME);
    let n = 0;
    while (this.acc >= STEP) {
      this.cb.update(STEP);
      this.acc -= STEP;
      n++;
    }
    this.steps += n;
    this.cb.render(this.acc / STEP);
    return n;
  }

  /** Run exactly n simulation steps, then render (used by tests through window.game.step). */
  stepN(n: number, draw = true): void {
    for (let i = 0; i < n; i++) this.cb.update(STEP);
    this.steps += n;
    if (draw) this.cb.render(0);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const frame = (): void => {
      if (!this.running) return;
      const t = this.now();
      if (this.last < 0) this.last = t;
      this.advance(t - this.last);
      this.last = t;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  stop(): void {
    this.running = false;
    this.last = -1;
  }
}
