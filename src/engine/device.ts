// Which machine is this, and does it start in low quality? Values from data/config.json -> mobile.
export interface DeviceInfo { coarse: boolean; cores?: number; memoryGb?: number }
export interface DeviceRules { autoLow: boolean; weakCores: number; weakMemoryGb: number }
export type Tier = 'mobile' | 'weak' | 'desktop';

export function readDevice(): DeviceInfo {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return { coarse: matchMedia('(pointer: coarse)').matches, cores: nav.hardwareConcurrency, memoryGb: nav.deviceMemory };
}

/** A finger as main pointer is a phone or a tablet. Weak needs both few cores and little memory. */
export function deviceTier(d: DeviceInfo, rules: DeviceRules): Tier {
  if (d.coarse) return 'mobile';
  return (d.cores ?? Infinity) <= rules.weakCores && (d.memoryGb ?? Infinity) <= rules.weakMemoryGb ? 'weak' : 'desktop';
}

/** The player's own choice wins. Test runs on a computer always draw in full. */
export function startsLow(tier: Tier, choice: boolean | null, testMode: boolean, rules: DeviceRules): boolean {
  if (choice !== null) return choice;
  return rules.autoLow && (tier === 'mobile' || (tier === 'weak' && !testMode));
}
