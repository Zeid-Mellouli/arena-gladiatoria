// Art-style presets. One id per row of the studio's quality catalogue (see the
// startnewgameproject skill, references/styles.md). Gameplay code never creates materials
// directly: it asks the active style, so the whole game changes look from one config value.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export type StyleId =
  | 'realistic-pbr' | 'stylized-pbr' | 'toon' | 'hand-painted'
  | 'lowpoly' | 'ps1' | 'voxel' | 'flat' | 'chibi';

export interface MaterialOptions {
  rough?: number;
  metal?: number;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  /**
   * Multiplies the colour by the geometry's `color` attribute (COLOR_0 of a GLB, sand painted in
   * code). The colour argument is then usually white. Default false.
   */
  vertexColors?: boolean;
  /** 0 to 1. Below 1 the material is transparent and does not write depth. Default 1 (opaque). */
  opacity?: number;
}

export interface StylePreset {
  id: StyleId;
  label: string;
  exposure: number;
  envIntensity: number;
  sky: { top: string; bottom: string };
  fog: { near: number; far: number };
  sun: { color: string; intensity: number };
  hemi: { sky: string; ground: string; intensity: number };
  bloom: { strength: number; radius: number; threshold: number } | null;
  /** Multiplies the device pixel ratio (PS1 renders at low resolution on purpose). */
  pixelScale: number;
  antialias: boolean;
  outline: { color: string; thickness: number } | null;
  material(color: THREE.ColorRepresentation, o?: MaterialOptions): THREE.Material;
}

function ramp(levels: number[]): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array(levels), levels.length, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const TOON_RAMP = ramp([90, 170, 255]);
const CHIBI_RAMP = ramp([140, 200, 235, 255]);

