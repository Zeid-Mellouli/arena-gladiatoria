// Offer of 3 upgrades from the dedicated rng stream, and their effect.
import { CFG } from './data';
import { rngFloat, seedUpgradeOffer } from './rng';
import type { World } from './state';

export function drawOffer(w: World): void {
  seedUpgradeOffer(w.rng, w.seed, w.upgrades.offers++);
  const pool = CFG.upgrades.filter((u) => u.weight > 0 && w.upgrades.levels[u.id] < u.max);
  const out = w.upgrades.offered;
  out.length = 0;
  while (out.length < CFG.upgradeOffer.count && pool.length > 0) {
    let r = rngFloat(w.rng.upgrades) * pool.reduce((s, u) => s + u.weight, 0);
    let i = 0;
    while (i < pool.length - 1 && r >= pool[i].weight) r -= pool[i++].weight;
    out.push(pool[i].id);
    pool.splice(i, 1);
  }
}

export function applyUpgrade(w: World, id: string): void {
  const u = CFG.upgrades.find((c) => c.id === id);
  if (!u || w.upgrades.levels[id] >= u.max) return;
  w.upgrades.levels[id]++;
  w.upgrades.taken.push(id);
  const p = w.player;
  const s = w.stats;
  switch (u.stat) {
    case 'damageMult': s.damageMult += u.value; break;
    case 'moveSpeedMult': s.moveSpeedMult += u.value; break;
    case 'specialCooldownMult': s.specialCooldownMult *= u.value; break;
    case 'blockCostMult': s.blockCostMult *= u.value; break;
    case 'hpMax': p.hpMax += u.value; p.hp = Math.min(p.hpMax, p.hp + (u.heal ?? 0)); break;
    case 'staminaMax': p.staminaMax += u.value; break;
    default: break;
  }
}
