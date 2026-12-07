// A simple player for tests (window.game.bot): fights through the same intent as the keyboard.
import { CFG } from './data';
import { headingTo, inBand } from './geometry';
import { enemyRadius, facingAngle, shieldUp } from './combat';
import { BOSS_WEAPONS as BW, CLASSES, type Special } from './weapons';
import type { Enemy, Intent, World } from './state';

/** Worth pressing E now? */
function wantsSpecial(w: World, special: Special, target: Enemy, best: number): boolean {
  const p = w.player;
  const aim = headingTo(p.x, p.z, target.x, target.z);
  let near = 0; // enemies the special would reach
  for (const e of w.enemies) {
    if (!e.active || e.action === 'dead' || e.action === 'enter') continue;
    const d = Math.hypot(e.x - p.x, e.z - p.z);
    if (special.type === 'burst' ? d <= special.radius!
      : special.type === 'dash' ? inBand(p.x, p.z, aim, special.distance!, special.width!, e.x, e.z, enemyRadius(e))
        : d <= special.distance! + special.radius! && Math.hypot(e.x - target.x, e.z - target.z) <= special.radius!) near++;
  }
  if (near >= 2) return true;
  // Alone: kept for the Champion (and, for the aimed specials, the shields).
  const reach = special.type === 'burst' ? special.radius! : special.distance!;
  return best < reach && (target.kind === 'boss' || (special.type !== 'burst' && shieldUp(target)));
}

export function botIntent(w: World, i: Intent): void {
  const p = w.player;
  i.moveX = 0; i.moveZ = 0; i.attack = false; i.dodge = false; i.special = false; i.block = false;
  i.pause = false; i.confirm = false; i.card = -1;
  i.nav = 0;
  if (w.screen !== 'play') return;
  const def = CLASSES[p.cls];
  const range = def.weapon.range;
  let target: Enemy | null = null;
  let best = Infinity;
  let threat: Enemy | null = null;
  for (const e of w.enemies) {
    if (!e.active || e.action === 'dead' || e.action === 'enter') continue;
    const d = Math.hypot(e.x - p.x, e.z - p.z);
    if (d < best) { best = d; target = e; }
    if (e.kind !== 'boss' && (e.action === 'windup' || e.action === 'attack') && d < 3.2) threat = e;
  }
  if (!target) { i.aimX = 0; i.aimZ = 0; return; }
  i.aimX = target.x; i.aimZ = target.z;

  const t = w.telegraph;
  if (t.active) {
    const d = Math.hypot(p.x - t.x, p.z - t.z);
    const danger = t.kind === 'band' ? inBand(t.x, t.z, t.heading, BW.thrust.range, BW.thrust.width!, p.x, p.z, 0.8)
      : t.kind === 'disc' ? d < BW.net.range + 0.5
        : d > BW.slam.inner! - 0.2 && d < BW.slam.range + 0.3;
    if (danger) {
      let h: number;
      if (t.kind === 'band') h = t.heading + Math.PI / 2;
      else if (t.kind === 'ring' && d < 3) h = headingTo(p.x, p.z, t.x, t.z);
      else h = d > 0.1 ? headingTo(t.x, t.z, p.x, p.z) : headingTo(p.x, p.z, 0, 0);
      i.moveX = Math.sin(h); i.moveZ = Math.cos(h);
      i.dodge = t.progress > 0.65 && p.stamina >= def.roll.cost;
      return;
    }
  }
  if (p.specialCooldown <= 0 && wantsSpecial(w, def.special, target, best)) {
    i.special = true;
    if (def.special.type !== 'burst') return; // aimed: nothing else may turn it away
  }
  if (threat) { i.aimX = threat.x; i.aimZ = threat.z; i.block = true; return; }
  if (shieldUp(target) && facingAngle(w, target) < CFG.enemies.murmillo.shieldHalfAngleDeg + 5) {
    // Walk around the shield, never into it.
    const h = headingTo(p.x, p.z, target.x, target.z) + (best > 2 ? 0.8 : 1.6);
    if (p.specialCooldown <= 0 && def.special.type === 'burst' && best < def.special.radius!) i.special = true;
    i.moveX = Math.sin(h); i.moveZ = Math.cos(h);
    return;
  }
  if (best > range + enemyRadius(target) - 0.5) {
    const h = headingTo(p.x, p.z, target.x, target.z);
    i.moveX = Math.sin(h); i.moveZ = Math.cos(h);
  }
  // A click every 6 steps keeps the combo going through the input buffer.
  if (best <= range + enemyRadius(target)) i.attack = Math.round(w.time * 60) % 6 === 0;
}
