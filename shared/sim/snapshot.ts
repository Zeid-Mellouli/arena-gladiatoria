// Read-only copy of the world for window.game.state (built on demand, never per frame).
import { WAVES } from './data';
import { shieldUp } from './combat';
import { aliveCount, queuedCount, type World } from './state';

export function snapshot(w: World) {
  const p = w.player;
  const enemies = w.enemies
    .filter((e) => e.active && e.action !== 'dead')
    .map((e) => ({ id: e.id, kind: e.kind, x: e.x, z: e.z, hp: e.hp, action: e.action, attack: e.attack, token: e.token, shieldUp: shieldUp(e) }));
  const boss = enemies.find((e) => e.kind === 'boss');
  const t = w.telegraph;
  return {
    screen: w.screen,
    time: w.time,
    seed: w.seed,
    wave: { index: w.wave.index, total: WAVES.length, phase: w.wave.phase, alive: aliveCount(w), queued: queuedCount(w) },
    classSelected: w.selected,
    player: {
      class: p.cls, x: p.x, z: p.z, hp: p.hp, hpMax: p.hpMax, stamina: p.stamina, action: p.action, combo: p.combo,
      specialCooldown: p.specialCooldown, invulnerable: p.invulnerable,
    },
    enemies,
    boss: boss ? { ...boss, phase: w.boss.phase } : null,
    crowd: { excitement: w.crowd.excitement, favor: w.crowd.favor, favorLeft: w.crowd.favorLeft },
    telegraphs: t.active ? [{ kind: t.kind, attack: t.attack, progress: t.progress, lead: t.lead }] : [],
    upgrades: { offered: [...w.upgrades.offered], taken: [...w.upgrades.taken], levels: { ...w.upgrades.levels } },
    score: w.score,
    kills: w.kills,
  };
}
