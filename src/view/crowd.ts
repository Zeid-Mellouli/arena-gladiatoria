// The crowd on the tiers: one InstancedMesh (one draw call). Each instance has its own tunic, skin,
// hair and headgear. From the crowd's excitement the vertex shader makes them stand, raise their arms,
// jump and wave cloths (part of the same geometry), so a frame only writes two uniforms. Without spectator.glb the plain capsules stay.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { StylePreset } from '../engine/styles';

export interface Seat { x: number; y: number; z: number }
export interface CrowdView {
  /** time: simulation seconds; excitement 0..1. */
  update(time: number, excitement: number): void;
  /** Low quality: keeps only the two front tiers (seats come front tier first). */
  thin(): void;
}

const TUNICS = ['#efe6cf', '#c24a35', '#3f6fb0', '#8d9a3e', '#e0a93c', '#8a4f9e', '#3f9a8c', '#d9c49a'];
const SKINS = ['#f2c7a0', '#dba578', '#b87c50', '#8a5636', '#5e3a26'];
const HAIRS = ['#2a1a10', '#5a3418', '#a0662a', '#d9a94e', '#b9b2a8', '#111012'];
// Part ids of the vertex attribute, in the order the shader tests them.
const GROUPS = ['body', 'head', 'lap', 'armL', 'armR', 'cap', 'long', 'hat', 'cloth'];
const TINTS = ['tunic', 'skin', 'hair', 'none', 'cloth'];

/** Joins the file's objects (<group>_<tint>) into one geometry with `part` and `tint` attributes. */
function mergeParts(root: THREE.Object3D): { geo: THREE.BufferGeometry; map: THREE.Texture | null } | null {
  const list: THREE.BufferGeometry[] = [];
  let map: THREE.Texture | null = null;
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const [group, tint] = m.name.split('_');
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    const n = g.getAttribute('position').count;
    g.setAttribute('part', new THREE.BufferAttribute(new Float32Array(n).fill(GROUPS.indexOf(group)), 1));
    g.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(n).fill(TINTS.indexOf(tint)), 1));
    map ??= (m.material as THREE.MeshStandardMaterial).map;
    list.push(g);
  });
  const geo = list.length ? mergeGeometries(list) : null;
  return geo ? { geo: withCloth(geo), map } : null;
}

/** Adds the waved cloth (both faces) as one more part; its place and ripple come from the shader. */
function withCloth(body: THREE.BufferGeometry): THREE.BufferGeometry {
  const front = new THREE.PlaneGeometry(0.8, 0.55, 3, 1).translate(0.4, 0, 0).toNonIndexed();
  const back = front.clone();
  const flip = back.getAttribute('position') as THREE.BufferAttribute;
  const uv = back.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < flip.count; i += 3) { // swap two corners: the other winding
    const x = flip.getX(i + 1), y = flip.getY(i + 1);
    flip.setXYZ(i + 1, flip.getX(i + 2), flip.getY(i + 2), 0);
    flip.setXYZ(i + 2, x, y, 0);
    const u = uv.getX(i + 1), v = uv.getY(i + 1);
    uv.setXY(i + 1, uv.getX(i + 2), uv.getY(i + 2));
    uv.setXY(i + 2, u, v);
  }
  const cloth = mergeGeometries([front, back])!;
  // All its texels in one spot of the near-white skin tile.
  const part = body.getAttribute('part'), skinUv = body.getAttribute('uv');
  let arm = 0;
  while (arm < part.count - 1 && !(part.getX(arm) === GROUPS.indexOf('armL') && body.getAttribute('tint').getX(arm) === TINTS.indexOf('skin'))) arm++;
  const n = cloth.getAttribute('position').count;
  for (let i = 0; i < n; i++) cloth.getAttribute('uv').setXY(i, skinUv.getX(arm), skinUv.getY(arm));
  cloth.setAttribute('part', new THREE.BufferAttribute(new Float32Array(n).fill(GROUPS.indexOf('cloth')), 1));
  cloth.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(n).fill(TINTS.indexOf('cloth')), 1));
  const flat = body.index ? body.toNonIndexed() : body;
  return mergeGeometries([flat, cloth])!;
}

const HEAD = /* glsl */ `
attribute float part;
attribute float tint;
attribute vec3 aSkin;
attribute vec3 aHair;
attribute vec4 aLook; // headgear 0..3, waves a cloth 0/1, phase, excitement threshold
uniform float uTime;
uniform float uExcite;
// 0 seated and quiet, 1 on their feet and cheering.
float crowdCheer() { return smoothstep(aLook.w, aLook.w + 0.12, uExcite); }
// Arms swing up and out around the shoulder (z axis).
mat2 armTurn(float side) {
  float k = crowdCheer();
  float a = side * k * (2.55 + 0.45 * sin(uTime * 9.0 + aLook.z));
  return mat2(cos(a), sin(a), -sin(a), cos(a));
}
float armSide() { return abs(part - 3.0) < 0.5 ? 1.0 : abs(part - 4.0) < 0.5 ? -1.0 : 0.0; }
vec3 clothColor() {
  float r = fract(aLook.z * 7.31);
  return r < 0.4 ? vec3(0.95, 0.93, 0.85) : r < 0.7 ? vec3(0.8, 0.04, 0.02) : vec3(1.0, 0.6, 0.02);
}
`;

