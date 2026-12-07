// Gladiator, enemies and ground telegraphs in simple shapes. Built once, posed every frame.
// Models face +Z. update() reads the world and never allocates.
import * as THREE from 'three';
import type { LoadedModel } from '../engine/assets';
import type { StylePreset } from '../engine/styles';
import { GladiatorView } from './gladiator-view';
import { buildFigure, rest, type Figure, type Look } from './figure';
import { FoeModel } from './foe';
import type { FoeArt } from '../game/assets';
import { CFG } from '../../shared/sim/data';
import { BOSS_WEAPONS, CLASS_IDS, MURMILLO_WEAPON, RETIARIUS_WEAPON, type ClassId } from '../../shared/sim/weapons';
import { shieldUp } from '../../shared/sim/combat';
import type { Enemy, EnemyKind, World } from '../../shared/sim/state';

const FOE: Look = { skin: '#9a6544', cloth: '#7b2f4f', metal: '#8a8f99', ring: '#7a1f1f', trident: true, scale: 1.1 };
const CHAMPION: Look = { skin: '#7c4a34', cloth: '#2b2430', metal: '#d4af37', ring: '#e8e0d0', trident: true, scale: 1.45 };

const HEAVY: Look = { skin: '#a8744e', cloth: '#3d5a3a', metal: '#b0793a', ring: '#7a1f1f', trident: false, scale: 1.3, tower: true };
const RING_SEGMENTS = 48;
const DANGER = '#ff1f14';

/** Red ground marker of a normal enemy's wind-up: a ring at its feet and the zone about to be hit. */
interface Warning { root: THREE.Group; ring: THREE.Mesh; zone: THREE.Mesh; fill: THREE.Mesh }

function buildWarning(style: StylePreset, zone: () => THREE.BufferGeometry): Warning {
  const solid = style.material('#000000', { emissive: DANGER, opacity: 0.95 });
  const faint = style.material('#000000', { emissive: DANGER, opacity: 0.25 });
  const strong = style.material('#000000', { emissive: DANGER, opacity: 0.55 });
  const root = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.05, 40).rotateX(-Math.PI / 2), solid);
  const area = new THREE.Mesh(zone(), faint);
  const fill = new THREE.Mesh(zone(), strong);
  ring.position.y = 0.075;
  area.position.y = 0.05;
  fill.position.y = 0.06;
  root.add(ring, area, fill);
  root.visible = false;
  return { root, ring, zone: area, fill };
}

/** Puts the enemy's GLB in place of the primitive body, keeping the ground ring and the wind-up glint. */
function wear(f: Figure, kind: EnemyKind, art: LoadedModel | null, style: StylePreset): void {
  f.model = FoeModel.from(kind, art, style);
  if (!f.model) return;
  f.body.visible = false;
  // The GLB is authored at the final size: undo the primitive figure's scale.
  f.model.pivot.scale.setScalar(1 / f.root.scale.x);
  f.root.add(f.model.pivot, f.glint);
  f.glint.position.set(0, 2.3, 0);
}

export class Actors {
  private readonly hero: GladiatorView;
  private readonly foes: Figure[] = [];
  private readonly champion: Figure;
  private readonly heavies: Figure[] = [];
  private readonly thrustWarnings: Warning[] = [];
  private readonly slashWarnings: Warning[] = [];
  private readonly halo: THREE.Mesh;
  private readonly nets: THREE.Mesh[] = [];
  private readonly band = new THREE.Group();
  private readonly disc = new THREE.Group();
  private readonly ring = new THREE.Group();
  private readonly bandFill: THREE.Mesh;
  private readonly discFill: THREE.Mesh;
  private readonly ringFill: THREE.Mesh;

