// The four marble columns (art/blender/column.py): base, shaft stretched to the column's height and
// capital, instanced, plus a soft contact shadow that plants them on the sand.
import * as THREE from 'three';
import type { StylePreset } from '../engine/styles';
import { ARENA } from '../../shared/sim/data';
import { painted, parts } from './decor';

const BASE = 0.26, CAPITAL = 0.3;
/** The model is made for this collision radius. */
const RADIUS = 0.4;

function contactTexture(): THREE.DataTexture {
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x - n / 2 + 0.5, y - n / 2 + 0.5) / (n / 2);
      data.set([48, 24, 8, Math.round(190 * Math.min(1, Math.max(0, (1 - d) / 0.45)))], (y * n + x) * 4);
    }
  }
  const tex = new THREE.DataTexture(data, n, n);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** false: the file is missing, the caller builds the plain columns. */
export function buildColumns(scene: THREE.Scene, style: StylePreset, model: THREE.Object3D | null): boolean {
  if (!model) return false;
  const files = parts(model);
  const names = ['base', 'shaft', 'capital'] as const;
  if (names.some((n) => !files.has(n))) return false;
  const columns = ARENA.columns;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  for (const name of names) {
    const part = files.get(name)!;
    const mesh = new THREE.InstancedMesh(part.geo, painted(style, part.map, 0.08), columns.length);
    mesh.name = `column-${name}`;
    columns.forEach((c, i) => {
      const wide = c.radius / RADIUS;
      const y = name === 'base' ? 0 : name === 'shaft' ? BASE : c.height - CAPITAL;
      const tall = name === 'shaft' ? c.height - BASE - CAPITAL : 1;
      mesh.setMatrixAt(i, m4.compose(pos.set(c.x, y, c.z), q, scl.set(wide, tall, wide)));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
  const shade = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: contactTexture(), transparent: true, depthWrite: false }), columns.length);
  shade.name = 'column-contact';
  columns.forEach((c, i) => shade.setMatrixAt(i, m4.compose(pos.set(c.x, 0.012, c.z), q, scl.setScalar(c.radius * 2.1))));
  shade.computeBoundingSphere();
  scene.add(shade);
  return true;
}