const MOVE = /* glsl */ `
float k = crowdCheer();
float side = armSide();
if (side != 0.0) {
  vec2 pivot = vec2(side * 0.28, 0.8);
  transformed.xy = armTurn(side) * (transformed.xy - pivot) + pivot;
}
if (abs(part - 2.0) < 0.5) {
  transformed.y *= 1.0 + 1.3 * k;
  transformed.z *= 1.0 - 0.45 * k;
} else if (abs(part - 8.0) < 0.5) {
  // Held in the left fist, rippling more toward its free end.
  vec2 hand = armTurn(1.0) * (vec2(0.4, 0.26) - vec2(0.28, 0.8)) + vec2(0.28, 0.8);
  float wave = sin(uTime * 10.0 + aLook.z - position.x * 8.0) * position.x;
  transformed = vec3(hand.x + position.x * 0.9, hand.y + 0.1 + position.y + wave * 0.35, 0.2 + wave * 0.3);
  transformed.y += 0.42 * k;
} else {
  transformed.y += 0.42 * k;
}
transformed.y += k * abs(sin(uTime * 6.5 + aLook.z)) * 0.32;
bool hidden = (abs(part - 5.0) < 0.5 && !(aLook.x > 0.5 && aLook.x < 2.5))
  || (abs(part - 6.0) < 0.5 && abs(aLook.x - 2.0) > 0.5)
  || (abs(part - 7.0) < 0.5 && aLook.x < 2.5)
  || (abs(part - 8.0) < 0.5 && (aLook.y < 0.5 || k < 0.5));
if (hidden) transformed = vec3(0.0, 0.8, 0.0); // collapsed: no area, nothing drawn
`;

function patch(mat: THREE.Material, uniforms: { uTime: { value: number }; uExcite: { value: number } }): void {
  const before = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${HEAD}`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        vColor.rgb = tint < 0.5 ? instanceColor.rgb : tint < 1.5 ? aSkin : tint < 2.5 ? aHair : tint < 3.5 ? vec3(1.0) : clothColor();`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        if (armSide() != 0.0) objectNormal.xy = armTurn(armSide()) * objectNormal.xy;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${MOVE}`);
    // Held back behind the fight: about 15 % darker on screen.
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\ndiffuseColor.rgb *= 0.7;');
    // The tiers turned to the camera face away from the sun: a little painted light of their own.
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.16;');
  };
  mat.customProgramCacheKey = () => 'crowd';
}

const pick = (list: THREE.Color[], r: number): THREE.Color => list[Math.floor(r * list.length)];

export function buildCrowd(
  scene: THREE.Scene, style: StylePreset, seats: readonly Seat[], model: THREE.Object3D | null, rng: () => number,
): CrowdView {
  const parts = model ? mergeParts(model) : null;
  if (!parts) return buildPlainCrowd(scene, style, seats, rng);
  const n = seats.length;
  const mat = style.material('#ffffff', { rough: 0.9 }) as THREE.MeshStandardMaterial;
  mat.map = parts.map;
  const uniforms = { uTime: { value: 0 }, uExcite: { value: 0 } };
  patch(mat, uniforms);
  const mesh = new THREE.InstancedMesh(parts.geo, mat, n);
  const skin = new Float32Array(n * 3), hair = new Float32Array(n * 3), look = new Float32Array(n * 4);
  const [tunics, skins, hairs] = [TUNICS, SKINS, HAIRS].map((l) => l.map((c) => new THREE.Color(c)));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  seats.forEach((s, i) => {
    q.setFromAxisAngle(up, Math.atan2(-s.x, -s.z) + (rng() - 0.5) * 0.5); // looking at the sand
    const size = 0.96 + rng() * 0.16;
    mesh.setMatrixAt(i, m4.compose(pos.set(s.x, s.y, s.z), q, scl.set(size, size, size)));
    mesh.setColorAt(i, pick(tunics, rng()));
    pick(skins, rng()).toArray(skin, i * 3);
    pick(hairs, rng()).toArray(hair, i * 3);
    // Quiet: all seated but about one in sixty. They rise between 45 % and 88 % of excitement, and one
    // in eight never does.
    const mood = rng();
    const rise = mood < 0.016 ? -1 : mood < 0.13 ? 2 : 0.45 + rng() * 0.43;
    look.set([Math.floor(rng() * 4), rng() < 0.4 ? 1 : 0, rng() * 6.28, rise], i * 4);
  });
  parts.geo.setAttribute('aSkin', new THREE.InstancedBufferAttribute(skin, 3));
  parts.geo.setAttribute('aHair', new THREE.InstancedBufferAttribute(hair, 3));
  parts.geo.setAttribute('aLook', new THREE.InstancedBufferAttribute(look, 4));
  mesh.receiveShadow = true;
  mesh.frustumCulled = false; // the ring surrounds the camera anyway
  scene.add(mesh);
  return {
    update(time, excitement) {
      uniforms.uTime.value = time;
      uniforms.uExcite.value = excitement;
    },
    thin() { mesh.count = Math.round((n * 2) / 3); },
  };
}

/** Fallback: capsules and heads. */
function buildPlainCrowd(scene: THREE.Scene, style: StylePreset, seats: readonly Seat[], rng: () => number): CrowdView {
  const body = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.25, 0.45, 3, 6), style.material('#ffffff'), seats.length);
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.19, 8, 6), style.material('#d9a982'), seats.length);
  const togas = TUNICS.map((c) => new THREE.Color(c));
  const m4 = new THREE.Matrix4();
  seats.forEach((s, i) => {
    body.setMatrixAt(i, m4.makeTranslation(s.x, s.y + 0.45, s.z));
    body.setColorAt(i, pick(togas, rng()));
    head.setMatrixAt(i, m4.makeTranslation(s.x, s.y + 1.05, s.z));
  });
  scene.add(body, head);
  return {
    update() { /* static */ },
    thin() { body.count = head.count = Math.round((seats.length * 2) / 3); },
  };
}
