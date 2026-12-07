// Retiarius (orbit, token, thrust, retreat), murmillo (shield, arc swing) and the Champion
// (3 telegraphed attacks, second phase).
import { ARENA, CFG, WAVES } from './data';
import { collideArena, headingTo, inArc, inBand, turnToward } from './geometry';
import { damagePlayer, enemyRadius, enemyStats, facingAngle } from './combat';
import { rngFloat, rngRange } from './rng';
import { CLASSES, BOSS_WEAPONS as BW, MURMILLO_WEAPON as MW, RETIARIUS_WEAPON as RW } from './weapons';
import { emit, type BossAttack, type Enemy, type EnemyKind, type World } from './state';

const R = CFG.enemies.retiarius;
const M = CFG.enemies.murmillo;
const B = CFG.boss;
const RH = RW.hits[0];
const MH = MW.hits[0];
const THRUST = BW.thrust.hits[0];
const RAD = Math.PI / 180;
const ATTACKS: readonly BossAttack[] = ['thrust', 'net', 'slam'];
const weights = [0, 0, 0];

/** Takes a free slot (inactive first, then a corpse). Returns null if 8 enemies are alive. */
export function spawnEnemy(w: World, kind: EnemyKind, x: number, z: number, variant: number, hpMult = 1, dmgMult = 1): Enemy | null {
  let e: Enemy | undefined;
  for (const c of w.enemies) if (!c.active) { e = c; break; }
  if (!e) for (const c of w.enemies) if (c.action === 'dead') { e = c; break; }
  if (!e) return null;
  const v = CFG.enemies.variants[variant] ?? CFG.enemies.variants[0];
  e.active = true;
  e.id = w.nextId++;
  e.kind = kind; e.variant = variant;
  e.x = e.px = x; e.z = e.pz = z;
  e.kx = e.kz = 0;
  e.hp = e.hpMax = (kind === 'boss' ? B.hp : CFG.enemies[kind].hp) * hpMult * v.hpMult;
  e.dmgMult = dmgMult * v.dmgMult;
  e.action = kind === 'retiarius' ? 'orbit' : 'walk';
  e.t = 0; e.attack = ''; e.token = false;
  e.cooldown = kind === 'boss' ? 0 : rngRange(w.rng.sim, 0.5, 1.5);
  e.stun = 0; e.lastSwing = 0; e.flash = 0; e.root = 0;
  e.gate = 0; e.goalX = x; e.goalZ = z;
  e.orbitDir = rngFloat(w.rng.sim) < 0.5 ? -1 : 1;
  e.orbitT = rngRange(w.rng.sim, R.orbitSwitchMin, R.orbitSwitchMax);
  e.stuck = 0; e.hitDone = false; e.travelled = 0;
  e.heading = headingTo(x, z, w.player.x, w.player.z);
  if (kind === 'boss') { w.boss.pause = B.pauseMin; w.boss.phase = 1; }
  return e;
}

/** Enemies allowed to attack at the same time in this wave. */
export function attackerLimit(w: World): number {
  const wave = WAVES[w.wave.index - 1];
  return 'maxAttackers' in wave ? Number(wave.maxAttackers) : CFG.limits.maxAttackers;
}

function tokensHeld(w: World): number {
  let held = 0;
  for (const e of w.enemies) if (e.active && e.action !== 'dead' && e.token) held++;
  return held;
}

/** At most attackerLimit() enemies hold a token; the one waiting the longest gets it. */
function grantTokens(w: World): void {
  let held = tokensHeld(w);
  while (held < attackerLimit(w)) {
    let best: Enemy | null = null;
    for (const e of w.enemies) {
      if (!e.active || e.kind !== 'retiarius' || e.action !== 'orbit' || e.token || e.cooldown > 0) continue;
      if (Math.hypot(e.x - w.player.x, e.z - w.player.z) > R.orbitRadius + 3) continue;
      if (!best || e.cooldown < best.cooldown) best = e;
    }
    if (!best) return;
    best.token = true;
    best.action = 'approach';
    best.t = 0;
    held++;
  }
}

