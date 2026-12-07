// The crowd gauge (0..100) and its favour. Gains also feed the score.
import { CFG } from './data';
import { emit, type World } from './state';

const C = CFG.crowd;
export const CROWD_MAX = 100;

export function scoreMult(w: World): number {
  return w.crowd.favor ? C.favor.scoreMult : 1;
}

/** Style points always score on the raw gain; the gauge ignores them during the favour. */
export function crowdGain(w: World, base: number): void {
  const c = w.crowd;
  const up = CFG.upgrades.find((u) => u.id === 'crowd');
  const points = base * Math.pow(up?.value ?? 1, w.upgrades.levels.crowd ?? 0);
  w.score += Math.round(CFG.score.perCrowdPoint * points * scoreMult(w));
  c.sinceGain = 0;
  if (c.favor) return;
  c.excitement = Math.min(CROWD_MAX, c.excitement + points);
  if (c.excitement >= CROWD_MAX) {
    c.favor = true;
    c.favorLeft = C.favor.duration;
    emit(w, 'favor', w.player.x, w.player.z);
  }
}

export function crowdLose(w: World, points: number): void {
  if (!w.crowd.favor) w.crowd.excitement = Math.max(0, w.crowd.excitement - points);
}

export function crowdKill(w: World): void {
  const double = w.crowd.sinceKill <= C.doubleKillWindow;
  w.crowd.sinceKill = double ? C.doubleKillWindow + 1 : 0; // a pair is rewarded once
  crowdGain(w, C.gain.kill);
  if (double) crowdGain(w, C.gain.doubleKill);
}

export function stepCrowd(w: World, dt: number): void {
  const c = w.crowd;
  c.sinceKill += dt;
  c.sinceGain += dt;
  if (c.favor) {
    c.favorLeft = Math.max(0, c.favorLeft - dt);
    c.excitement = (CROWD_MAX * c.favorLeft) / C.favor.duration;
    if (c.favorLeft <= 0) { c.favor = false; c.excitement = 0; c.sinceGain = 0; }
  } else if (c.sinceGain >= C.idleDelay) {
    c.excitement = Math.max(0, c.excitement - C.idleDrainPerSec * dt);
  }
}
