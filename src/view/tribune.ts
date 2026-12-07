// The imperial box over the north gate (art/blender/tribune.py).
import * as THREE from 'three';
import type { StylePreset } from '../engine/styles';
import { painted, parts } from './decor';

/**
 * The box as a frame to project in tests and to aim a camera at: centre, size in metres. Seen by the
 * wide shot (camera.overview), all of it is on screen below the top 8 %.
 */
export const IMPERIAL_BOX = { x: 0, y: 3.55, z: -11.1, width: 9.3, height: 2.4, top: 4.78, originZ: -11 } as const;

/** false: the file is missing, the caller builds the plain tribune. */
export function buildImperialBox(scene: THREE.Scene, style: StylePreset, model: THREE.Object3D | null): boolean {
  if (!model) return false;
  for (const { geo, map } of parts(model).values()) {
    const mesh = new THREE.Mesh(geo, painted(style, map, 0.22));
    mesh.name = 'imperial-box';
    mesh.position.set(IMPERIAL_BOX.x, 0, IMPERIAL_BOX.originZ);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
  return true;
}
