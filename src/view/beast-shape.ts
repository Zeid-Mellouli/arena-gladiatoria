// Code-built beasts, shown when a model file fails to load: same size and front (+Z), no clips.
import * as THREE from 'three';
import config from '../../data/config.json';
import type { StylePreset } from '../engine/styles';
import type { BeastKind } from '../../shared/sim/vote';

export function beastShape(style: StylePreset, kind: BeastKind): THREE.Object3D {
  const look = config.beastView.kinds[kind];
  const [width, height, length] = look.shape;
  const coat = style.material(look.coat);
  const dark = style.material(look.accent);
  const root = new THREE.Group();
  root.name = 'beast-fallback';
  const box = (mat: THREE.Material, w: number, h: number, l: number, x: number, y: number, z: number): void => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
  };
  const leg = height * 0.42;
  box(coat, width, height * 0.45, length, 0, leg + height * 0.22, 0);
  for (const x of [-1, 1]) for (const z of [-1, 1]) box(coat, width * 0.26, leg, width * 0.3, x * width * 0.32, leg / 2, z * length * 0.36);
  const head = width * 0.75;
  box(dark, head * 1.25, head * 1.2, head * 0.5, 0, height * 0.78, length * 0.5);
  box(coat, head, head * 0.9, head * 0.8, 0, height * 0.76, length * 0.5 + head * 0.4);
  if (kind === 'elephant') {
    box(coat, head * 0.25, height * 0.5, head * 0.25, 0, height * 0.45, length * 0.5 + head * 0.9);
    for (const x of [-1, 1]) box(dark, head * 0.7, head, 0.08, x * head * 0.85, height * 0.8, length * 0.5);
  } else {
    box(dark, width * 0.14, width * 0.14, length * 0.45, 0, height * 0.7, -length * 0.65);
  }
  if (kind === 'tiger') for (const z of [-0.28, 0, 0.28]) box(dark, width * 1.02, height * 0.46, length * 0.08, 0, leg + height * 0.22, z * length);
  return root;
}