function ps1Snap(mat: THREE.Material): THREE.Material {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec2 ps1Res = vec2(320.0, 240.0);
      gl_Position.xy = floor(gl_Position.xy / gl_Position.w * ps1Res) / ps1Res * gl_Position.w;`,
    );
  };
  return mat;
}

/** Parameters shared by the 3 factories: emission, vertex colours, opacity (TECH §7 n° 4). */
function surface(o: MaterialOptions): {
  emissive: THREE.ColorRepresentation; emissiveIntensity: number;
  vertexColors: boolean; opacity: number; transparent: boolean; depthWrite: boolean;
} {
  const opacity = THREE.MathUtils.clamp(o.opacity ?? 1, 0, 1);
  const transparent = opacity < 1;
  return {
    emissive: o.emissive ?? 0x000000, emissiveIntensity: o.emissiveIntensity ?? 1,
    vertexColors: o.vertexColors ?? false, opacity, transparent, depthWrite: !transparent,
  };
}

const std = (color: THREE.ColorRepresentation, o: MaterialOptions, rough: number, flat = false): THREE.Material =>
  new THREE.MeshStandardMaterial({
    color, roughness: o.rough ?? rough, metalness: o.metal ?? 0, flatShading: flat, ...surface(o),
  });

const toon = (color: THREE.ColorRepresentation, o: MaterialOptions, gradientMap: THREE.Texture): THREE.Material =>
  new THREE.MeshToonMaterial({ color, gradientMap, ...surface(o) });

const lambert = (color: THREE.ColorRepresentation, o: MaterialOptions, flat: boolean): THREE.Material =>
  new THREE.MeshLambertMaterial({ color, flatShading: flat, ...surface(o) });

export const STYLES: Record<StyleId, StylePreset> = {
  'realistic-pbr': {
    id: 'realistic-pbr', label: 'Réaliste (PBR)', exposure: 0.85, envIntensity: 0.3,
    sky: { top: '#5f8fd6', bottom: '#cfd9e3' }, fog: { near: 40, far: 180 },
    sun: { color: '#fff1dc', intensity: 2.2 }, hemi: { sky: '#bcd2ff', ground: '#6b5a48', intensity: 0.25 },
    bloom: { strength: 0.15, radius: 0.4, threshold: 1.1 }, pixelScale: 1, antialias: true, outline: null,
    material: (c, o = {}) => std(c, o, 0.55),
  },
  'stylized-pbr': {
    id: 'stylized-pbr', label: 'Stylized PBR', exposure: 0.95, envIntensity: 0.3,
    sky: { top: '#3f86e8', bottom: '#bfe3ff' }, fog: { near: 35, far: 150 },
    sun: { color: '#ffe8c4', intensity: 2.4 }, hemi: { sky: '#a8d0ff', ground: '#7a6a4f', intensity: 0.35 },
    bloom: { strength: 0.25, radius: 0.5, threshold: 1.1 }, pixelScale: 1, antialias: true, outline: null,
    material: (c, o = {}) => std(c, o, 0.7),
  },
  toon: {
    id: 'toon', label: 'Cel-shading / Toon', exposure: 1.0, envIntensity: 0,
    sky: { top: '#4aa3ff', bottom: '#d9f1ff' }, fog: { near: 40, far: 160 },
    sun: { color: '#ffffff', intensity: 2.6 }, hemi: { sky: '#ffffff', ground: '#8899aa', intensity: 0.9 },
    bloom: { strength: 0.2, radius: 0.4, threshold: 0.92 }, pixelScale: 1, antialias: true,
    outline: { color: '#1a1a24', thickness: 0.035 },
    material: (c, o = {}) => toon(c, o, TOON_RAMP),
  },
  'hand-painted': {
    id: 'hand-painted', label: 'Peint main (textures fournies)', exposure: 1.0, envIntensity: 0,
    sky: { top: '#6fa8dc', bottom: '#f3e5c8' }, fog: { near: 30, far: 140 },
    sun: { color: '#fff4e0', intensity: 1.6 }, hemi: { sky: '#fff3dd', ground: '#7d6b55', intensity: 1.2 },
    bloom: null, pixelScale: 1, antialias: true, outline: null,
    material: (c, o = {}) => lambert(c, o, false),
  },
  lowpoly: {
    id: 'lowpoly', label: 'Low-poly moderne', exposure: 0.95, envIntensity: 0.2,
    sky: { top: '#ff9a62', bottom: '#ffe2b8' }, fog: { near: 25, far: 120 },
    sun: { color: '#ffd7a8', intensity: 2.3 }, hemi: { sky: '#ffd9b3', ground: '#5d4a6b', intensity: 0.5 },
    bloom: { strength: 0.3, radius: 0.6, threshold: 1.0 }, pixelScale: 1, antialias: true, outline: null,
    material: (c, o = {}) => std(c, o, 0.9, true),
  },
  ps1: {
    id: 'ps1', label: 'Rétro PS1', exposure: 1.0, envIntensity: 0,
    sky: { top: '#1d1830', bottom: '#5a4b6e' }, fog: { near: 8, far: 45 },
    sun: { color: '#e8d8ff', intensity: 1.6 }, hemi: { sky: '#8c7fb0', ground: '#2a2233', intensity: 1.0 },
    bloom: null, pixelScale: 0.35, antialias: false, outline: null,
    material: (c, o = {}) => ps1Snap(lambert(c, o, true)),
  },
  voxel: {
    id: 'voxel', label: 'Voxel', exposure: 1.0, envIntensity: 0.2,
    sky: { top: '#5fb4ff', bottom: '#e6f6ff' }, fog: { near: 40, far: 160 },
    sun: { color: '#ffffff', intensity: 2.8 }, hemi: { sky: '#dff1ff', ground: '#6a5a40', intensity: 0.9 },
    bloom: null, pixelScale: 1, antialias: true, outline: null,
    material: (c, o = {}) => lambert(c, o, true),
  },
  flat: {
    id: 'flat', label: 'Flat / Vector', exposure: 1.0, envIntensity: 0,
    sky: { top: '#f6c1a7', bottom: '#fbe9dc' }, fog: { near: 40, far: 140 },
    sun: { color: '#ffffff', intensity: 2.2 }, hemi: { sky: '#ffffff', ground: '#c9b2c8', intensity: 1.3 },
    bloom: null, pixelScale: 1, antialias: true, outline: null,
    material: (c, o = {}) => lambert(c, o, true),
  },
  chibi: {
    id: 'chibi', label: 'Chibi / Cute', exposure: 1.0, envIntensity: 0,
    sky: { top: '#9fd3ff', bottom: '#fff0f6' }, fog: { near: 40, far: 150 },
    sun: { color: '#fffaf0', intensity: 2.2 }, hemi: { sky: '#fff6fb', ground: '#b7a3c9', intensity: 1.2 },
    bloom: { strength: 0.2, radius: 0.5, threshold: 0.9 }, pixelScale: 1, antialias: true,
    outline: { color: '#4a3a5a', thickness: 0.03 },
    material: (c, o = {}) => toon(c, o, CHIBI_RAMP),
  },
};

export function getStyle(id: string): StylePreset {
  return (STYLES as Record<string, StylePreset>)[id] ?? STYLES.toon;
}

const outlineCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/**
 * Inverted-hull outline for static meshes: a back-face copy pushed out along smoothed normals.
 * For skinned characters use a post-process outline instead (the hull does not follow bones).
 */
export function addOutline(mesh: THREE.Mesh, style: StylePreset): void {
  if (!style.outline || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
  let geo = outlineCache.get(mesh.geometry);
  if (!geo) {
    const g = mesh.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
    geo = mergeVertices(g);
    geo.computeVertexNormals();
    outlineCache.set(mesh.geometry, geo);
  }
  const thickness = style.outline.thickness;
  const mat = new THREE.MeshBasicMaterial({ color: style.outline.color, side: THREE.BackSide });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      transformed += normal * ${thickness.toFixed(4)};`,
    );
  };
  const hull = new THREE.Mesh(geo, mat);
  hull.name = `${mesh.name || 'mesh'}__outline`;
  hull.castShadow = false;
  hull.receiveShadow = false;
  mesh.add(hull);
}

