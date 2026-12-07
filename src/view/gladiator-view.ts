// One gladiator on screen: model (or primitive figure), ground ring, swing, special and net.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { LoadedModel } from '../engine/assets';
import type { StylePreset } from '../engine/styles';
import { glowRing } from '../engine/vfx/character';
import { HeroModel } from './hero';
import { buildFigure, rest, type Figure, type Look } from './figure';
import { CLASSES, type ClassDef, type ClassId } from '../../shared/sim/weapons';
import type { Player } from '../../shared/sim/state';

const HERO: Look = { skin: '#c98d62', cloth: '#2457a8', metal: '#c9a13e', ring: '#4aa8ff', trident: false, scale: 1.15 };

export interface ViewOptions {
  /** The classes this gladiator may wear. */
  classes: readonly ClassId[];
  /** One ring colour whatever the class (a player's colour). */
  ring?: string;
  /** Its own copy of the model files, so several gladiators can wear the same one. */
  copy?: boolean;
}

/** An independent copy: own skeleton and own materials (rim and hit flash are per character). */
function copyOf(art: LoadedModel): LoadedModel {
  const root = cloneSkinned(art.root) as LoadedModel['root'];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => m.clone()) : mesh.material.clone();
  });
  return { ...art, root };
}

function backing(style: StylePreset): THREE.Mesh {
  const band = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.74, 40).rotateX(-Math.PI / 2), style.material('#140b06', { opacity: 0.6 }));
  band.position.y = -0.01;
  return band;
}

/** Flat shape of a class's strike, from the gladiator's feet toward +Z. */
function swingGeometry(def: ClassDef): THREE.BufferGeometry {
  const { shape, range, width, arcDeg } = def.weapon;
  if (shape === 'thrust') return new THREE.PlaneGeometry(width! * 0.5, range - 0.8).rotateX(-Math.PI / 2).translate(0, 0, (range + 0.8) / 2);
  const half = (arcDeg! * Math.PI) / 360;
  // After rotateX(-90°), the ring angle -90° points to +Z (the models' front).
  return new THREE.RingGeometry(0.8, range, 24, 1, -Math.PI / 2 - half, half * 2).rotateX(-Math.PI / 2);
}

export class GladiatorView {
  private readonly figure: Figure;
  /** Model of the current class. null: the primitive gladiator is shown and posed instead. */
  private model: HeroModel | null = null;
  private readonly models = new Map<ClassId, HeroModel | null>();
  private readonly looks = new Map<ClassId, { ring: THREE.Object3D; swing: THREE.Mesh }>();
  private cls: ClassId | null = null;
  private readonly whirl: THREE.Mesh;
  private readonly cast: THREE.Mesh;
  private readonly net: THREE.Mesh;
  /** Where it was last drawn. */
  x = 0;
  z = 0;