function move(e: Enemy, dx: number, dz: number, speed: number, dt: number): void {
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return;
  e.x += (dx / len) * speed * dt;
  e.z += (dz / len) * speed * dt;
}

function stepRetiarius(w: World, e: Enemy, dt: number): void {
  const p = w.player;
  const dx = p.x - e.x, dz = p.z - e.z;
  const d = Math.hypot(dx, dz) || 1e-6;
  const toPlayer = Math.atan2(dx, dz);
  switch (e.action) {
    case 'orbit': {
      e.orbitT -= dt;
      if (e.orbitT <= 0) { e.orbitDir = -e.orbitDir; e.orbitT = rngRange(w.rng.sim, R.orbitSwitchMin, R.orbitSwitchMax); }
      const radial = Math.max(-1, Math.min(1, d - R.orbitRadius));
      const side = Math.abs(radial) < 0.9 ? e.orbitDir * R.orbitSpeedFactor : 0;
      const speed = R.speed * Math.min(1, Math.hypot(radial, side));
      move(e, (dx / d) * radial - (dz / d) * side, (dz / d) * radial + (dx / d) * side, speed, dt);
      e.heading = turnToward(e.heading, toPlayer, 8 * dt);
      break;
    }
    case 'approach':
      e.heading = turnToward(e.heading, toPlayer, 10 * dt);
      if (d <= R.attackRange) { e.action = 'windup'; e.t = 0; e.hitDone = false; emit(w, 'windup', e.x, e.z); }
      else if (e.t >= CFG.enemies.tokenTimeout) { e.action = 'orbit'; e.t = 0; e.token = false; e.cooldown = 1; }
      else move(e, dx, dz, R.speed, dt);
      break;
    case 'windup':
      if (e.t < RH.windup - R.trackUntil) e.heading = turnToward(e.heading, toPlayer, 8 * dt);
      if (e.t >= RH.windup) { e.action = 'attack'; e.t = 0; }
      break;
    case 'attack':
      if (!e.hitDone && inBand(e.x, e.z, e.heading, RW.range, RW.width!, p.x, p.z, CFG.player.radius)) {
        e.hitDone = true;
        damagePlayer(w, RH.damage * e.dmgMult, e.x, e.z, true, RH.knockback, e);
      }
      if (e.action === 'attack' && e.t >= RH.active) { e.action = 'recovery'; e.t = 0; } // a parry may have staggered it
      break;
    case 'recovery':
      if (e.t >= RH.recovery) { e.action = 'retreat'; e.t = 0; e.token = false; e.cooldown = R.cooldown; }
      break;
    case 'retreat':
      move(e, -dx, -dz, R.speed, dt);
      if (e.t >= R.retreat / R.speed) { e.action = 'orbit'; e.t = 0; }
      break;
    case 'stunned':
      if (e.t >= e.stun) { e.action = 'orbit'; e.t = 0; }
      break;
    default:
      break;
  }
}

function stepMurmillo(w: World, e: Enemy, dt: number): void {
  const p = w.player;
  const d = Math.hypot(p.x - e.x, p.z - e.z);
  const toPlayer = headingTo(e.x, e.z, p.x, p.z);
  const turn = M.turnRateDeg * RAD * dt;
  switch (e.action) {
    case 'walk': {
      e.heading = turnToward(e.heading, toPlayer, turn);
      const full = tokensHeld(w) >= attackerLimit(w);
      if (full) { // waits its turn: circles out of reach, shield toward the gladiator
        const radial = Math.max(-1, Math.min(1, d - M.holdRadius));
        const side = e.orbitDir * (1 - Math.abs(radial));
        const nx = (p.x - e.x) / (d || 1), nz = (p.z - e.z) / (d || 1);
        move(e, nx * radial - nz * side, nz * radial + nx * side, M.speed, dt);
        break;
      }
      if (d > M.attackRange * 0.8) move(e, Math.sin(e.heading), Math.cos(e.heading), M.speed, dt);
      if (d > M.attackRange || e.cooldown > 0 || facingAngle(w, e) > MW.arcDeg! / 2) break;
      e.token = true;
      e.action = 'windup';
      e.t = 0;
      e.hitDone = false;
      emit(w, 'windup', e.x, e.z);
      break;
    }
    case 'windup':
      if (e.t < MH.windup - M.trackUntil) e.heading = turnToward(e.heading, toPlayer, turn);
      if (e.t >= MH.windup) { e.action = 'attack'; e.t = 0; }
      break;
    case 'attack':
      if (!e.hitDone && d <= MW.range + CFG.player.radius && inArc(e, e.heading, p.x, p.z, MW.arcDeg!)) {
        e.hitDone = true;
        damagePlayer(w, MH.damage * e.dmgMult, e.x, e.z, true, MH.knockback, e);
      }
      if (e.action === 'attack' && e.t >= MH.active) { e.action = 'recovery'; e.t = 0; }
      break;
    case 'recovery':
      if (e.t >= MH.recovery) { e.action = 'walk'; e.t = 0; e.token = false; e.cooldown = M.cooldown; }
      break;
    case 'stunned':
      if (e.t >= e.stun) { e.action = 'walk'; e.t = 0; e.cooldown = Math.max(e.cooldown, 0.6); }
      break;
    default:
      break;
  }
}

