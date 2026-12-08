// Touch controls, the rules: the stick's axis, which finger holds what, and the automatic aim that
// replaces the cursor. No DOM, no allocation per step.

/**
 * Finger offset from the stick's centre (screen pixels, y down) to a movement axis (y up).
 * Radial dead zone, rescaled so the speed starts from zero at its edge; length never above 1.
 */
export function stickAxis(dx: number, dy: number, radius: number, deadzone: number, out: { x: number; y: number }): { x: number; y: number } {
  const len = Math.hypot(dx, dy);
  const m = radius > 0 ? len / radius : 0;
  if (m <= deadzone || len === 0) { out.x = 0; out.y = 0; return out; }
  const k = Math.min(1, (m - deadzone) / (1 - deadzone)) / len;
  out.x = dx * k;
  out.y = 0 - dy * k;
  return out;
}

export type TouchControl = 'stick' | 'attack' | 'block' | 'dodge' | 'special' | 'pause';

/** Several fingers at once, told apart by pointerId. */
export class Fingers {
  private readonly held = new Map<number, TouchControl>();

  /** True when the control goes from free to held. A second finger on the stick is ignored. */
  down(id: number, control: TouchControl): boolean {
    if (this.held.has(id)) return false;
    const taken = this.holds(control);
    if (taken && control === 'stick') return false;
    this.held.set(id, control);
    return !taken;
  }

  of(id: number): TouchControl | null { return this.held.get(id) ?? null; }

  /** The control this finger leaves free, null if another finger still holds it (or none did). */
  up(id: number): TouchControl | null {
    const control = this.held.get(id);
    if (control === undefined) return null;
    this.held.delete(id);
    return this.holds(control) ? null : control;
  }

  clear(): void { this.held.clear(); }

  private holds(control: TouchControl): boolean {
    for (const c of this.held.values()) if (c === control) return true;
    return false;
  }
}

export interface AimRules {
  aimRange: number;   // metres: foes beyond are not aimed at
  aimAhead: number;   // metres: aim point when there is no foe
  moveBias: number;   // 0..1: how much a foe on the side one walks to is preferred
}

/**
 * The nearest foe, those in the direction of the stick counting as closer. With none in range:
 * ahead of the stick, else straight ahead. Use: begin, offer each living foe, result.
 */
export class AutoAim {
  private x = 0; private z = 0;
  private dirX = 0; private dirZ = 1;
  private moving = false;
  private best = Infinity;
  private bestX = 0; private bestZ = 0;

  constructor(private readonly rules: AimRules) {}

  begin(x: number, z: number, heading: number, moveX: number, moveZ: number): void {
    const len = Math.hypot(moveX, moveZ);
    this.x = x; this.z = z;
    this.moving = len > 0;
    this.dirX = this.moving ? moveX / len : Math.sin(heading);
    this.dirZ = this.moving ? moveZ / len : Math.cos(heading);
    this.best = Infinity;
  }

  offer(x: number, z: number): void {
    const dx = x - this.x, dz = z - this.z;
    const d = Math.hypot(dx, dz);
    if (d > this.rules.aimRange) return;
    const along = this.moving && d > 0 ? (dx * this.dirX + dz * this.dirZ) / d : 0;
    const score = d * (1 - this.rules.moveBias * along);
    if (score >= this.best) return;
    this.best = score;
    this.bestX = x; this.bestZ = z;
  }

  result(out: { x: number; z: number }): void {
    const found = this.best < Infinity;
    out.x = found ? this.bestX : this.x + this.dirX * this.rules.aimAhead;
    out.z = found ? this.bestZ : this.z + this.dirZ * this.rules.aimAhead;
  }
}
