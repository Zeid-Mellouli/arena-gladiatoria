// Helper for the painted decor files (ADR 006): one geometry per named object, restyled material.
import * as THREE from 'three';
import type { StylePreset } from '../engine/styles';

export interface Part { geo: THREE.BufferGeometry; map: THREE.Texture | null }

/** The file's meshes by object name, node transforms applied. */
export function parts(root: THREE.Object3D): Map<string, Part> {
  const out = new Map<string, Part>();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    out.set(m.name, { geo: m.geometry.clone().applyMatrix4(m.matrixWorld), map: (m.material as THREE.MeshStandardMaterial).map });
  });
  return out;
}

/** The painted material of the active style. lift: share of its own colour it also emits, for faces away from the sun. */
export function painted(style: StylePreset, map: THREE.Texture | null, lift = 0): THREE.Material {
  const mat = style.material('#ffffff', { rough: 0.85 }) as THREE.MeshStandardMaterial;
  mat.map = map;
  if (lift > 0 && map) {
    mat.emissive.set('#ffffff').multiplyScalar(lift);
    mat.emissiveMap = map;
  }
  return mat;
}