/** Weighted by distance, never beyond maxRepeat times in a row. */
export function chooseBossAttack(w: World, distance: number): BossAttack {
  const band = distance < B.weights.bands[0] ? 0 : distance < B.weights.bands[1] ? 1 : 2;
  const [last, before] = w.boss.history;
  let total = 0;
  for (let i = 0; i < ATTACKS.length; i++) {
    const a = ATTACKS[i];
    const repeated = B[a].maxRepeat === 1 ? last === a : last === a && before === a;
    weights[i] = repeated ? 0 : B.weights[a][band];
    total += weights[i];
  }
  let pick: BossAttack = last === 'thrust' ? 'slam' : 'thrust';
  if (total > 0) {
    let r = rngFloat(w.rng.sim) * total;
    for (let i = 0; i < ATTACKS.length; i++) {
      if (weights[i] <= 0) continue;
      pick = ATTACKS[i];
      r -= weights[i];
      if (r < 0) break;
    }
  }
  w.boss.history[1] = last;
  w.boss.history[0] = pick;
  return pick;
}

function startBossAttack(w: World, e: Enemy, attack: BossAttack): void {
  const t = w.telegraph;
  e.action = 'windup';
  e.t = 0;
  e.attack = attack;
  e.token = true;
  e.hitDone = false;
  e.travelled = 0;
  e.heading = headingTo(e.x, e.z, w.player.x, w.player.z);
  t.active = true;
  t.attack = attack;
  t.kind = attack === 'thrust' ? 'band' : attack === 'net' ? 'disc' : 'ring';
  t.x = attack === 'net' ? w.player.x : e.x;
  t.z = attack === 'net' ? w.player.z : e.z;
  t.heading = e.heading;
  t.t = 0;
  t.lead = BW[attack].hits[0].windup;
  t.progress = 0;
  emit(w, 'windup', e.x, e.z);
}

/** End of a telegraph: net and slam strike at once, thrust starts its dash. */
function strike(w: World, e: Enemy): void {
  const p = w.player;
  const t = w.telegraph;
  t.active = false;
  e.t = 0;
  if (e.attack === 'thrust') { e.action = 'attack'; return; }
  if (e.attack === 'net') {
    if (Math.hypot(p.x - t.x, p.z - t.z) <= BW.net.range && damagePlayer(w, BW.net.hits[0].damage * e.dmgMult, t.x, t.z, false, BW.net.hits[0].knockback) === 'hit') {
      p.net = B.net.netDuration;
      if (w.boss.phase === 2 && B.phase2NetThenThrust) {
        w.boss.history[1] = w.boss.history[0];
        w.boss.history[0] = 'thrust';
        startBossAttack(w, e, 'thrust');
        return;
      }
    }
  } else {
    const d = Math.hypot(p.x - e.x, p.z - e.z);
    if (d >= BW.slam.inner! && d <= BW.slam.range) damagePlayer(w, BW.slam.hits[0].damage * e.dmgMult, e.x, e.z, false, BW.slam.hits[0].knockback);
  }
  e.action = 'recovery';
}