const PBR_STYLES: StyleId[] = ['realistic-pbr', 'stylized-pbr'];

/**
 * Makes a loaded glTF model (Blender export, CC0 pack...) match the active style: its PBR
 * materials are rebuilt with style.material() (colour, texture, emission, vertex colours and
 * opacity kept) and static meshes get the style's outline. PBR styles keep the original
 * materials. Vertex colours live in the geometry (COLOR_0, and the veteran COLOR_1 swapped in by
 * src/view/models.ts, ADR 004): copying `vertexColors` is all the engine has to do for them.
 */
export function restyleModel(root: THREE.Object3D, style: StylePreset): void {
  if (PBR_STYLES.includes(style.id)) return;
  const done = new Map<THREE.Material, THREE.Material>();
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  for (const m of meshes) {
    const convert = (src: THREE.Material): THREE.Material => {
      const cached = done.get(src);
      if (cached) return cached;
      const s = src as THREE.MeshStandardMaterial;
      const next = style.material(s.color ?? '#ffffff', {
        rough: s.roughness, metal: s.metalness, emissive: s.emissive, emissiveIntensity: s.emissiveIntensity,
        vertexColors: src.vertexColors, opacity: src.opacity,
      });
      // Same blending as the source (glTF OPAQUE ignores its alpha, BLEND does not write depth).
      next.transparent = src.transparent;
      next.depthWrite = src.depthWrite;
      if (s.map && 'map' in next) (next as THREE.MeshStandardMaterial).map = s.map;
      next.name = src.name;
      done.set(src, next);
      return next;
    };
    m.material = Array.isArray(m.material) ? m.material.map(convert) : convert(m.material);
    addOutline(m, style);
  }
}
