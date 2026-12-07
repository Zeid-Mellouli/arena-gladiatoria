// The painted arena wall (art/blender/wall.py): instanced stone bays inside and behind the stands,
// banners, torches. Flames and their glow are one Points object animated in its shader: no light is
// added and a frame only writes one uniform.
import * as THREE from 'three';
import type { StylePreset } from '../engine/styles';
import { painted, parts } from './decor';

export interface WallView {
  /** seconds, any clock that moves. */
  update(time: number): void;
}

/** One bay along the ellipse: centre, yaw of its front (toward the sand) and length. */
interface Bay { x: number; z: number; yaw: number; length: number; first: boolean }

const BAY = 2.4;

/** Cuts an ellipse into bays of about 2.4 m, leaving out the blocked stretches (gates). */
function bays(rx: number, rz: number, blocked: (x: number, z: number) => boolean): Bay[] {
  const N = 2400;
  const at = (i: number): [number, number] => {
    const a = (i / N) * Math.PI * 2;
    return [Math.cos(a) * rx, Math.sin(a) * rz];
  };
  // Start inside a blocked stretch (or anywhere) so no free run wraps around.
  let start = 0;
  while (start < N && !blocked(...at(start))) start++;
  if (start === N) start = 0;
  const out: Bay[] = [];
  let run: [number, number][] = [];
  const flush = (): void => {
    const lengths = [0];
    for (let i = 1; i < run.length; i++) lengths.push(lengths[i - 1] + Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]));
    const total = lengths[lengths.length - 1] ?? 0;
    const count = Math.round(total / BAY) || (total > 0.5 ? 1 : 0);
    let j = 0, from = run[0];
    for (let k = 1; k <= count; k++) {
      while (j < run.length - 1 && lengths[j] < (total * k) / count - 1e-6) j++;
      const to = run[j];
      const dx = to[0] - from[0], dz = to[1] - from[1];
      // The ellipse runs from +X toward +Z: the inside is at the left of the travel direction.
      out.push({ x: (from[0] + to[0]) / 2, z: (from[1] + to[1]) / 2, yaw: Math.atan2(-dz, dx), length: Math.hypot(dx, dz), first: k === 1 });
      from = to;
    }
    run = [];
  };
  for (let i = 0; i <= N; i++) {
    const p = at(start + i);
    if (blocked(...p)) { if (run.length > 1) flush(); else run = []; } else run.push(p);
  }
  if (run.length > 1) flush();
  return out;
}

const FLAME_VERTEX = /* glsl */ `
attribute float seed;
attribute float glow;
uniform float uTime;
uniform float uHeight;
varying float vLife;
varying float vGlow;
void main() {
  vGlow = glow;
  vec3 p = position;
  float life = fract(uTime * 1.5 + seed);
  float size;
  if (glow > 0.5) {
    vLife = 0.0;
    size = 1.5 + 0.12 * sin(uTime * 11.0 + seed * 40.0);
  } else {
    vLife = life;
    p.x += sin(seed * 60.0 + uTime * 7.0) * 0.07 * life;
    p.z += cos(seed * 90.0 + uTime * 5.0) * 0.07 * life;
    p.y += life * 0.7;
    size = 0.42 * (1.0 - life * 0.65);
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = size * uHeight * 0.5 * projectionMatrix[1][1] / -mv.z;
}`;

const FLAME_FRAGMENT = /* glsl */ `
varying float vLife;
varying float vGlow;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = max(0.0, 1.0 - d);
  if (vGlow > 0.5) {
    gl_FragColor = vec4(vec3(1.0, 0.5, 0.16) * a * a * 0.22, 1.0);
  } else {
    vec3 c = mix(vec3(1.0, 0.62, 0.12), vec3(0.8, 0.1, 0.01), vLife);
    gl_FragColor = vec4(c * smoothstep(0.0, 0.6, a) * (1.0 - vLife) * 0.65, 1.0);
  }
  #include <colorspace_fragment>
}`;

const PER_TORCH = 9;