function stepBoss(w: World, e: Enemy, dt: number): void {
  const p = w.player;
  const t = w.telegraph;
  const d = Math.hypot(p.x - e.x, p.z - e.z);
  switch (e.action) {
    case 'walk':
      e.heading = turnToward(e.heading, headingTo(e.x, e.z, p.x, p.z), (B.turnRateDeg * Math.PI / 180) * dt);
      if (d > B.radius + CFG.player.radius + 0.5) move(e, p.x - e.x, p.z - e.z, B.speed, dt);
      w.boss.pause -= dt;
      if (w.boss.pause <= 0) startBossAttack(w, e, chooseBossAttack(w, d));
      break;
    case 'windup':
      t.t += dt;
      t.progress = Math.min(1, t.t / t.lead);
      if (t.t >= t.lead) strike(w, e);
      break;
    case 'attack': {
      // Thrust dash along the frozen direction; the trident tip reaches ahead of the body.
      const speed = B.thrust.dashDistance / THRUST.active;
      e.x += Math.sin(e.heading) * speed * dt;
      e.z += Math.cos(e.heading) * speed * dt;
      e.travelled += speed * dt;
      const reach = Math.min(BW.thrust.range, e.travelled + B.thrust.tipLength + B.radius);
      if (!e.hitDone && inBand(t.x, t.z, t.heading, reach, BW.thrust.width!, p.x, p.z, CFG.player.radius)) {
        e.hitDone = true;
        damagePlayer(w, THRUST.damage * e.dmgMult, t.x, t.z, true, THRUST.knockback, e);
      }
      if (e.action === 'attack' && e.t >= THRUST.active) { e.action = 'recovery'; e.t = 0; }
      break;
    }
    case 'recovery':
      if (e.attack !== '' && e.t >= BW[e.attack].hits[0].recovery) {
        e.action = 'walk';
        e.t = 0;
        e.attack = '';
        e.token = false;
        w.boss.pause = rngRange(w.rng.sim, B.pauseMin, B.pauseMax) * (w.boss.phase === 2 ? B.phase2PauseFactor : 1);
      }
      break;
    case 'roar':
    case 'stunned':
      if (e.t >= (e.action === 'roar' ? B.roarDuration : e.stun)) {
        e.action = 'walk';
        e.t = 0;
        w.boss.pause = B.pauseMin * (w.boss.phase === 2 ? B.phase2PauseFactor : 1);
      }
      break;
    default:
      break;
  }
}

const SEP = CFG.enemies.separation;

/** Room an enemy's body takes among the others: its hit radius plus the width of its gear. */
export const bodyRadius = (e: Enemy): number => enemyRadius(e) + SEP.padding;

/** Moves two enemies apart by `amount` along their axis; the heavier one moves less. */
function pushApart(a: Enemy, b: Enemy, nx: number, nz: number, amount: number): void {
  const ma = enemyStats(a).mass, mb = enemyStats(b).mass;
  const share = mb / (ma + mb);
  a.x -= nx * amount * share; a.z -= nz * amount * share;
  b.x += nx * amount * (1 - share); b.z += nz * amount * (1 - share);
}

/**
 * One pass over the living pairs. `soft` > 0: gentle steering away from close neighbours (m moved this
 * step at contact); 0: removes the overlap itself.
 */
function spread(w: World, soft: number): void {
  const list = w.enemies;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!a.active || a.action === 'dead') continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (!b.active || b.action === 'dead') continue;
      const dx = b.x - a.x, dz = b.z - a.z;
      const min = bodyRadius(a) + bodyRadius(b);
      // Those waiting their turn spread out around the ring; attackers only avoid touching.
      const range = !a.token && !b.token ? SEP.ringRange : SEP.steerRange;
      const reach = soft > 0 ? min + range : min;
      const d = Math.hypot(dx, dz);
      if (d >= reach) continue;
      // Same spot: pick a direction from the pair's slots, so a stack fans out.
      const angle = i * 2.4 + j;
      const nx = d > 1e-6 ? dx / d : Math.cos(angle), nz = d > 1e-6 ? dz / d : Math.sin(angle);
      pushApart(a, b, nx, nz, soft > 0 ? soft * Math.min(1, (reach - d) / range) : min - d);
    }
  }
}

