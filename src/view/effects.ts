// Cosmetic feedback: camera shake, floating damage numbers, sand dust. Everything is pooled,
// advanced on the simulation clock (deterministic captures) and uses its own noise, never the
// gameplay rng.
import * as THREE from 'three';
import type { StylePreset } from '../engine/styles';
import { CFG } from '../../shared/sim/data';
import type { FxType, Player } from '../../shared/sim/state';

const F = CFG.feel;
const NUMBERS = 24;
const DUST = 96;

interface FloatingNumber {
  sprite: THREE.Sprite; ctx: CanvasRenderingContext2D; texture: THREE.CanvasTexture; life: number; y: number;
}
interface Puff { x: number; z: number; vx: number; vz: number; life: number; size: number }

export class Effects {
  private readonly numbers: FloatingNumber[] = [];
  private readonly puffs: Puff[] = [];
  private readonly dust: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private nextNumber = 0;
  private nextPuff = 0;
  private trauma = 0;
  private clock = 0;
  private walked = 0;
  private rollT = 0;
  private seed = 12345;

  constructor(scene: THREE.Scene, style: StylePreset) {
    for (let i = 0; i < NUMBERS; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = 128; canvas.height = 64;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      // Screen overlay text, not a lit surface: it does not go through style.material().
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true, fog: false, toneMapped: false }));
      sprite.scale.set(1.5, 0.75, 1);
      sprite.renderOrder = 10;
      sprite.visible = false;
      scene.add(sprite);
      this.numbers.push({ sprite, texture, ctx: canvas.getContext('2d')!, life: 0, y: 0 });
    }
    this.dust = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.16, 0), style.material('#e2c690', { opacity: 0.75 }), DUST);
    this.dust.frustumCulled = false;
    for (let i = 0; i < DUST; i++) this.puffs.push({ x: 0, z: 0, vx: 0, vz: 0, life: 0, size: 1 });
    this.writeDust();
    scene.add(this.dust);
  }

  /** Cosmetic noise in -1..1 (own linear congruential generator). */
  private noise(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 2147483648 - 1;
  }

  clear(): void {
    this.trauma = 0;
    for (const n of this.numbers) { n.life = 0; n.sprite.visible = false; }
    for (const p of this.puffs) p.life = 0;
    this.writeDust();
  }

  event(type: FxType, x: number, z: number, value: number): void {
    const s = F.shake;
    if (type === 'hit') { this.shake(s.hit); this.number(x, z, value, '#fff3c4'); }
    else if (type === 'hurt') { this.shake(s.hurt); this.number(x, z, value, '#ff5a48'); }
    else if (type === 'kill') this.shake(s.kill);
    else if (type === 'block' || type === 'shield' || type === 'parry') this.shake(s.block);
    else if (type === 'roll') this.puff(x, z, 8);
  }

  /** A burst of sand (a beast coming in, a heavy paw landing). */
  burst(x: number, z: number, count: number): void {
    this.puff(x, z, count);
  }

  private shake(amount: number): void {
    this.trauma = Math.min(1, Math.max(this.trauma, amount));
  }

  private number(x: number, z: number, value: number, color: string): void {
    const n = this.numbers[this.nextNumber];
    this.nextNumber = (this.nextNumber + 1) % NUMBERS;
    const c = n.ctx;
    c.clearRect(0, 0, 128, 64);
    c.font = '900 46px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 8;
    c.strokeStyle = '#1a0f08';
    c.strokeText(String(value), 64, 34);
    c.fillStyle = color;
    c.fillText(String(value), 64, 34);
    n.texture.needsUpdate = true;
    n.life = F.numberLife;
    n.y = 2.1;
    n.sprite.position.set(x + this.noise() * 0.35, n.y, z);
    n.sprite.material.opacity = 1;
    n.sprite.visible = true;
  }

  private puff(x: number, z: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.puffs[this.nextPuff];
      this.nextPuff = (this.nextPuff + 1) % DUST;
      p.x = x + this.noise() * 0.25;
      p.z = z + this.noise() * 0.25;
      p.vx = this.noise() * 0.9;
      p.vz = this.noise() * 0.9;
      p.size = 1 + this.noise() * 0.35;
      p.life = F.dustLife;
    }
  }

  step(p: Player, dt: number): void {
    this.clock += dt;
    this.trauma = Math.max(0, this.trauma - F.shake.decay * dt);
    const moved = Math.hypot(p.x - p.px, p.z - p.pz);
    if (p.action === 'roll') {
      this.rollT += dt;
      if (this.rollT >= F.dustRollEvery && moved > 0) { this.rollT = 0; this.puff(p.x, p.z, 2); }
    } else if (p.action === 'move' || p.action === 'block') {
      this.walked += moved;
      if (this.walked >= F.dustStep) { this.walked = 0; this.puff(p.x, p.z, 2); }
    }
    for (const n of this.numbers) {
      if (n.life <= 0) continue;
      n.life -= dt;
      n.y += F.numberRise * dt;
      n.sprite.position.y = n.y;
      n.sprite.material.opacity = Math.min(1, (n.life / F.numberLife) * 2);
      n.sprite.visible = n.life > 0;
    }
    for (const d of this.puffs) {
      if (d.life <= 0) continue;
      d.life -= dt;
      d.x += d.vx * dt;
      d.z += d.vz * dt;
    }
    this.writeDust();
  }

  private writeDust(): void {
    for (let i = 0; i < DUST; i++) {
      const p = this.puffs[i];
      const k = p.life > 0 ? p.life / F.dustLife : 0;
      this.dummy.position.set(p.x, 0.1 + (1 - k) * 0.3, p.z);
      this.dummy.scale.setScalar(k > 0 ? p.size * (0.4 + k * 0.8) : 0);
      this.dummy.updateMatrix();
      this.dust.setMatrixAt(i, this.dummy.matrix);
    }
    this.dust.instanceMatrix.needsUpdate = true;
  }

  /** Offsets the camera after the follow has posed it. */
  applyShake(camera: THREE.Camera): void {
    if (this.trauma <= 0) return;
    const a = this.trauma * this.trauma * F.shake.max;
    const t = this.clock * F.shake.frequency;
    camera.position.x += Math.sin(t * 1.7) * a;
    camera.position.y += Math.sin(t * 2.3 + 1.3) * a;
    camera.updateMatrixWorld();
  }
}
