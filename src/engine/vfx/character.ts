// Character readability effects (ADR 006): blue rim light and white hit flash added to a model's
// materials, an outline that follows the skeleton, and the glowing ring on the ground.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { StylePreset } from '../styles';

export interface CharacterFx {
  /** 0 to 1: whitens the whole character (hit feedback). */
  readonly flash: { value: number };
}

export interface CharacterLook {
  rimColor: string;
  rimStrength: number;
  rimPower: number;
  /** Share of the painted colour added as light, so the character stands out from the ground. */
  lift: number;
  outlineColor: string;
  /** m */
  outlineWidth: number;
}

/** Inverted hull bound to the same skeleton, so it follows every bone. */
function outline(mesh: THREE.SkinnedMesh, look: CharacterLook): THREE.SkinnedMesh {
  const source = mesh.geometry.clone();
  for (const name of Object.keys(source.attributes)) {
    if (name !== 'position' && name !== 'skinIndex' && name !== 'skinWeight') source.deleteAttribute(name);
  }
  const geo = mergeVertices(source);
  source.dispose();
  geo.computeVertexNormals();
  const mat = new THREE.MeshBasicMaterial({ color: look.outlineColor, side: THREE.BackSide });
  // MeshBasicMaterial has no normal in its vertex shader: read the attribute before skinning.
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      transformed += normalize(normal) * ${look.outlineWidth.toFixed(4)};`,
    );
  };
  mat.customProgramCacheKey = () => `outline-${look.outlineWidth}`;
  const hull = new THREE.SkinnedMesh(geo, mat);
  hull.name = `${mesh.name}__outline`;
  hull.position.copy(mesh.position);
  hull.quaternion.copy(mesh.quaternion);
  hull.scale.copy(mesh.scale);
  hull.bind(mesh.skeleton, mesh.bindMatrix);
  hull.frustumCulled = false;
  return hull;
}

/** Adds rim, flash and outline to every skinned mesh of a loaded model. */
export function dressCharacter(root: THREE.Object3D, look: CharacterLook): CharacterFx {
  const flash = { value: 0 };
  const rim = { value: new THREE.Color(look.rimColor) };
  const meshes: THREE.SkinnedMesh[] = [];
  root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
  const done = new Set<THREE.Material>();
  for (const mesh of meshes) {
    // Animated limbs leave the bind pose's bounds.
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (done.has(mat)) continue;
      done.add(mat);
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.rimColor = rim;
        shader.uniforms.hitFlash = flash;
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec3 rimColor;\nuniform float hitFlash;')
          .replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
            float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), ${look.rimPower.toFixed(3)});
            totalEmissiveRadiance += rimColor * rim * ${look.rimStrength.toFixed(3)}
              + diffuseColor.rgb * ${look.lift.toFixed(3)} + vec3(hitFlash);`,
          );
      };
      mat.customProgramCacheKey = () => `character-${look.rimPower}-${look.rimStrength}-${look.lift}`;
      mat.needsUpdate = true;
    }
    mesh.parent!.add(outline(mesh, look));
  }
  return { flash };
}

/** Soft radial profile of a ring: bright line at 70 % of the half side, faint glow inside and out. */
function ringTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
      const line = Math.exp(-(((r - 0.7) / 0.055) ** 2));
      const glow = 0.45 * Math.exp(-(((r - 0.7) / 0.2) ** 2));
      const v = r >= 1 ? 0 : Math.round(Math.min(1, line + glow) * 255);
      data.set([v, v, v, 255], (y * size + x) * 4);
    }
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Glowing ground ring; `radius` is the radius of its bright line in m. */
export function glowRing(style: StylePreset, color: string, radius: number): THREE.Mesh {
  const side = (radius / 0.7) * 2;
  const mat = style.material('#000000', { emissive: color, emissiveIntensity: 1.15, opacity: 0.99 }) as THREE.MeshStandardMaterial;
  mat.alphaMap = ringTexture();
  mat.fog = false;
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(side, side).rotateX(-Math.PI / 2), mat);
  ring.position.y = 0.035;
  return ring;
}