  constructor(scene: THREE.Scene, style: StylePreset, art: Record<ClassId, LoadedModel | null>, options: ViewOptions) {
    this.figure = buildFigure(style, HERO);
    this.figure.ring.visible = false;
    // One rigged figure per file (classes sharing a file share it), one ground ring and swing per class.
    const built = new Map<LoadedModel, HeroModel | null>();
    const swingMaterial = style.material('#000000', { emissive: '#fff4d0', opacity: 0.5 });
    for (const id of options.classes) {
      const file = art[id];
      if (file && !built.has(file)) {
        const m = HeroModel.from(options.copy ? copyOf(file) : file, style);
        built.set(file, m);
        if (m) {
          // The GLB is authored at the final size: undo the primitive figure's scale.
          m.pivot.scale.setScalar(1 / HERO.scale);
          this.figure.root.add(m.pivot);
        }
      }
      this.models.set(id, file ? built.get(file) ?? null : null);
      const ring = glowRing(style, options.ring ?? CLASSES[id].ring, 0.62);
      const swing = new THREE.Mesh(swingGeometry(CLASSES[id]), swingMaterial);
      // A player's colour sits on a dark band, so yellow and white still read on the sand.
      if (options.ring) ring.add(backing(style));
      ring.visible = swing.visible = false;
      this.figure.root.add(ring);
      scene.add(swing);
      this.looks.set(id, { ring, swing });
    }
    this.whirl = new THREE.Mesh(
      // Unit radius, scaled to the class's special.
      new THREE.RingGeometry(0.4, 1, 48, 1, 0, Math.PI * 1.6).rotateX(-Math.PI / 2),
      style.material('#000000', { emissive: '#9fd8ff', opacity: 0.55 }),
    );
    // Where an aimed special lands, and the net over a rooted gladiator.
    this.cast = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2), style.material('#000000', { emissive: '#d8cfa8', opacity: 0.8 }));
    this.net = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 1), style.material('#000000', { emissive: '#d8cfa8' }));
    (this.net.material as THREE.Material & { wireframe: boolean }).wireframe = true;
    this.whirl.visible = this.cast.visible = this.net.visible = false;
    scene.add(this.figure.root, this.whirl, this.cast, this.net);
  }

  hide(): void {
    this.figure.root.visible = this.whirl.visible = this.cast.visible = this.net.visible = false;
    for (const look of this.looks.values()) look.swing.visible = false;
  }

  /** `time` is the world clock; (dx, dz) shifts the picture only (smoothing of a correction). */
  update(p: Player, time: number, alpha: number, dx = 0, dz = 0): void {
    const f = this.figure;
    if (p.cls !== this.cls) this.dress(p.cls);
    const def = CLASSES[p.cls];
    const swing = this.looks.get(p.cls)!.swing;
    const x = p.px + (p.x - p.px) * alpha + dx, z = p.pz + (p.z - p.pz) * alpha + dz;
    this.x = x;
    this.z = z;
    f.root.position.set(x, 0, z);
    f.root.rotation.y = p.heading;
    f.root.visible = true;
    rest(f);
    if (f.shield) { f.shield.position.set(0.45, 1.05, 0.15); f.shield.rotation.set(0, 0.5, 0); }
    swing.visible = false;
    this.whirl.visible = false;
    this.cast.visible = false;
    if (p.action === 'attack') {
      const hit = def.weapon.hits[p.combo - 1];
      const last = p.combo === def.weapon.hits.length;
      const side = p.combo === 2 ? 1 : -1;
      if (p.t < hit.windup) {
        const k = p.t / hit.windup;
        if (last) f.weapon.rotation.x = -2 * k;
        else f.weapon.rotation.y = side * 1.5 * k;
      } else {
        const k = Math.min(1, (p.t - hit.windup) / hit.active);
        if (last) f.weapon.rotation.x = -2 + 2.7 * k;
        else f.weapon.rotation.y = side * (1.5 - 3 * k);
        if (p.t < hit.windup + hit.active + 0.06) {
          swing.visible = true;
          swing.position.set(x, 0.9, z);
          swing.rotation.y = p.heading;
          swing.scale.setScalar(last ? 1.08 : 1);
        }
      }
    } else if (p.action === 'block') {
      if (f.shield) { f.shield.position.set(0, 1.1, 0.52); f.shield.rotation.set(0, 0, 0); }
      f.weapon.rotation.x = -0.6;
    } else if (p.action === 'roll') {
      const a = Math.min(1, p.t / def.roll.duration) * Math.PI * 2;
      f.body.rotation.x = a;
      f.body.position.set(0, 0.7 * (1 - Math.cos(a)), -0.7 * Math.sin(a));
    } else if (p.action === 'special') {
      const s = def.special;
      const a = (p.t / s.duration) * Math.PI * 2 * s.spin;
      if (s.type === 'burst') {
        f.body.rotation.y = a;
        f.weapon.position.set(-0.7, 1.05, 0);
        f.weapon.rotation.y = -Math.PI / 2;
        // A spin sweeps at once; a ground slam spreads from the moment it lands.
        const landed = s.spin > 0 ? 1 : Math.max(0, Math.min(1, (p.t / s.duration - s.hitAt[0]) * 5));
        this.whirl.visible = landed > 0;
        this.whirl.position.set(x, s.spin > 0 ? 0.7 : 0.1, z);
        this.whirl.rotation.y = a;
        this.whirl.scale.setScalar(s.radius! * landed);
      } else {
        f.body.rotation.x = 0.3;
        f.weapon.position.z = 0.75;
        if (s.type === 'throw') {
          this.cast.visible = true;
          this.cast.position.set(p.sx, 0.08, p.sz);
          this.cast.scale.setScalar(s.radius! * Math.min(1, p.t / (s.duration * s.hitAt[0])));
        }
      }
    } else if (p.action === 'stunned') {
      f.body.rotation.x = -0.25;
    } else if (p.action === 'dead') {
      const k = Math.min(1, p.t * 2);
      f.body.rotation.x = 0.5 * k;
      f.body.position.y = -0.45 * k;
    } else if (p.action === 'move') {
      f.body.position.y = Math.abs(Math.sin(time * 11)) * 0.07;
    }
    this.model?.update(p, time, x, z);
    f.flash.visible = !this.model && p.flash > 0.08;
    this.net.visible = p.net > 0;
    this.net.position.set(x, 0.8, z);
  }

  /** Shows the model, ground ring and swing of a class. */
  private dress(id: ClassId): void {
    this.cls = id;
    this.model = this.models.get(id) ?? null;
    for (const m of this.models.values()) if (m) m.pivot.visible = m === this.model;
    for (const [other, look] of this.looks) {
      look.ring.visible = other === id;
      look.swing.visible = false;
    }
    this.figure.body.visible = !this.model;
  }
}
