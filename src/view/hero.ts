// The rigged gladiator (ADR 006): poses the GLB from the simulation. Built once, never allocates
// while posing.
import * as THREE from 'three';
import type { LoadedModel } from '../engine/assets';
import { restyleModel, type StylePreset } from '../engine/styles';
import { dressCharacter, type CharacterFx, type CharacterLook } from '../engine/vfx/character';
import { CLASSES } from '../../shared/sim/weapons';
import type { Player } from '../../shared/sim/state';
import { CLIP, heroClip, type ClipPose, type HeroClip } from './hero-clips';

const LOOK: CharacterLook = {
  rimColor: '#3f9dff', rimStrength: 0.9, rimPower: 4, lift: 0.14, outlineColor: '#170d12', outlineWidth: 0.028,
};
const NAMES: readonly HeroClip[] = ['idle', 'run', 'attack', 'block', 'roll'];

export class HeroModel {
  /** Placed under the gladiator's heading group; carries stun, fall and whirlwind turns. */
  readonly pivot = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<HeroClip, THREE.AnimationAction>();
  private readonly fx: CharacterFx;
  private readonly pose: ClipPose = { clip: 'idle', time: 0 };
  private runTime = 0;
  private lastX = 0;
  private lastZ = 0;

  /** null when the model lacks a clip: the caller keeps the primitive gladiator. */
  static from(model: LoadedModel | null, style: StylePreset): HeroModel | null {
    if (!model) return null;
    if (NAMES.every((n) => model.animations.some((c) => c.name === n))) return new HeroModel(model, style);
    console.warn('[assets] gladiator.glb has missing clips, using the fallback');
    return null;
  }

  private constructor(model: LoadedModel, style: StylePreset) {
    restyleModel(model.root, style);
    this.fx = dressCharacter(model.root, LOOK);
    this.pivot.add(model.root);
    this.mixer = new THREE.AnimationMixer(model.root);
    for (const name of NAMES) {
      const action = this.mixer.clipAction(THREE.AnimationClip.findByName(model.animations, name)!);
      action.play();
      action.setEffectiveWeight(0);
      this.actions.set(name, action);
    }
  }

  update(p: Player, time: number, x: number, z: number): void {
    const moved = Math.hypot(x - this.lastX, z - this.lastZ);
    this.lastX = x;
    this.lastZ = z;
    // Distance driven, so the feet follow any speed; a jump (new run) is ignored.
    if (p.action === 'move' && moved < 1) this.runTime = (this.runTime + moved / CLIP.runSpeed) % CLIP.run;
    heroClip(p, time, this.runTime, this.pose);
    for (const [name, action] of this.actions) {
      const on = name === this.pose.clip;
      action.setEffectiveWeight(on ? 1 : 0);
      if (on) action.time = Math.min(this.pose.time, action.getClip().duration - 1e-4);
    }
    this.mixer.update(0);

    this.pivot.rotation.set(0, 0, 0);
    this.pivot.position.set(0, 0, 0);
    const special = CLASSES[p.cls].special;
    if (p.action === 'special') {
      if (special.spin > 0) this.pivot.rotation.y = (p.t / special.duration) * Math.PI * 2 * special.spin;
      else this.pivot.rotation.x = 0.25;
    } else if (p.action === 'stunned') {
      this.pivot.rotation.x = -0.25;
      this.pivot.rotation.z = Math.sin(p.t * 22) * 0.1;
    } else if (p.action === 'netted') this.pivot.rotation.x = 0.2;
    else if (p.action === 'dead') {
      const k = Math.min(1, p.t * 2);
      this.pivot.rotation.x = -1.45 * k * k;
      this.pivot.position.y = 0.2 * k;
    }
    this.fx.flash.value = p.flash > 0.08 ? 0.55 : 0;
  }
}