/** Enemies never overlap each other, and share their overlap with the player by mass. */
function separate(w: World, dt: number): void {
  const p = w.player;
  const solid = p.action !== 'roll' && p.action !== 'dead' && !(p.action === 'special' && CLASSES[p.cls].special.type === 'dash');
  spread(w, SEP.steerSpeed * dt);
  for (let pass = 0; pass < SEP.passes; pass++) {
    for (const a of w.enemies) {
      if (!a.active || a.action === 'dead' || a.action === 'enter') continue;
      if (solid) {
        const dx = a.x - p.x, dz = a.z - p.z;
        const min = enemyRadius(a) + CFG.player.radius;
        const d = Math.hypot(dx, dz);
        if (d < min) {
          const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0;
          const share = CFG.player.mass / (CFG.player.mass + enemyStats(a).mass);
          const over = min - d;
          a.x += nx * over * share; a.z += nz * over * share;
          p.x -= nx * over * (1 - share); p.z -= nz * over * (1 - share);
        }
      }
      collideArena(a, enemyRadius(a));
    }
    spread(w, 0); // last, so walls and the player never leave two enemies stacked
  }
  collideArena(p, CFG.player.radius);
}

export function stepEnemies(w: World, dt: number): void {
  const calm = w.player.action === 'dead';
  if (!calm) grantTokens(w);
  for (const e of w.enemies) {
    if (!e.active) continue;
    e.px = e.x; e.pz = e.z;
    e.t += dt;
    e.flash = Math.max(0, e.flash - dt);
    e.root = Math.max(0, e.root - dt);
    if (e.action === 'dead') {
      if (e.t >= CFG.enemies.corpseTime) e.active = false;
      continue;
    }
    if (calm) continue;
    e.cooldown -= dt;
    const speed = enemyStats(e).speed;
    if (e.action === 'enter') {
      // Walks through the open gate, ignoring the wall, then joins the fight.
      e.heading = headingTo(e.x, e.z, e.goalX, e.goalZ);
      if (Math.hypot(e.goalX - e.x, e.goalZ - e.z) <= speed * dt || e.t >= CFG.enemies.leashDelay) {
        e.x = e.goalX; e.z = e.goalZ;
        e.action = e.kind === 'retiarius' ? 'orbit' : 'walk';
        e.t = 0;
      } else move(e, e.goalX - e.x, e.goalZ - e.z, speed, dt);
      w.gates[e.gate] = Math.max(w.gates[e.gate], 0.5);
      continue;
    }
    const decay = Math.exp(-CFG.combat.knockbackDamping * dt);
    e.x += e.kx * dt; e.z += e.kz * dt;
    e.kx *= decay; e.kz *= decay;
    const ox = e.x, oz = e.z;
    if (e.kind === 'boss') stepBoss(w, e, dt);
    else if (e.kind === 'murmillo') stepMurmillo(w, e, dt);
    else stepRetiarius(w, e, dt);
    // Rooted: it still turns and strikes, but its feet stay put (a charge already begun goes on).
    if (e.root > 0 && !(e.kind === 'boss' && e.action === 'attack')) { e.x = ox; e.z = oz; }
    collideArena(e, enemyRadius(e));

    // Anti soft-lock: far from the player and not getting anywhere for leashDelay -> back at a gate.
    const far = Math.hypot(e.x - w.player.x, e.z - w.player.z) > R.orbitRadius + 3;
    const still = Math.hypot(e.x - e.px, e.z - e.pz) < speed * dt * 0.2;
    e.stuck = far && still && e.root <= 0 ? e.stuck + dt : 0;
    if (e.stuck >= CFG.enemies.leashDelay) {
      const gate = ARENA.gates[e.gate];
      e.x = e.px = gate.entry.x; e.z = e.pz = gate.entry.z;
      e.stuck = 0;
    }
  }
  separate(w, dt);
}
