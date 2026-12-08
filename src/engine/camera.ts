// Fixed 3/4 arena camera (TECH §5 and §7 n° 3): perspective, pitched down, never rotated after
// construction (no yaw, no roll). It follows a point on the ground: the target (the player) plus a
// look-ahead toward the aim, bounded, kept inside the arena ellipse shrunk by a margin, and
// smoothed with 1 - exp(-k*dt) so it feels the same at any rate.
//
// The follow is SIMULATED at the fixed step (step), the render pose is interpolated (apply).
// groundPoint() reads the simulated pose analytically, without Raycaster and without the render
// pose, so the aim of a step never depends on the frame rate or on step(n, false) vs step(n, true).
//
// Axes (TECH §4): X east (screen right), -Z north (screen up), Y up. The camera sits south of the
// followed point (+Z), looks north and down by pitchDeg.
import * as THREE from 'three';

/** Values from data/config.json → camera (game-designer, values of the art-director). */
export interface ArenaCameraParams {
  readonly fovDeg: number;          // vertical field of view
  readonly pitchDeg: number;        // angle below the horizon
  readonly distance: number;        // from the camera to the followed point, metres
  readonly distanceMin: number;     // option range
  readonly distanceMax: number;
  readonly followRate: number;      // k of 1 - exp(-k*dt), 1/s
  readonly lookAheadFactor: number; // share of (aim - target) added to the target
  readonly lookAheadMax: number;    // metres, bound of that look-ahead
  readonly edgeMargin: number;      // metres removed from the bounds ellipse for the followed point
  readonly near: number;
  readonly far: number;
  /** m: the followed point sits this far north of the target, to show more of the far wall. */
  readonly northBias?: number;
  /** Wide shot toward the imperial box (title, wave intros): ground point, distance, blend rate. */
  readonly overview?: { readonly focusZ: number; readonly distance: number; readonly rate: number };
}

/** Half-axes of a ground ellipse centred on the origin (arena.json → playable). */
export interface GroundEllipse { readonly halfX: number; readonly halfZ: number }

/** A point on the ground (y = 0). THREE.Vector3 fits too. */
export interface GroundPoint { x: number; z: number }

const DEG = Math.PI / 180;
const AXIS_X = new THREE.Vector3(1, 0, 0);
/** Below this vertical component the cursor ray no longer goes down to the ground. */
const MIN_DOWN = 1e-6;

/** Factor (at most 1) that brings (x, z) back inside the ellipse (rx, rz) along its ray from the centre. */
export function ellipseScale(x: number, z: number, rx: number, rz: number): number {
  const qx = rx > 0 ? (x / rx) * (x / rx) : (x === 0 ? 0 : Infinity);
  const qz = rz > 0 ? (z / rz) * (z / rz) : (z === 0 ? 0 : Infinity);
  const q = qx + qz;
  return q > 1 ? 1 / Math.sqrt(q) : 1;
}

/** Share of the wide shot in combat: 0 from the centre line down, 1 once `ramp` metres north of it. */
export function northBlend(playerZ: number, ramp: number): number {
  const k = Math.min(1, Math.max(0, -playerZ / ramp));
  return k * k * (3 - 2 * k);
}

export class ArenaCamera {
  readonly camera: THREE.PerspectiveCamera;
  /** Followed point interpolated at the last apply(), y = 0 (for Graphics.follow). */
  readonly renderFocus = new THREE.Vector3();
  private readonly params: ArenaCameraParams;
  private readonly rx: number;
  private readonly rz: number;
  private readonly sinP: number;
  private readonly cosP: number;
  private readonly tanHalfFov: number;
  private dist = 0;
  private zoomOut = 1; // narrow phone screens step back; 1 on a desktop
  private height = 0; // camera above the followed point
  private back = 0;   // camera south (+Z) of the followed point
  private fx = 0;     // followed point, this step
  private fz = 0;
  private pfx = 0;    // followed point, previous step
  private pfz = 0;
  private blend = 0;  // 0 combat framing, 1 overview
  private pblend = 0;

  constructor(camera: THREE.PerspectiveCamera, params: ArenaCameraParams, bounds: GroundEllipse) {
    if (!(params.pitchDeg > 0 && params.pitchDeg < 90)) throw new RangeError(`camera.pitchDeg out of (0, 90): ${params.pitchDeg}`);
    if (!(params.fovDeg > 0 && params.fovDeg < 180)) throw new RangeError(`camera.fovDeg out of (0, 180): ${params.fovDeg}`);
    if (!(params.near > 0 && params.far > params.near)) throw new RangeError(`camera near/far invalid: ${params.near}, ${params.far}`);
    if (!(params.distanceMin > 0 && params.distanceMax >= params.distanceMin)) {
      throw new RangeError(`camera distance range invalid: ${params.distanceMin}..${params.distanceMax}`);
    }
    this.camera = camera;
    this.params = params;
    this.rx = Math.max(0, bounds.halfX - params.edgeMargin);
    this.rz = Math.max(0, bounds.halfZ - params.edgeMargin);
    const p = params.pitchDeg * DEG;
    this.sinP = Math.sin(p);
    this.cosP = Math.cos(p);
    this.tanHalfFov = Math.tan((params.fovDeg * DEG) / 2);

    camera.fov = params.fovDeg;
    camera.near = params.near;
    camera.far = params.far;
    camera.updateProjectionMatrix();
    // The only orientation ever set: looking north (-Z), tilted down by the pitch.
    camera.quaternion.setFromAxisAngle(AXIS_X, -p);
    this.setDistance(params.distance);
    this.snap(0, 0);
  }

