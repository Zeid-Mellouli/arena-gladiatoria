// ArenaCamera: fixed 3/4 camera that follows, and the ground aim (TECH §5, §7 n° 3; QA_PLAN §2.1).
// The parameters are a fixture with the TECH values (40°, 55°, 17 m, 14..20 m, look-ahead 0.25
// bounded to 2 m): the camera receives them as parameters, main.ts passes config.camera (M0-16a).
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ArenaCamera, ellipseScale, type ArenaCameraParams, type GroundPoint } from '../../src/engine/camera';

const STEP = 1 / 60;
const PARAMS: ArenaCameraParams = {
  fovDeg: 40, pitchDeg: 55, distance: 17, distanceMin: 14, distanceMax: 20,
  followRate: 6, lookAheadFactor: 0.25, lookAheadMax: 2, edgeMargin: 1, near: 1, far: 600,
};
const PLAYABLE = { halfX: 13, halfZ: 9 };
const ASPECT = 16 / 9;
const DEG = Math.PI / 180;

function make(params: ArenaCameraParams = PARAMS): ArenaCamera {
  const cam = new THREE.PerspectiveCamera(55, ASPECT, 0.1, 600);
  return new ArenaCamera(cam, params, PLAYABLE);
}

/** Independent check with three.js: unproject the NDC point and cut the ray with y = 0. */
function threeGround(cam: THREE.PerspectiveCamera, ndcX: number, ndcY: number): GroundPoint {
  const p = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(cam);
  const dir = p.sub(cam.position).normalize();
  const s = -cam.position.y / dir.y;
  return { x: cam.position.x + s * dir.x, z: cam.position.z + s * dir.z };
}

describe('ArenaCamera: pose', () => {
  it('stands 17 m from the followed point, 55° below the horizon, 40° field of view, looking north', () => {
    const c = make();
    const cam = c.camera;
    expect(cam.fov).toBe(40);
    expect(cam.near).toBe(1);
    expect(cam.far).toBe(600);
    expect(cam.position.x).toBeCloseTo(0, 12);
    expect(cam.position.y).toBeCloseTo(17 * Math.sin(55 * DEG), 12);
    expect(cam.position.z).toBeCloseTo(17 * Math.cos(55 * DEG), 12);
    expect(cam.position.length()).toBeCloseTo(17, 12);
    const dir = cam.getWorldDirection(new THREE.Vector3());
    expect(Math.asin(-dir.y) / DEG).toBeCloseTo(55, 9);
    expect(dir.x).toBeCloseTo(0, 12);
    expect(dir.z).toBeLessThan(0);
    // No roll: the camera's right is the world's +X.
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    expect(right.x).toBeCloseTo(1, 12);
  });

  it('keeps exactly the same quaternion after 600 steps of movement', () => {
    const c = make();
    const q0 = c.camera.quaternion.clone();
    const r0 = c.camera.rotation.clone();
    for (let i = 0; i < 600; i++) {
      const t = i * STEP;
      c.step(10 * Math.sin(t), 7 * Math.cos(1.3 * t), 12 * Math.cos(t), -8 * Math.sin(2 * t), STEP);
      c.apply((i % 7) / 7);
    }
    expect(c.camera.position.x).not.toBeCloseTo(0, 1);
    expect(c.camera.quaternion.equals(q0)).toBe(true);
    expect(c.camera.rotation.equals(r0)).toBe(true);
  });

  it('distance is clamped to 14..20 m and keeps the pitch', () => {
    const c = make();
    c.setDistance(30);
    expect(c.distance).toBe(20);
    expect(c.camera.position.length()).toBeCloseTo(20, 12);
    c.setDistance(3);
    expect(c.distance).toBe(14);
    c.setDistance(Number.NaN);
    expect(c.distance).toBe(17);
    const dir = c.camera.getWorldDirection(new THREE.Vector3());
    expect(Math.asin(-dir.y) / DEG).toBeCloseTo(55, 9);
  });

  it('refuses nonsense parameters', () => {
    expect(() => make({ ...PARAMS, pitchDeg: 90 })).toThrow(RangeError);
    expect(() => make({ ...PARAMS, fovDeg: 0 })).toThrow(RangeError);
    expect(() => make({ ...PARAMS, near: 0 })).toThrow(RangeError);
    expect(() => make({ ...PARAMS, distanceMin: 21 })).toThrow(RangeError);
  });
});

