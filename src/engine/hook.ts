// The test hook: window.game lets Playwright drive the game deterministically.
// Players never see it. Address options:
//   ?manual=1  the loop does not run; only window.game.step(n) advances the game
//   ?test=1    test mode (preserveDrawingBuffer, pixel ratio 1)
//   ?seed=N    seed for every gameplay random draw
// Pattern inspired by Claude Code Game Studios (MIT), see third_party/.
import type { LightRig } from './renderer';

export interface GameHook {
  readonly ready: boolean;
  readonly scene: string;
  readonly state: unknown;
  press(code: string): void;
  hold(code: string, on?: boolean): void;
  release(code: string): void;
  step(n?: number, draw?: boolean): void;
  aim(x: number | null, z?: number): void;
  seed(n: number): void;
  /** Starts a run with this class (default: the sword). */
  start(classId?: string): void;
  /** Opens the class selection screen. */
  select(): void;
  setWave(n: number): void;
  pick(i: number): boolean;
  god(on: boolean): void;
  spawn(kind: 'retiarius' | 'murmillo' | 'boss', x: number, z: number, variant?: number): number;
  kill(id?: number): void;
  bot(on: boolean): void;
  crowd(value: number): void;
  damage(id: number, amount: number): void;
  debug: {
    lightRig(rig: LightRig): void;
    saturation(s: number): void;
    info(): { calls: number; triangles: number; fps: number; low: boolean };
  };
}

declare global {
  interface Window { game?: GameHook }
}

export const params = new URLSearchParams(location.search);
export const manual = params.get('manual') === '1';
export const testMode = params.get('test') === '1' || manual;

export function seedFrom(fallback: number): number {
  return Number(params.get('seed')) || fallback;
}

/** Deterministic random generator (mulberry32). Gameplay never calls Math.random. */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function install(hook: GameHook): void {
  window.game = hook;
}