function flames(scene: THREE.Scene, torches: readonly THREE.Vector3[]): (time: number) => void {
  const n = torches.length * (PER_TORCH + 1);
  const position = new Float32Array(n * 3), seed = new Float32Array(n), glow = new Float32Array(n);
  let i = 0;
  torches.forEach((t, k) => {
    for (let j = 0; j <= PER_TORCH; j++, i++) {
      t.toArray(position, i * 3);
      seed[i] = (j / PER_TORCH + k * 0.37) % 1; // cosmetic only
      glow[i] = j === PER_TORCH ? 1 : 0;
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  geo.setAttribute('glow', new THREE.BufferAttribute(glow, 1));
  const uniforms = { uTime: { value: 0 }, uHeight: { value: 720 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: FLAME_VERTEX, fragmentShader: FLAME_FRAGMENT,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.name = 'torch-flames';
  points.frustumCulled = false;
  const size = new THREE.Vector2();
  points.onBeforeRender = (renderer) => {
    const target = renderer.getRenderTarget();
    uniforms.uHeight.value = target ? target.height : renderer.getDrawingBufferSize(size).y;
  };
  scene.add(points);
  return (time) => { uniforms.uTime.value = time; };
}

export interface WallPlan {
  /** Half axes of the middle of the inner wall. */
  rx: number;
  rz: number;
  /** Inner wall stretches left open. */
  open(x: number, z: number): boolean;
  /** No torch or banner there (under the imperial box). */
  bare(x: number, z: number): boolean;
  /** Distance of the outer wall behind the stands, and its height factor. */
  outerGrow: number;
  outerScale: number;
}

/** null: the file is missing, the caller builds the plain wall. */
export function buildWall(scene: THREE.Scene, style: StylePreset, model: THREE.Object3D | null, plan: WallPlan): WallView | null {
  if (!model) return null;
  const files = parts(model);
  const wall = files.get('wall'), torch = files.get('torch'), banner = files.get('banner');
  if (!wall || !torch || !banner) return null;
  const inner = bays(plan.rx, plan.rz, plan.open);
  const outer = bays(plan.rx + plan.outerGrow, plan.rz + plan.outerGrow, () => false);

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  /** A point of a bay's own space (x along the wall, z toward the sand), in the world. */
  const local = (b: Bay, x: number, y: number, z: number): THREE.Vector3 => {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
    return new THREE.Vector3(b.x + x * c + z * s, y, b.z - x * s + z * c);
  };
  const instances = (name: string, part: typeof wall, list: { p: THREE.Vector3; yaw: number; sx: number; sy: number }[], lift: number): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(part.geo, painted(style, part.map, lift), list.length);
    mesh.name = name;
    list.forEach((it, i) => mesh.setMatrixAt(i, m4.compose(pos.copy(it.p), q.setFromAxisAngle(up, it.yaw), scl.set(it.sx, it.sy, 1))));
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
    return mesh;
  };

  const bayItem = (b: Bay, sy: number): { p: THREE.Vector3; yaw: number; sx: number; sy: number } =>
    ({ p: new THREE.Vector3(b.x, 0, b.z), yaw: b.yaw, sx: (b.length + 0.03) / BAY, sy });
  instances('wall', wall, inner.map((b) => bayItem(b, 1)), 0.14).castShadow = true;
  instances('wall-outer', wall, outer.map((b) => bayItem(b, plan.outerScale)), 0.1);

  const torches: THREE.Vector3[] = [], torchItems: { p: THREE.Vector3; yaw: number; sx: number; sy: number }[] = [];
  const banners: typeof torchItems = [];
  inner.forEach((b, i) => {
    if (plan.bare(b.x, b.z)) return;
    if (i % 2 === 0) banners.push({ p: local(b, 0, 2.0, 0.24), yaw: b.yaw, sx: 1, sy: 1 });
    // A torch on the pilaster between two bays, every other one.
    if (i % 2 === 1 || b.first) {
      const edge = -b.length / 2 + (b.first ? 0.25 : 0);
      torchItems.push({ p: local(b, edge, 1.75, 0.6), yaw: b.yaw, sx: 1, sy: 1 });
      torches.push(local(b, edge, 2.18, 0.87));
    }
  });
  instances('torches', torch, torchItems, 0.15);
  instances('banners', banner, banners, 0.25);
  return { update: flames(scene, torches) };
}
