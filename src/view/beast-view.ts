// The beast on the sand, drawn from the server's snapshots: model (or code-built shape), clips,
// red ring of the coming blow, health bar and hit flash. Built once, never allocates while posing.
import * as THREE from 'three';
import config from '../../data/config.json';
import type { LoadedModel } from '../engine/assets';
import { restyleModel, type StylePreset } from '../engine/styles';
import { dressCharacter, type CharacterFx } from '../engine/vfx/character';
import { ARENA, CFG } from '../../shared/sim/data';
import { angleDiff } from '../../shared/sim/geometry';
import type { BeastView as BeastState } from '../../shared/net/protocol';
import type { BeastKind } from '../../shared/sim/vote';
import { BEAST_CLIPS, beastClip, type BeastClip, type BeastPose } from './beast-clips';

const V = config.beastView;
const KINDS: readonly BeastKind[] = ['lion', 'tiger', 'elephant'];
const DANGER = '#ff1f14';

interface Body {
  /** Under the view's root: carries the shape's fall and the entrance scale. */
  pivot: THREE.Group;
  /** null: a code-built shape, posed by hand. */
  mixer: THREE.AnimationMixer | null;
  actions: Map<BeastClip, THREE.AnimationAction>;
  durations: Record<BeastClip, number>;
  fx: CharacterFx | null;
  /** The shape's own materials, whitened when hit. */
  flashes: THREE.MeshStandardMaterial[];
}

function buildBody(kind: BeastKind, model: LoadedModel, style: StylePreset): Body {
  const body: Body = {
    pivot: new THREE.Group(), mixer: null, actions: new Map(), fx: null, flashes: [],
    durations: { idle: 1, walk: 1, attack: 1, hurt: 0, death: 1 },
  };
  body.pivot.add(model.root);
  const rigged = model.fromFile && BEAST_CLIPS.every((n) => model.animations.some((c) => c.name === n));
  if (!rigged) {
    if (model.fromFile) console.warn(`[assets] ${kind}.glb has missing clips, it will not move its limbs`);
    model.root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m && 'emissive' in m && !body.flashes.includes(m)) body.flashes.push(m);
    });
    return body;
  }
  restyleModel(model.root, style);
  body.fx = dressCharacter(model.root, { ...V.rim, lift: V.kinds[kind].lift });
  body.mixer = new THREE.AnimationMixer(model.root);
  for (const name of BEAST_CLIPS) {
    const action = body.mixer.clipAction(THREE.AnimationClip.findByName(model.animations, name)!);
    action.play();
    action.setEffectiveWeight(0);
    body.actions.set(name, action);
    body.durations[name] = action.getClip().duration;
  }
  return body;
}

/** Screen overlay, not a lit surface: it does not go through style.material(). */
function barSprite(color: string, order: number): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ color, depthTest: false, transparent: true, fog: false, toneMapped: false }));
  s.center.set(0, 0.5);
  s.renderOrder = order;
  return s;
}

export class BeastView {
  private readonly bodies: Record<BeastKind, Body>;
  private readonly root = new THREE.Group();
  private readonly telegraph = new THREE.Group();
  private readonly fill: THREE.Mesh;
  private readonly bar = new THREE.Group();
  private readonly barBack = barSprite(V.bar.back, 12);
  private readonly barFill = barSprite(V.bar.fill, 13);
  private readonly pose: BeastPose = { clip: 'idle', time: 0 };
  private last: BeastState | null = null;
  private kind: BeastKind | null = null;
  private age = 0;
  private walk = 0;
  private hurt = -1;
  private x = 0;
  private z = 0;
  private heading = 0;

