// The solo gladiator: what its blows do to the waves' enemies.
import { CFG } from './data';
import { headingTo, inArc, inBand } from './geometry';
import { damageEnemy, enemyRadius, facingAngle, shieldUp } from './combat';
import { crowdGain, crowdLose } from './crowd';
import { CLASSES, type Special, type Strike } from './weapons';
import { stepGladiator, type GladiatorEnv } from './gladiator';
import { emit, type Enemy, type Intent, type World } from './state';

/** The strike's active frames: everything in the weapon's zone is hit once. */
function weaponHits(w: World, hit: Strike): void {
  const p = w.player;
  const weapon = CLASSES[p.cls].weapon;
  for (const e of w.enemies) {
    if (!e.active || e.action === 'dead' || e.lastSwing === p.swing) continue;
    const r = enemyRadius(e);
    const d = Math.hypot(e.x - p.x, e.z - p.z);
    if (d > weapon.range + r) continue;
    const touching = d < CFG.player.radius + r + 0.05;
    if (touching || (weapon.shape === 'thrust'
      ? inBand(p.x, p.z, p.heading, weapon.range, weapon.width!, e.x, e.z, r)
      : inArc(p, p.heading, e.x, e.z, weapon.arcDeg!))) {
      e.lastSwing = p.swing;
      const angle = facingAngle(w, e);
      if (!hit.pierceShield && shieldUp(e) && angle < CFG.enemies.murmillo.shieldHalfAngleDeg) { shieldClang(w, e); continue; }
      const back = e.kind === 'murmillo' && angle > 180 - CFG.enemies.murmillo.backHalfAngleDeg;
      const finisher = p.combo === weapon.hits.length;
      if (!damageEnemy(w, e, hit.damage * w.stats.damageMult, hit.knockback, finisher, hit.stun)) continue;
      p.swingHits++;
      if (p.swingHits === 1) {
        crowdGain(w, CFG.crowd.gain.hit);
        if (finisher) crowdGain(w, CFG.crowd.gain.finisher);
      } else if (p.swingHits === 2) crowdGain(w, CFG.crowd.gain.multiHit);
      if (back) crowdGain(w, CFG.crowd.gain.backstab);
    }
  }
}

/** A blow on the raised shield: no damage, the gladiator bounces back. */
function shieldClang(w: World, e: Enemy): void {
  const p = w.player;
  const h = headingTo(e.x, e.z, p.x, p.z);
  const v = CFG.enemies.murmillo.shieldPushback * CFG.combat.knockbackDamping;
  p.kx = Math.sin(h) * v;
  p.kz = Math.cos(h) * v;
  crowdLose(w, CFG.crowd.loss.shieldHit);
  emit(w, 'shield', e.x, e.z);
}

/** The special on one enemy: it goes past shields. True if it did something. */
function specialHit(w: World, e: Enemy, special: Special): boolean {
  if (!damageEnemy(w, e, special.damage * w.stats.damageMult, special.knockback, true, special.stun)) return false;
  if (special.root && e.action !== 'dead') e.root = special.root;
  return true;
}

function specialHits(w: World, special: Special): void {
  const p = w.player;
  let touched = 0;
  if (special.type === 'dash') {
    for (const e of w.enemies) {
      if (!e.active || e.action === 'dead' || e.lastSwing === p.swing) continue;
      if (Math.hypot(e.x - p.x, e.z - p.z) <= special.width! / 2 + enemyRadius(e)) {
        e.lastSwing = p.swing;
        if (specialHit(w, e, special)) touched++;
      }
    }
  } else {
    const x = special.type === 'throw' ? p.sx : p.x, z = special.type === 'throw' ? p.sz : p.z;
    for (const e of w.enemies) {
      if (!e.active || e.action === 'dead') continue;
      if (Math.hypot(e.x - x, e.z - z) <= special.radius! + enemyRadius(e) && specialHit(w, e, special)) touched++;
    }
  }
  if (touched >= 2) crowdGain(w, CFG.crowd.gain.multiHit);
}

// Built once per world (no allocation per step).
const envs = new WeakMap<World, GladiatorEnv>();

function envOf(w: World): GladiatorEnv {
  let env = envs.get(w);
  if (!env) {
    env = {
      get fx() { return w.fx; },
      get stats() { return w.stats; },
      get staminaRegenMult() { return w.crowd.favor ? CFG.crowd.favor.staminaRegenMult : 1; },
      nextSwing: () => ++w.swingId,
      strike: (_p, hit) => weaponHits(w, hit),
      special: (_p, special) => specialHits(w, special),
    };
    envs.set(w, env);
  }
  return env;
}

export function stepPlayer(w: World, i: Intent, dt: number): void {
  stepGladiator(envOf(w), w.player, i, dt);
}
