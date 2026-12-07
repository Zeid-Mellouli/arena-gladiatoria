// Damage in both directions.
import { CFG } from './data';
import { angleDiff, inArc, headingTo } from './geometry';
import { crowdGain, crowdKill, crowdLose, scoreMult } from './crowd';
import { CLASSES } from './weapons';
import { emit, setScreen, type Enemy, type World } from './state';

export function enemyStats(e: Enemy): { radius: number; mass: number; speed: number } {
  return e.kind === 'boss' ? CFG.boss : CFG.enemies[e.kind];
}

export function enemyRadius(e: Enemy): number {
  return enemyStats(e).radius;
}

/** The murmillo's shield is raised unless it recovers from its swing or is stunned. */
export function shieldUp(e: Enemy): boolean {
  return e.kind === 'murmillo' && e.action !== 'recovery' && e.action !== 'stunned' && e.action !== 'dead';
}

/** Angle (degrees) between the enemy's facing and the direction to the player. */
export function facingAngle(w: World, e: Enemy): number {
  return Math.abs(angleDiff(e.heading, headingTo(e.x, e.z, w.player.x, w.player.z))) * 180 / Math.PI;
}

/** Interrupts the enemy for `duration` seconds. */
export function stagger(w: World, e: Enemy, duration: number): void {
  if (e.kind === 'boss') w.telegraph.active = false;
  e.action = 'stunned';
  e.t = 0;
  e.stun = duration;
  e.attack = '';
  e.token = false;
}

/**
 * A player blow. `interrupt`: it also staggers a murmillo (finisher, special). `stun` > 0 (heavy
 * weapons) staggers any enemy but the Champion that long. False if it did nothing.
 */
export function damageEnemy(w: World, e: Enemy, amount: number, knockback: number, interrupt = false, stun = 0): boolean {
  if (!e.active || e.action === 'dead' || e.action === 'roar') return false;
  const dealt = amount * (w.crowd.favor ? CFG.crowd.favor.damageMult : 1);
  e.hp -= dealt;
  e.flash = 0.15;
  w.hitStop = CFG.feel.hitStop;
  emit(w, 'hit', e.x, e.z, Math.round(dealt), e.kind !== 'retiarius');
  if (e.hp <= 0) { killEnemy(w, e); return true; }
  if (e.kind === 'boss') { // the Champion is never interrupted or pushed
    if (w.boss.phase === 1 && e.hp <= e.hpMax * CFG.boss.phase2At) startPhase2(w, e);
    return true;
  }
  if (e.kind === 'murmillo') {
    if (!interrupt && stun <= 0) return true;
    stagger(w, e, Math.max(stun, CFG.enemies.murmillo.stun));
  } else {
    stagger(w, e, Math.max(stun, CFG.enemies.retiarius.stunOnHit));
    e.cooldown = Math.max(e.cooldown, 0.6);
  }
  if (knockback > 0) {
    const h = headingTo(w.player.x, w.player.z, e.x, e.z);
    const v = knockback * CFG.combat.knockbackDamping;
    e.kx = Math.sin(h) * v;
    e.kz = Math.cos(h) * v;
  }
  return true;
}

function startPhase2(w: World, e: Enemy): void {
  w.boss.phase = 2;
  w.boss.summon = true;
  w.boss.message = CFG.feel.phase2Message;
  w.telegraph.active = false;
  e.action = 'roar';
  e.t = 0;
  e.attack = '';
  e.token = false;
  emit(w, 'roar', e.x, e.z);
}

export function killEnemy(w: World, e: Enemy): void {
  if (!e.active || e.action === 'dead') return;
  e.hp = 0;
  e.action = 'dead';
  e.t = 0;
  e.token = false;
  e.attack = '';
  w.kills++;
  w.score += CFG.score.kill[e.kind] * scoreMult(w);
  crowdKill(w);
  emit(w, 'kill', e.x, e.z);
  if (e.kind === 'boss') {
    w.telegraph.active = false;
    w.boss.summon = false;
    for (const other of w.enemies) if (other !== e) killEnemy(w, other); // the escort gives up with him
  }
}

export type HitResult = 'ignored' | 'blocked' | 'parried' | 'broken' | 'hit';

/**
 * An enemy blow coming from (fromX, fromZ). `knockback` in metres.
 * Invulnerability ignores it; a frontal block pays it in stamina when blockable.
 */
export function damagePlayer(w: World, amount: number, fromX: number, fromZ: number, blockable: boolean, knockback: number, attacker: Enemy | null = null): HitResult {
  const p = w.player;
  const guard = CLASSES[p.cls].block;
  if (p.action === 'dead' || w.endT >= 0) return 'ignored';
  if (p.invulnerable) {
    if (p.action === 'roll' && p.iframes <= 0 && !p.dodged) { // close dodge: the roll saved us
      p.dodged = true;
      crowdGain(w, CFG.crowd.gain.closeDodge);
      emit(w, 'dodge', p.x, p.z);
    }
    return 'ignored';
  }
  if (blockable && p.action === 'block' && inArc(p, p.heading, fromX, fromZ, guard.arcDeg)) {
    const cost = amount * guard.staminaPerDamage * w.stats.blockCostMult;
    if (p.parryReady && p.t <= guard.perfectWindow) {
      if (attacker) stagger(w, attacker, attacker.kind === 'boss' ? CFG.boss.perfectStagger : guard.perfectStagger);
      crowdGain(w, CFG.crowd.gain.perfectBlock);
      emit(w, 'parry', p.x, p.z);
      return 'parried';
    }
    p.sinceSpend = 0;
    emit(w, 'block', p.x, p.z);
    if (p.stamina >= cost) { p.stamina -= cost; return 'blocked'; }
    p.stamina = 0;
    p.denied = CFG.ui.deniedBlink;
    p.action = 'stunned';
    p.t = 0;
    p.stun = guard.guardBreakStun;
    return 'broken';
  }
  w.wave.hit = true;
  crowdLose(w, CFG.crowd.loss.hurt);
  w.hitStop = CFG.feel.hitStop;
  emit(w, 'hurt', p.x, p.z, Math.round(amount));
  p.flash = 0.2;
  if (!w.god) p.hp = Math.max(0, p.hp - amount);
  p.iframes = CFG.hurt.iframes;
  p.invulnerable = true;
  p.combo = 0; p.comboT = 0; p.buffered = false;
  const h = headingTo(fromX, fromZ, p.x, p.z);
  const v = knockback * CFG.combat.knockbackDamping;
  p.kx = Math.sin(h) * v;
  p.kz = Math.cos(h) * v;
  p.t = 0;
  if (p.hp <= 0) {
    p.action = 'dead';
    w.telegraph.active = false;
    w.endT = CFG.flow.defeatDelay;
    if (w.screen !== 'play') setScreen(w, 'play');
  } else {
    p.action = 'stunned';
    p.stun = CFG.hurt.stun;
  }
  return 'hit';
}