  constructor(scene: THREE.Scene, style: StylePreset, art: Record<BeastKind, LoadedModel>) {
    this.bodies = Object.fromEntries(KINDS.map((k) => [k, buildBody(k, art[k], style)])) as Record<BeastKind, Body>;
    for (const k of KINDS) this.root.add(this.bodies[k].pivot);
    const flat = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number): THREE.Mesh => {
      const m = new THREE.Mesh(geo.rotateX(-Math.PI / 2), mat);
      m.position.y = y;
      this.telegraph.add(m);
      return m;
    };
    // As the champion's warnings: dark ground, red edge, red fill that grows until the blow. Unit radius.
    flat(new THREE.CircleGeometry(1, 48), style.material('#1a0f08', { opacity: 0.42 }), 0.03);
    this.fill = flat(new THREE.CircleGeometry(1, 48), style.material('#000000', { emissive: DANGER, opacity: 0.5 }), 0.045);
    flat(new THREE.RingGeometry(0.91, 1, 48), style.material('#000000', { emissive: DANGER, opacity: 0.95 }), 0.055);
    this.bar.add(this.barBack, this.barFill);
    this.root.visible = this.telegraph.visible = this.bar.visible = false;
    scene.add(this.root, this.telegraph, this.bar);
  }

  /** What is drawn, for the tests; null when no beast is shown. */
  get shown(): { kind: BeastKind; clip: BeastClip; time: number; rigged: boolean; telegraph: boolean } | null {
    if (!this.kind) return null;
    return { kind: this.kind, clip: this.pose.clip, time: this.pose.time, rigged: this.bodies[this.kind].mixer !== null, telegraph: this.telegraph.visible };
  }

  /** `s`: the latest snapshot's beast; `clock` and `dt`: render seconds. */
  update(s: BeastState | null, clock: number, dt: number): void {
    if (!s) {
      this.kind = this.last = null;
      this.root.visible = this.telegraph.visible = this.bar.visible = false;
      return;
    }
    if (s.kind !== this.kind) {
      this.kind = s.kind;
      this.last = null;
      this.x = s.x;
      this.z = s.z;
      this.heading = s.heading;
      this.walk = 0;
      this.hurt = -1;
      for (const k of KINDS) this.bodies[k].pivot.visible = k === s.kind;
    }
    const body = this.bodies[s.kind];
    const look = V.kinds[s.kind];
    if (s !== this.last) {
      // The server's flash restarts at every blow.
      if (s.flash > (this.last?.flash ?? 0)) this.hurt = 0;
      this.last = s;
      this.age = 0;
    } else this.age = Math.min(V.maxExtrapolation, this.age + dt);
    if (this.hurt >= 0) {
      this.hurt += dt;
      if (this.hurt >= body.durations.hurt) this.hurt = -1;
    }
    const k = 1 - Math.exp(-V.smoothing * dt);
    const dx = (s.x - this.x) * k, dz = (s.z - this.z) * k;
    this.x += dx;
    this.z += dz;
    this.heading += angleDiff(this.heading, s.heading) * k;
    // Distance driven, so the paws follow the speed.
    const moved = Math.hypot(dx, dz);
    if (moved < 1) this.walk = (this.walk + moved / look.stride) % 1;

    this.root.visible = true;
    this.root.position.set(this.x, 0, this.z);
    this.root.rotation.y = this.heading;
    beastClip(s, this.age, this.walk, clock, this.hurt, body.durations, this.pose);
    const flash = s.flash - this.age > 0 ? V.flash : 0;
    body.pivot.scale.setScalar(this.entranceScale(s));
    if (body.mixer) {
      for (const [name, action] of body.actions) {
        const on = name === this.pose.clip;
        action.setEffectiveWeight(on ? 1 : 0);
        if (on) action.time = this.pose.time;
      }
      body.mixer.update(0);
      body.fx!.flash.value = flash;
    } else {
      for (const m of body.flashes) m.emissive.setScalar(flash);
      const fall = s.action === 'dead' ? Math.min(1, (s.t + this.age) * 2) : 0;
      body.pivot.rotation.z = fall * (Math.PI / 2);
      body.pivot.position.y = fall * look.shape[0] / 2 + (s.action === 'walk' || s.action === 'enter' ? Math.abs(Math.sin(this.walk * Math.PI * 2)) * 0.08 : 0);
    }

    const warn = s.telegraph;
    this.telegraph.visible = warn !== null;
    if (warn) {
      this.telegraph.position.set(warn.x, 0, warn.z);
      this.telegraph.scale.set(warn.radius, 1, warn.radius);
      const progress = Math.max(0.05, Math.min(1, warn.progress + this.age / CFG.beasts.kinds[s.kind].windup));
      this.fill.scale.set(progress, 1, progress);
    }

    this.bar.visible = s.action !== 'dead' && s.action !== 'enter';
    const width = look.barWidth, share = Math.max(0, s.hp / s.hpMax);
    this.barBack.position.set(this.x - width / 2 - V.bar.border, look.barY, this.z);
    this.barBack.scale.set(width + V.bar.border * 2, V.bar.height + V.bar.border * 2, 1);
    this.barFill.position.set(this.x - width / 2, look.barY, this.z);
    this.barFill.scale.set(Math.max(1e-3, width * share), V.bar.height, 1);
  }

  /** A beast taller than the gate under the imperial box comes through it smaller. View only. */
  private entranceScale(s: BeastState): number {
    const duck = V.kinds[s.kind].duckScale;
    const gate = ARENA.gates[s.gate];
    if (s.action !== 'enter' || gate?.id !== 'north') return 1;
    const left = Math.hypot(gate.entry.x - this.x, gate.entry.z - this.z);
    return duck + (1 - duck) * Math.max(0, 1 - left / V.duckRamp);
  }
}
