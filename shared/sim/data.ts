// Single import point of the tuning and level data used by the rules (pure, no DOM).
import config from '../../data/config.json';
import arena from '../../data/levels/arena.json';
import waves from '../../data/levels/waves.json';

export const CFG = config;
export const ARENA = arena;
export const WAVES = waves.waves;
export const GATE_MIN_DISTANCE = waves.gateMinDistanceFromPlayer;
