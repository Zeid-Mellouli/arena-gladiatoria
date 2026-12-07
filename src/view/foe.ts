// A rigged enemy gladiator (ADR 006): poses its GLB from the simulation. Built once, never
// allocates while posing.
import * as THREE from 'three';
import type { LoadedModel } from '../engine/assets';
import { restyleModel, type StylePreset } from '../engine/styles';
import { dressCharacter, type CharacterFx, type CharacterLook } from '../engine/vfx/character';
import { ARENA, CFG } from '../../shared/sim/data';
import type { Enemy, EnemyKind } from '../../shared/sim/state';
import { foeClip, type FoeClip, type FoePose } from './foe-clips';

const base = { rimPower: 4, lift: 0.1, outlineColor: '#170d12', outlineWidth: 0.028 };
const LOOKS: Record<EnemyKind, CharacterLook> = {
  retiarius: { ...base, rimColor: '#ff5a3c', rimStrength: 0.7 },
  murmillo: { ...base, rimColor: '#b06cff', rimStrength: 0.8 },
  // Bronze is the closest to the sand: a thick near-black outline and a cold sea-green rim (Neptune).
  boss: { ...base, rimColor: '#3fe8e0', rimStrength: 0.95, rimPower: 3, lift: 0.04, outlineColor: '#07030a', outlineWidth: 0.058 },
};

/**
 * The champion with his raised trident (3.7 m running, 3.2 m wide) is bigger than the north gate (2.9 x
 * 2.6 m) under the imperial box: he is drawn smaller while he comes through it, full size 1.2 m before
 * the end of his entrance. View only.
 */
const DUCK_SCALE = 0.72, DUCK_FULL_Z = -9.4, DUCK_END_Z = -8.2;

export function entranceScale(e: Pick<Enemy, 'kind' | 'action' | 'gate'>, z: number): number {
  if (e.kind !== 'boss' || e.action !== 'enter' || ARENA.gates[e.gate]?.id !== 'north') return 1;
  const k = Math.min(1, Math.max(0, (z - DUCK_FULL_Z) / (DUCK_END_Z - DUCK_FULL_Z)));
  return DUCK_SCALE + (1 - DUCK_SCALE) * k;
}

const CLIPS: Record<EnemyKind, readonly FoeClip[]> = {
  retiarius: ['idle', 'run', 'attack'],
  murmillo: ['idle', 'run', 'attack', 'open'],
  boss: ['idle', 'run', 'attack', 'slam', 'net', 'roar'],
};

export class FoeModel {
  /** Placed under the enemy's heading group; carries stun and fall. */
  readonly pivot = new THREE.Group();
  private readonly model: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<FoeClip, THREE.AnimationAction>();
  private readonly fx: CharacterFx;
  private readonly pose: FoePose = { clip: 'idle', time: 0 };
  private runTime = 0;
  private lastX = 0;
  private lastZ = 0;
  private lastClock = 0;

  /** null when there is no model or it lacks a clip: the caller keeps the primitive figure. */
  static from(kind: EnemyKind, model: LoadedModel | null, style: StylePreset): FoeModel | null {
    if (!model) return null;
    if (CLIPS[kind].every((n) => model.animations.some((c) => c.name === n))) return new FoeModel(kind, model, style);
    console.warn(`[assets] ${kind}.glb has missing clips, using the fallback`);
    return null;
  }

  private constructor(kind: EnemyKind, model: LoadedModel, style: StylePreset) {
    restyleModel(model.root, style);
    // Clones share materials: give each enemy its own, so one hit does not flash them all.
    const own = new Map<THREE.Material, THREE.Material>();
    model.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || Array.isArray(m.material)) return;
      let copy = own.get(m.material);
      if (!copy) own.set(m.material, (copy = m.material.clone()));
      m.material = copy;
    });
    this.fx = dressCharacter(model.root, LOOKS[kind]);
    this.model = model.root;
    this.pivot.add(model.root);
    this.mixer = new THREE.AnimationMixer(model.root);
    for (const name of CLIPS[kind]) {
      const action = this.mixer.clipAction(THREE.AnimationClip.findByName(model.animations, name)!);
      action.play();
      action.setEffectiveWeight(0);
      this.actions.set(name, action);
    }
  }

  update(e: Enemy, clock: number, x: number, z: number): void {
    const moved = Math.hypot(x - this.lastX, z - this.lastZ);
    const elapsed = clock - this.lastClock;
    this.lastX = x;
    this.lastZ = z;
    this.lastClock = clock;
    // Distance driven, so the feet follow the speed; a jump (new spawn) is ignored.
    const moving = moved > 0.002 && moved < 1;
    const run = this.actions.get('run')!.getClip().duration;
    const speed = e.kind === 'boss' ? CFG.boss.speed : CFG.enemies[e.kind].speed;
    if (moving && elapsed > 0) this.runTime = (this.runTime + moved / speed) % run;
    const idle = this.actions.get('idle')!.getClip().duration;
    foeClip(e, (clock + e.id * 0.37) % idle, this.runTime, moving, this.pose);
    for (const [name, action] of this.actions) {
      const on = name === this.pose.clip;
      action.setEffectiveWeight(on ? 1 : 0);
      if (on) action.time = Math.min(this.pose.time, action.getClip().duration - 1e-4);
    }
    this.mixer.update(0);

    this.model.scale.setScalar(entranceScale(e, z));
    this.pivot.rotation.set(0, 0, 0);
    this.pivot.position.set(0, 0, 0);
    if (e.action === 'stunned') {
      this.pivot.rotation.x = -0.25;
      this.pivot.rotation.z = Math.sin(e.t * 22) * 0.1;
    } else if (e.action === 'dead') {
      const k = Math.min(1, e.t * 3);
      this.pivot.rotation.x = -k * (Math.PI / 2);
      this.pivot.position.y = k * 0.25 - Math.max(0, e.t - 1.8) * 0.6;
    }
    this.fx.flash.value = e.flash > 0.05 ? 0.55 : 0;
  }
}