  constructor(scene: THREE.Scene, style: StylePreset, heroArt: Record<ClassId, LoadedModel | null>, foeArt: FoeArt) {
    this.hero = new GladiatorView(scene, style, heroArt, { classes: CLASS_IDS });
    this.champion = buildFigure(style, CHAMPION);
    wear(this.champion, 'boss', foeArt.boss, style);
    scene.add(this.champion.root);
    for (let i = 0; i < CFG.limits.maxEnemies; i++) {
      const f = buildFigure(style, FOE);
      f.root.visible = false;
      wear(f, 'retiarius', foeArt.retiarius[i] ?? null, style);
      this.foes.push(f);
      scene.add(f.root);
      const h = buildFigure(style, HEAVY);
      h.root.visible = false;
      wear(h, 'murmillo', foeArt.murmillo[i] ?? null, style);
      this.heavies.push(h);
      scene.add(h.root);
      const R = RETIARIUS_WEAPON;
      const M = MURMILLO_WEAPON;
      const arc = (M.arcDeg! * Math.PI) / 180;
      const thrust = buildWarning(style, () => new THREE.PlaneGeometry(R.width!, R.range).rotateX(-Math.PI / 2).translate(0, 0, R.range / 2));
      const slash = buildWarning(style, () => new THREE.CircleGeometry(M.range, 24, -Math.PI / 2 - arc / 2, arc).rotateX(-Math.PI / 2));
      this.thrustWarnings.push(thrust);
      this.slashWarnings.push(slash);
      scene.add(thrust.root, slash.root);
    }
    this.halo = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.07, 8, 40).rotateX(Math.PI / 2), style.material('#000000', { emissive: '#ffcc33', emissiveIntensity: 1.6 }));
    this.halo.visible = false;
    scene.add(this.halo);
    const netGeometry = new THREE.IcosahedronGeometry(0.9, 1);
    const netMaterial = style.material('#000000', { emissive: '#d8cfa8' });
    (netMaterial as THREE.Material & { wireframe: boolean }).wireframe = true;
    for (let i = 0; i < CFG.limits.maxEnemies; i++) {
      const net = new THREE.Mesh(netGeometry, netMaterial);
      net.visible = false;
      this.nets.push(net);
      scene.add(net);
    }

    // Telegraphs: dark ground, red edge, red fill that grows until the impact.
    const dark = style.material('#1a0f08', { opacity: 0.42 });
    const edge = style.material('#000000', { emissive: DANGER, opacity: 0.95 });
    const fill = style.material('#000000', { emissive: DANGER, opacity: 0.5 });
    const flat = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number, group: THREE.Group): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.position.y = y;
      m.frustumCulled = false;
      group.add(m);
      return m;
    };
    const plane = (w: number, l: number, x: number, z: number): THREE.BufferGeometry =>
      new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2).translate(x, 0, z);
    const length = BOSS_WEAPONS.thrust.range, width = BOSS_WEAPONS.thrust.width!;
    flat(plane(width, length, 0, length / 2), dark, 0.03, this.band);
    this.bandFill = flat(plane(width, length, 0, length / 2), fill, 0.045, this.band);
    for (const side of [-1, 1]) flat(plane(0.08, length, (side * width) / 2, length / 2), edge, 0.055, this.band);
    flat(plane(width, 0.08, 0, length), edge, 0.055, this.band);
    const r = BOSS_WEAPONS.net.range;
    flat(new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2), dark, 0.03, this.disc);
    this.discFill = flat(new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2), fill, 0.045, this.disc);
    flat(new THREE.RingGeometry(r - 0.09, r, 48).rotateX(-Math.PI / 2), edge, 0.055, this.disc);
    const inner = BOSS_WEAPONS.slam.inner!, radius = BOSS_WEAPONS.slam.range;
    flat(new THREE.RingGeometry(inner, radius, RING_SEGMENTS).rotateX(-Math.PI / 2), dark, 0.03, this.ring);
    this.ringFill = flat(new THREE.RingGeometry(inner, radius, RING_SEGMENTS).rotateX(-Math.PI / 2), fill, 0.045, this.ring);
    for (const x of [inner, radius - 0.09]) flat(new THREE.RingGeometry(x, x + 0.09, RING_SEGMENTS).rotateX(-Math.PI / 2), edge, 0.055, this.ring);
    this.band.visible = this.disc.visible = this.ring.visible = false;
    scene.add(this.band, this.disc, this.ring);
  }

  update(w: World, alpha: number): void {
    this.hero.update(w.player, w.time, alpha);
    this.champion.root.visible = false;
    for (let i = 0; i < w.enemies.length; i++) {
      const e = w.enemies[i];
      this.foes[i].root.visible = e.active && e.kind === 'retiarius';
      this.heavies[i].root.visible = e.active && e.kind === 'murmillo';
      this.thrustWarnings[i].root.visible = false;
      this.slashWarnings[i].root.visible = false;
      this.nets[i].visible = e.active && e.root > 0 && e.action !== 'dead';
      if (!e.active) continue;
      const f = e.kind === 'boss' ? this.champion : e.kind === 'murmillo' ? this.heavies[i] : this.foes[i];
      f.root.visible = true;
      this.updateFoe(f, e, alpha);
      this.nets[i].position.set(f.root.position.x, 0.8, f.root.position.z);
      f.model?.update(e, w.time, f.root.position.x, f.root.position.z);
      if (e.action === 'windup' && e.kind !== 'boss') this.warn(e.kind === 'murmillo' ? this.slashWarnings[i] : this.thrustWarnings[i], e, f);
    }
    const p = w.player;
    this.halo.visible = w.crowd.favor && p.action !== 'dead';
    this.halo.position.set(this.hero.x, 0.15, this.hero.z);
    this.updateTelegraph(w);
  }

  private warn(m: Warning, e: Enemy, f: Figure): void {
    const windup = (e.kind === 'murmillo' ? MURMILLO_WEAPON : RETIARIUS_WEAPON).hits[0].windup;
    const k = Math.max(0.05, Math.min(1, e.t / windup));
    m.root.visible = true;
    m.root.position.set(f.root.position.x, 0, f.root.position.z);
    m.root.rotation.y = e.heading;
    if (e.kind === 'murmillo') m.fill.scale.set(k, 1, k);
    else m.fill.scale.set(1, 1, k);
  }

  private updateFoe(f: Figure, e: Enemy, alpha: number): void {
    f.root.position.set(e.px + (e.x - e.px) * alpha, 0, e.pz + (e.z - e.pz) * alpha);
    f.root.rotation.y = e.heading;
    rest(f);
    f.weapon.rotation.x = -0.15;
    f.glint.visible = e.action === 'windup';
    f.flash.visible = e.flash > 0.05;
    f.ring.visible = e.action !== 'dead';
    if (e.kind === 'murmillo' && f.shield) {
      const up = shieldUp(e);
      f.shield.position.set(up ? 0.08 : 0.55, up ? 1.0 : 0.6, up ? 0.5 : 0.1);
      f.shield.rotation.set(0, up ? 0 : 1.3, up ? 0 : -0.5);
    } else if (f.shield) f.shield.position.set(0.45, 1.05, 0.15);
    switch (e.action) {
      case 'roar':
        f.body.rotation.x = -0.4;
        f.weapon.rotation.x = -1.3;
        break;
      case 'windup': {
        const k = Math.min(1, e.t / 0.3);
        f.weapon.rotation.x = 0;
        f.weapon.position.z = 0.05 - 0.75 * k;
        f.body.rotation.x = -0.25 * k;
        f.glint.scale.setScalar(1 + 0.35 * Math.sin(e.t * 25));
        if (e.attack === 'slam') { f.weapon.rotation.x = -1.4 * k; f.weapon.position.y = 1.05 + 0.6 * k; }
        break;
      }
      case 'attack':
        f.weapon.rotation.x = 0;
        f.weapon.position.z = 0.75;
        f.body.rotation.x = 0.3;
        break;
      case 'recovery':
        f.weapon.rotation.x = 0.35;
        f.body.rotation.x = 0.15;
        break;
      case 'stunned':
        f.body.rotation.x = -0.35;
        break;
      case 'dead':
        f.body.rotation.x = -Math.min(1, e.t * 3) * (Math.PI / 2);
        f.body.position.y = Math.min(1, e.t * 3) * 0.25 - Math.max(0, e.t - 1.8) * 0.6;
        break;
      default:
        f.body.position.y = Math.abs(Math.sin(e.t * 9)) * 0.05;
        break;
    }
  }

  private updateTelegraph(w: World): void {
    const t = w.telegraph;
    this.band.visible = t.active && t.kind === 'band';
    this.disc.visible = t.active && t.kind === 'disc';
    this.ring.visible = t.active && t.kind === 'ring';
    if (!t.active) return;
    const k = Math.max(0.02, t.progress);
    if (t.kind === 'band') {
      this.band.position.set(t.x, 0, t.z);
      this.band.rotation.y = t.heading;
      this.bandFill.scale.z = k;
    } else if (t.kind === 'disc') {
      this.disc.position.set(t.x, 0, t.z);
      this.discFill.scale.set(k, 1, k);
    } else {
      this.ring.position.set(t.x, 0, t.z);
      // Grow only the outer vertices of the fill ring, in place.
      const pos = this.ringFill.geometry.attributes.position as THREE.BufferAttribute;
      const inner = BOSS_WEAPONS.slam.inner!, radius = BOSS_WEAPONS.slam.range;
      const out = inner + (radius - inner) * k;
      for (let i = 0; i <= RING_SEGMENTS; i++) {
        const a = (i / RING_SEGMENTS) * Math.PI * 2;
        pos.setXYZ(RING_SEGMENTS + 1 + i, Math.cos(a) * out, 0, -Math.sin(a) * out);
      }
      pos.needsUpdate = true;
    }
  }
}
