// Ground-plane helpers, no allocation.
import { ARENA } from './data';

export interface Body { x: number; z: number }

export function angleDiff(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function headingTo(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(toX - fromX, toZ - fromZ);
}

export function turnToward(h: number, target: number, maxStep: number): number {
  const d = angleDiff(h, target);
  return h + Math.max(-maxStep, Math.min(maxStep, d));
}

/** True if (x, z) lies within arcDeg centred on the heading, seen from `from`. */
export function inArc(from: Body, heading: number, x: number, z: number, arcDeg: number): boolean {
  return Math.abs(angleDiff(heading, headingTo(from.x, from.z, x, z))) <= (arcDeg * Math.PI) / 360;
}

/** True if (x, z) is inside the band starting at (ox, oz): length along heading, full width. */
export function inBand(ox: number, oz: number, heading: number, length: number, width: number, x: number, z: number, pad: number): boolean {
  const dx = x - ox, dz = z - oz;
  const s = Math.sin(heading), c = Math.cos(heading);
  const along = dx * s + dz * c;
  const side = dx * c - dz * s;
  return along >= 0 && along <= length + pad && Math.abs(side) <= width / 2 + pad;
}

/** Keeps a circle inside the playable ellipse and out of the columns. */
export function collideArena(b: Body, radius: number): void {
  for (const col of ARENA.columns) {
    const dx = b.x - col.x, dz = b.z - col.z;
    const min = col.radius + radius;
    const d = Math.hypot(dx, dz);
    if (d < min) {
      if (d < 1e-6) b.x = col.x + min;
      else { b.x = col.x + (dx / d) * min; b.z = col.z + (dz / d) * min; }
    }
  }
  const rx = ARENA.playable.halfX - radius, rz = ARENA.playable.halfZ - radius;
  const q = (b.x / rx) ** 2 + (b.z / rz) ** 2;
  if (q > 1) {
    const k = 1 / Math.sqrt(q);
    b.x *= k; b.z *= k;
  }
}
