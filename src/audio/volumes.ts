// Player volume settings (0..1 per slider), kept in localStorage when it is available.
export const CHANNELS = ['master', 'effects', 'crowd'] as const;
export type Channel = (typeof CHANNELS)[number];
export type Volumes = Record<Channel, number>;

export const STORAGE_KEY = 'arena-gladiatoria.volumes';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Merely reading window.localStorage can throw (blocked cookies, sandboxed frame). */
function browserStore(): Store | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

const valid = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1;

export function loadVolumes(defaults: Volumes, store: Store | null = browserStore()): Volumes {
  const out = { ...defaults };
  try {
    const saved = JSON.parse(store?.getItem(STORAGE_KEY) ?? 'null') as Partial<Record<Channel, unknown>> | null;
    for (const c of CHANNELS) { const v = saved?.[c]; if (valid(v)) out[c] = v; }
  } catch { /* unreadable: keep the defaults */ }
  return out;
}

export function saveVolumes(v: Volumes, store: Store | null = browserStore()): void {
  try { store?.setItem(STORAGE_KEY, JSON.stringify(v)); } catch { /* full or blocked: not persisted */ }
}

/** Squared so the change is spread over the whole travel of the slider. */
export const sliderGain = (v: number): number => v * v;