describe('ArenaCamera: follow', () => {
  it('the screen centre aims at the followed point (analytic and three.js unproject)', () => {
    const c = make();
    const out: GroundPoint = { x: 0, z: 0 };
    for (let i = 0; i < 90; i++) c.step(4, -3, 7, 1, STEP);
    c.apply(1);
    expect(c.groundPoint(0, 0, out)).toBe(true);
    expect(out.x).toBeCloseTo(c.x, 9);
    expect(out.z).toBeCloseTo(c.z, 9);
    const g = threeGround(c.camera, 0, 0);
    expect(g.x).toBeCloseTo(c.x, 6);
    expect(g.z).toBeCloseTo(c.z, 6);
  });

  it('look-ahead toward the aim: a quarter of the gap, never more than 2 m', () => {
    const c = make();
    for (let i = 0; i < 600; i++) c.step(0, 0, 4, 0, STEP);
    expect(c.x).toBeCloseTo(1, 6);
    expect(c.z).toBeCloseTo(0, 9);
    for (let i = 0; i < 600; i++) c.step(0, 0, 100, -100, STEP);
    expect(Math.hypot(c.x, c.z)).toBeCloseTo(2, 6);
    // During the move too, never past the bound.
    const d = make();
    let worst = 0;
    for (let i = 0; i < 300; i++) {
      d.step(0, 0, -500, 30, STEP);
      worst = Math.max(worst, Math.hypot(d.x, d.z));
    }
    expect(worst).toBeLessThanOrEqual(2 + 1e-12);
  });

  it('the followed point stays inside the playable ellipse shrunk by the margin', () => {
    const c = make();
    const rx = PLAYABLE.halfX - PARAMS.edgeMargin;
    const rz = PLAYABLE.halfZ - PARAMS.edgeMargin;
    const inside = (): number => (c.x / rx) ** 2 + (c.z / rz) ** 2;
    let worst = 0;
    for (let i = 0; i < 600; i++) {
      c.step(40, 30, 80, 60, STEP);
      worst = Math.max(worst, inside());
    }
    expect(worst).toBeLessThanOrEqual(1 + 1e-9);
    expect(inside()).toBeCloseTo(1, 6);
    c.snap(-50, 0);
    expect(c.x).toBeCloseTo(-rx, 9);
    expect(c.z).toBeCloseTo(0, 12);
    expect(ellipseScale(3, 4, 10, 10)).toBe(1);
    expect(ellipseScale(30, 40, 10, 10)).toBeCloseTo(0.2, 12);
    expect(ellipseScale(5, 2, 0, 4)).toBe(0);
  });

  it('smoothing is 1 - exp(-k*dt): the same point at 60 Hz and with steps twice as long', () => {
    const a = make();
    const b = make();
    for (let i = 0; i < 60; i++) a.step(3, 2, 3, 2, STEP);
    for (let i = 0; i < 30; i++) b.step(3, 2, 3, 2, 2 * STEP);
    expect(a.x).toBeCloseTo(b.x, 12);
    expect(a.z).toBeCloseTo(b.z, 12);
    expect(a.x).toBeCloseTo(3 * (1 - Math.exp(-PARAMS.followRate)), 12);
  });

  it('apply(alpha) interpolates between the last two steps and fills renderFocus', () => {
    const c = make();
    c.step(6, 0, 6, 0, STEP);
    const x0 = c.x;
    c.step(6, 0, 6, 0, STEP);
    const x1 = c.x;
    c.apply(0.5);
    expect(c.renderFocus.x).toBeCloseTo((x0 + x1) / 2, 12);
    expect(c.renderFocus.y).toBe(0);
    expect(c.camera.position.x).toBeCloseTo((x0 + x1) / 2, 12);
    c.apply(1);
    expect(c.camera.position.x).toBeCloseTo(x1, 12);
  });
});

describe('ArenaCamera: groundPoint', () => {
  it('is right on 3 known points: top edge 10.1 m north, bottom edge 6.0 m south, side 11 m (TECH §5)', () => {
    const c = make();
    const out: GroundPoint = { x: 0, z: 0 };
    const h = 17 * Math.sin(55 * DEG);
    const b = 17 * Math.cos(55 * DEG);
    // Top edge of the screen: 55 - 20 = 35° below the horizon.
    expect(c.groundPoint(0, 1, out)).toBe(true);
    expect(out.x).toBeCloseTo(0, 12);
    expect(out.z).toBeCloseTo(b - h / Math.tan(35 * DEG), 9);
    expect(out.z).toBeCloseTo(-10.14, 2);
    // Bottom edge: 55 + 20 = 75° below the horizon.
    c.groundPoint(0, -1, out);
    expect(out.z).toBeCloseTo(b - h / Math.tan(75 * DEG), 9);
    expect(out.z).toBeCloseTo(6.02, 2);
    // Right edge of the centre row: the ray travels 17 m, sideways tan(20°) * aspect per metre.
    c.groundPoint(1, 0, out);
    expect(out.x).toBeCloseTo(17 * Math.tan(20 * DEG) * ASPECT, 9);
    expect(out.z).toBeCloseTo(0, 9);
  });

  it('matches three.js unproject anywhere on screen, away from the origin too', () => {
    const c = make();
    c.snap(5, -4);
    c.apply(1);
    const out: GroundPoint = { x: 0, z: 0 };
    for (const [nx, ny] of [[0.37, -0.62], [-0.9, 0.8], [0.99, -0.99], [-0.2, 0.05]]) {
      expect(c.groundPoint(nx, ny, out)).toBe(true);
      const g = threeGround(c.camera, nx, ny);
      expect(out.x).toBeCloseTo(g.x, 6);
      expect(out.z).toBeCloseTo(g.z, 6);
    }
  });

  it('reads the simulated pose, not the interpolated render pose', () => {
    const c = make();
    c.step(8, 0, 8, 0, STEP);
    c.step(8, 0, 8, 0, STEP);
    const out: GroundPoint = { x: 0, z: 0 };
    c.apply(0);
    c.groundPoint(0, 0, out);
    const atZero = out.x;
    c.apply(1);
    c.groundPoint(0, 0, out);
    expect(out.x).toBe(atZero);
    expect(out.x).toBeCloseTo(c.x, 12);
  });

  it('writes into the given object (plain or Vector3) and leaves it untouched when the ray misses', () => {
    const c = make({ ...PARAMS, pitchDeg: 15, fovDeg: 60 });
    const plain: GroundPoint = { x: 7, z: 7 };
    const v = new THREE.Vector3(1, 2, 3);
    expect(c.groundPoint(0, 0, v)).toBe(true);
    expect(v.y).toBe(2);
    // 15° pitch and 30° half field: the top of the screen looks above the horizon.
    expect(c.groundPoint(0, 1, plain)).toBe(false);
    expect(plain).toEqual({ x: 7, z: 7 });
  });
});
