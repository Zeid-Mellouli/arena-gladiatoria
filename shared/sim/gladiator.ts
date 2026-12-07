// One gladiator's movement, aim, combo, block, roll and special, shared by the solo game and the
// online arena. What its blows touch is the environment's business (the client's prediction gives
// one that touches nothing). Every class number comes from its ClassDef (weapons.ts).
import { CFG } from './data';
import { collideArena, headingTo, turnToward, angleDiff } from './geometry';
import { CLASSES, type Special, type Strike } from './weapons';
import { emit, type FxQueue, type Intent, type Player, type Stats } from './state';

export interface GladiatorEnv {
  fx: FxQueue;
  readonly stats: Stats;
  readonly staminaRegenMult: number;
  nextSwing(): number;
  /** The active frames of a strike. */
  strike(p: Player, hit: Strike): void;
  /** The moment a special may touch (every step of a dash, each pulse otherwise). */
  special(p: Player, special: Special): void;
}

/** False when the strike costs more stamina than is left. */
function startAttack(w: GladiatorEnv, p: Player, i: Intent): boolean {
  const hits = CLASSES[p.cls].weapon.hits;
  const combo = p.comboT > 0 && p.combo < hits.length ? p.combo + 1 : 1;
  const cost = hits[combo - 1].stamina ?? 0;
  if (cost > 0) {
    if (p.stamina < cost) { p.denied = CFG.ui.deniedBlink; emit(w, 'denied'); return false; }
    p.stamina -= cost;
    p.sinceSpend = 0;
  }
  p.combo = combo;
  p.action = 'attack';
  p.t = 0;
  p.comboT = 0;
  p.buffered = false;
  p.swing = w.nextSwing();
  p.swingHits = 0;
  emit(w, 'swing', p.x, p.z);
  p.heading = headingTo(p.x, p.z, i.aimX, i.aimZ);
  return true;
}

function startRoll(w: GladiatorEnv, p: Player, i: Intent): boolean {
  const roll = CLASSES[p.cls].roll;
  if (p.stamina < roll.cost) { p.denied = CFG.ui.deniedBlink; emit(w, 'denied'); return false; }
  p.dodged = false;
  emit(w, 'roll', p.x, p.z);
  p.stamina -= roll.cost;
  p.sinceSpend = 0;
  // Direction of the keys, else away from the cursor.
  const h = i.moveX !== 0 || i.moveZ !== 0 ? Math.atan2(i.moveX, i.moveZ) : headingTo(i.aimX, i.aimZ, p.x, p.z);
  p.rollX = Math.sin(h);
  p.rollZ = Math.cos(h);
  p.heading = h;
  p.action = 'roll';
  p.t = 0;
  p.combo = 0; p.comboT = 0; p.buffered = false;
  return true;
}

function startSpecial(w: GladiatorEnv, p: Player, i: Intent): void {
  const special = CLASSES[p.cls].special;
  p.action = 'special';
  p.t = 0;
  p.specialHits = 0;
  p.sx = p.x; p.sz = p.z;
  if (special.type !== 'burst') {
    p.heading = headingTo(p.x, p.z, i.aimX, i.aimZ);
    if (special.type === 'dash') p.swing = w.nextSwing(); // each enemy is run through once
    else { // thrown at the aim point, no farther than the throw reaches
      const d = Math.min(special.distance!, Math.hypot(i.aimX - p.x, i.aimZ - p.z));
      p.sx += Math.sin(p.heading) * d;
      p.sz += Math.cos(p.heading) * d;
    }
  }
  emit(w, 'special', p.x, p.z);
  p.specialCooldown = special.cooldown * w.stats.specialCooldownMult;
  p.combo = 0; p.comboT = 0; p.buffered = false;
}

/** Roll or whirlwind, if ordered and possible. */
function tryEvade(w: GladiatorEnv, p: Player, i: Intent): boolean {
  if (p.net > 0) return false;
  if (i.dodge && startRoll(w, p, i)) return true;
  if (i.special && p.specialCooldown <= 0) { startSpecial(w, p, i); return true; }
  return false;
}

function stepSpecial(w: GladiatorEnv, p: Player, special: Special, dt: number): void {
  if (special.type === 'dash') {
    if (p.t > special.duration + dt / 2) return;
    const v = special.distance! / special.duration;
    p.x += Math.sin(p.heading) * v * dt;
    p.z += Math.cos(p.heading) * v * dt;
  } else {
    if (p.specialHits >= special.hitAt.length || p.t < special.duration * special.hitAt[p.specialHits]) return;
    p.specialHits++;
  }
  w.special(p, special);
}

