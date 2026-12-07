// glTF/GLB loading with a cache, safe cloning (skinned meshes included) and a code-built fallback:
// a missing or broken file never crashes the game, it logs a warning and shows the fallback.
// Put models in assets/models/ and reference them with modelUrl('name.glb').
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';

const loader = new GLTFLoader();
const cache = new Map<string, Promise<GLTF>>();

/** URL of a file in assets/models, resolved by Vite at build time. */
export function modelUrl(file: string): string {
  return new URL(`../../assets/models/${file}`, import.meta.url).href;
}

export interface LoadedModel {
  root: THREE.Object3D;
  animations: THREE.AnimationClip[];
  fromFile: boolean;
}

export async function loadModel(url: string, fallback: () => THREE.Object3D): Promise<LoadedModel> {
  let p = cache.get(url);
  if (!p) {
    p = loader.loadAsync(url);
    cache.set(url, p);
  }
  try {
    const gltf = await p;
    const root = skeletonClone(gltf.scene);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
    });
    return { root, animations: gltf.animations, fromFile: true };
  } catch (err) {
    console.warn(`[assets] ${url} could not be loaded, using the fallback:`, err);
    cache.delete(url);
    return { root: fallback(), animations: [], fromFile: false };
  }
}

/** Frees GPU memory of a subtree that leaves the scene for good. */
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
      mat.dispose();
    }
  });
}

/** A tiling colour texture (sRGB, repeat). Resolves to null, with a warning, if the file fails. */
export async function loadTexture(url: string): Promise<THREE.Texture | null> {
  try {
    const tex = await new THREE.TextureLoader().loadAsync(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    return tex;
  } catch (err) {
    console.warn(`[assets] ${url} could not be loaded, using the fallback:`, err);
    return null;
  }
}
