// The primitive figure (gladiator or enemy), used when a model file is missing.
import * as THREE from 'three';
import { addOutline, type StylePreset } from '../engine/styles';
import type { FoeModel } from './foe';

export interface Figure {
  root: THREE.Group;      // position and heading
  body: THREE.Group;      // lean, roll, fall
  weapon: THREE.Group;    // pivot at the right hand
  shield: THREE.Object3D | null;
  glint: THREE.Mesh;      // orange wind-up flash
  flash: THREE.Mesh;      // white hit flash
  ring: THREE.Mesh;       // ground marker
  model: FoeModel | null; // enemies only: the GLB replacing the primitive body
}

export interface Look { skin: string; cloth: string; metal: string; ring: string; trident: boolean; scale: number; tower?: boolean }

export function buildFigure(style: StylePreset, look: Look): Figure {
  const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D): void => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    addOutline(m, style);
    parent.add(m);
  };
  const skin = style.material(look.skin);
  const cloth = style.material(look.cloth);
  const metal = style.material(look.metal, { rough: 0.35, metal: 0.65 });
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  for (const side of [-1, 1]) part(new THREE.CylinderGeometry(0.11, 0.09, 0.65, 8), skin, side * 0.17, 0.33, 0, body);
  part(new THREE.CylinderGeometry(0.3, 0.36, 0.35, 12), cloth, 0, 0.75, 0, body);
  part(new THREE.CapsuleGeometry(0.28, 0.3, 4, 12), look.trident ? skin : cloth, 0, 1.12, 0, body);
  part(new THREE.SphereGeometry(0.23, 14, 10), skin, 0, 1.6, 0, body);
  part(new THREE.SphereGeometry(0.26, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), metal, 0, 1.64, 0, body);
  part(new THREE.BoxGeometry(0.08, 0.2, 0.45), cloth, 0, 1.93, -0.03, body);
  const weapon = new THREE.Group();
  weapon.position.set(-0.42, 1.05, 0.05);
  body.add(weapon);
  const blade = style.material('#e8e8ee', { rough: 0.25, metal: 0.8 });
  let shield: THREE.Object3D | null = null;
  if (look.trident) {
    part(new THREE.CylinderGeometry(0.035, 0.035, 1.9, 8).rotateX(Math.PI / 2), style.material('#6b4a2c'), 0, 0, 0.4, weapon);
    part(new THREE.BoxGeometry(0.36, 0.06, 0.06), metal, 0, 0, 1.35, weapon);
    for (const side of [-1, 0, 1]) part(new THREE.ConeGeometry(0.045, 0.34, 6).rotateX(Math.PI / 2), blade, side * 0.16, 0, 1.52, weapon);
    part(new THREE.IcosahedronGeometry(0.2, 0), style.material('#7d745c', { rough: 1 }), 0.45, 0.95, 0.1, body);
  } else {
    part(new THREE.BoxGeometry(0.1, 0.04, 0.95), blade, 0, 0, 0.55, weapon);
    part(new THREE.BoxGeometry(0.3, 0.07, 0.07), metal, 0, 0, 0.09, weapon);
    const sh = new THREE.Group();
    part(new THREE.BoxGeometry(look.tower ? 0.8 : 0.6, look.tower ? 1.1 : 0.78, 0.09), style.material(look.tower ? '#8a6a2a' : '#a8322a'), 0, 0, 0, sh);
    part(new THREE.SphereGeometry(0.12, 10, 8), metal, 0, 0, 0.06, sh);
    body.add(sh);
    shield = sh;
  }
  const glint = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), style.material('#000000', { emissive: '#ff7a1a', emissiveIntensity: 2 }));
  glint.position.set(0, 0, 1.75);
  weapon.add(glint);
  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 8), style.material('#000000', { emissive: '#ffffff', opacity: 0.4 }));
  flash.position.y = 1.05;
  body.add(flash);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 32).rotateX(-Math.PI / 2), style.material('#000000', { emissive: look.ring, emissiveIntensity: 0.9 }));
  ring.position.y = 0.03;
  root.add(ring);
  root.scale.setScalar(look.scale);
  glint.visible = flash.visible = false;
  return { root, body, weapon, shield, glint, flash, ring, model: null };
}

export function rest(f: Figure): void {
  f.body.rotation.set(0, 0, 0);
  f.body.position.set(0, 0, 0);
  f.weapon.rotation.set(0, 0, 0);
  f.weapon.position.set(-0.42, 1.05, 0.05);
}