  /** Followed point of the current step (state.camera). */
  get x(): number { return this.fx; }
  get z(): number { return this.fz; }
  get distance(): number { return this.dist; }

  /** Option slider: clamped to [distanceMin, distanceMax]; the pose follows at once. */
  setDistance(d: number): void {
    const { distanceMin, distanceMax } = this.params;
    this.dist = Math.min(distanceMax, Math.max(distanceMin, Number.isFinite(d) ? d : this.params.distance));
    this.pose(this.fx, this.fz);
  }

  /** Multiplies every framing distance (at least 1): shows more width on a narrow screen. */
  setZoomOut(k: number): void {
    this.zoomOut = Number.isFinite(k) && k > 1 ? k : 1;
    this.pose(this.fx, this.fz);
  }

  /** Puts the followed point on (x, z) at once, no smoothing (new game, replay). */
  snap(x: number, z: number): void {
    const bz = z - (this.params.northBias ?? 0);
    const k = ellipseScale(x, bz, this.rx, this.rz);
    this.fx = this.pfx = x * k;
    this.fz = this.pfz = bz * k;
    this.renderFocus.set(this.fx, 0, this.fz);
    this.pose(this.fx, this.fz);
  }

  /**
   * One simulation step: follows the target plus a look-ahead toward the aim (factor, bounded),
   * inside the reduced ellipse, smoothed with 1 - exp(-followRate * dt). Updates the camera matrices.
   */
  step(targetX: number, targetZ: number, aimX: number, aimZ: number, dt: number, wide: boolean | number = 0): void {
    this.pfx = this.fx;
    this.pfz = this.fz;
    this.pblend = this.blend;
    const over = this.params.overview;
    if (over) this.blend += (Number(wide) - this.blend) * (1 - Math.exp(-over.rate * dt));
    const { lookAheadFactor, lookAheadMax, followRate } = this.params;
    let ax = (aimX - targetX) * lookAheadFactor;
    let az = (aimZ - targetZ) * lookAheadFactor;
    const len2 = ax * ax + az * az;
    if (len2 > lookAheadMax * lookAheadMax) {
      const s = lookAheadMax / Math.sqrt(len2);
      ax *= s;
      az *= s;
    }
    let gx = targetX + ax;
    let gz = targetZ + az - (this.params.northBias ?? 0);
    const k = ellipseScale(gx, gz, this.rx, this.rz);
    gx *= k;
    gz *= k;
    const t = 1 - Math.exp(-followRate * dt);
    this.fx += (gx - this.fx) * t;
    this.fz += (gz - this.fz) * t;
    this.pose(this.fx, this.fz);
  }

  /** Jumps to the wide shot or to the combat framing, no smoothing. */
  setWide(wide: boolean): void {
    this.blend = this.pblend = wide && this.params.overview ? 1 : 0;
    this.pose(this.fx, this.fz);
  }

  /** Render pose, interpolated between the last two steps (alpha from FixedLoop). */
  apply(alpha: number): void {
    const x = this.pfx + (this.fx - this.pfx) * alpha;
    const z = this.pfz + (this.fz - this.pfz) * alpha;
    this.renderFocus.set(x, 0, z);
    this.pose(x, z, this.pblend + (this.blend - this.pblend) * alpha);
  }

  /**
   * Ground point (y = 0) under the cursor given in NDC (-1..1, y up), from the simulated pose.
   * Writes into `out` and returns true; returns false (out untouched) if the ray misses the ground.
   */
  groundPoint(ndcX: number, ndcY: number, out: GroundPoint): boolean {
    this.frame(this.fx, this.fz, this.blend);
    // Ray in camera space: (ndcX * tan * aspect, ndcY * tan, -1), turned by -pitch around X.
    const cy = ndcY * this.tanHalfFov;
    const dx = ndcX * this.tanHalfFov * this.camera.aspect;
    const down = this.sinP - cy * this.cosP; // minus the world Y of the ray
    if (!(down > MIN_DOWN)) return false;
    const dz = -cy * this.sinP - this.cosP;
    const s = this.height / down;
    out.x = this.atX + s * dx;
    out.z = this.atZ + this.back + s * dz;
    return true;
  }

  private atX = 0;
  private atZ = 0;

  /** Ground point looked at and camera offsets for a followed point and an overview blend. */
  private frame(x: number, z: number, blend: number): void {
    const over = this.params.overview;
    const b = over ? blend : 0;
    const d = (over ? this.dist + (over.distance - this.dist) * b : this.dist) * this.zoomOut;
    this.atX = x * (1 - b);
    this.atZ = over ? z + (over.focusZ - z) * b : z;
    this.height = d * this.sinP;
    this.back = d * this.cosP;
  }

  private pose(x: number, z: number, blend = this.blend): void {
    this.frame(x, z, blend);
    this.camera.position.set(this.atX, this.height, this.atZ + this.back);
    this.camera.updateMatrixWorld();
  }
}