export function stepGladiator(w: GladiatorEnv, p: Player, i: Intent, dt: number): void {
  const def = CLASSES[p.cls];
  p.px = p.x; p.pz = p.z;
  p.specialCooldown = Math.max(0, p.specialCooldown - dt);
  p.iframes = Math.max(0, p.iframes - dt);
  p.net = Math.max(0, p.net - dt);
  p.denied = Math.max(0, p.denied - dt);
  p.flash = Math.max(0, p.flash - dt);
  p.comboT = Math.max(0, p.comboT - dt);
  p.sinceSpend += dt;
  p.t += dt;

  const decay = Math.exp(-CFG.combat.knockbackDamping * dt);
  p.x += p.kx * dt; p.z += p.kz * dt;
  p.kx *= decay; p.kz *= decay;

  if (p.action === 'dead') { collideArena(p, CFG.player.radius); p.invulnerable = true; return; }

  let moveScale = 0;
  let turn = false;
  if (p.action === 'stunned') {
    if (p.t >= p.stun) { p.action = 'idle'; p.t = 0; }
  } else if (p.action === 'attack') {
    const hit = def.weapon.hits[p.combo - 1];
    const activeEnd = hit.windup + hit.active;
    const total = activeEnd + hit.recovery;
    moveScale = def.attack.moveFactor;
    if (i.attack && total - p.t <= def.attack.buffer) p.buffered = true;
    if (p.t >= hit.windup && p.t - dt < activeEnd) w.strike(p, hit);
    if (p.t >= activeEnd && tryEvade(w, p, i)) moveScale = 0; // roll cancels the recovery
    else if (p.t >= total) {
      const buffered = p.buffered;
      p.comboT = p.combo < def.weapon.hits.length ? def.attack.comboWindow : 0;
      p.action = 'idle';
      p.t = 0;
      if (buffered) startAttack(w, p, i);
    }
  } else if (p.action === 'roll') {
    if (p.t <= def.roll.duration) {
      const v = def.roll.distance / def.roll.duration;
      p.x += p.rollX * v * dt;
      p.z += p.rollZ * v * dt;
    }
    if (p.t >= def.roll.duration + def.roll.recovery) { p.action = 'idle'; p.t = 0; }
  } else if (p.action === 'special') {
    moveScale = def.special.type === 'dash' ? 0 : def.attack.moveFactor;
    stepSpecial(w, p, def.special, dt);
    if (p.t >= def.special.duration) { p.action = 'idle'; p.t = 0; }
  } else {
    // idle, move, block, netted: free to give orders
    turn = true;
    if (!tryEvade(w, p, i)) {
      if (i.block) {
        if (p.action !== 'block') { p.parryReady = p.sinceBlock >= def.block.perfectRearm; p.action = 'block'; p.t = 0; p.combo = 0; p.comboT = 0; }
        moveScale = def.block.moveFactor;
      } else if (i.attack && p.net <= 0 && startAttack(w, p, i)) {
        turn = false;
      } else {
        moveScale = 1;
        p.action = i.moveX !== 0 || i.moveZ !== 0 ? 'move' : 'idle';
      }
    } else turn = false;
  }

  if (p.net > 0) {
    moveScale = 0;
    if (p.action === 'idle' || p.action === 'move') p.action = 'netted';
  } else if (p.action === 'netted') p.action = 'idle';

  if (moveScale > 0) {
    const speed = def.moveSpeed * w.stats.moveSpeedMult * moveScale;
    p.x += i.moveX * speed * dt;
    p.z += i.moveZ * speed * dt;
  }
  if (turn && Math.hypot(i.aimX - p.x, i.aimZ - p.z) > CFG.player.aimDeadzone) {
    const target = headingTo(p.x, p.z, i.aimX, i.aimZ);
    p.heading = turnToward(p.heading, target, Math.abs(angleDiff(p.heading, target)) * (1 - Math.exp(-CFG.player.turnRate * dt)));
  }

  // Stamina: back after a delay without spending, never while blocking.
  if (p.action !== 'block' && p.sinceSpend >= CFG.stamina.regenDelay) {
    const regen = CFG.stamina.regenPerSec * w.staminaRegenMult;
    p.stamina = Math.min(p.staminaMax, p.stamina + regen * dt);
  }
  p.sinceBlock = p.action === 'block' ? 0 : p.sinceBlock + dt;

  const rollSafe = p.action === 'roll' && p.t >= def.roll.iframeStart && p.t <= def.roll.iframeEnd;
  p.invulnerable = p.iframes > 0 || rollSafe || (p.action === 'special' && def.special.invulnerable);
  collideArena(p, CFG.player.radius);
}
