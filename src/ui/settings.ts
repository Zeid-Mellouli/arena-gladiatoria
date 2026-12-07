// Player settings other than the volumes, kept in localStorage when it is available.
const LOW_KEY = 'arena-gladiatoria.performance';
const MUTE_KEY = 'arena-gladiatoria.muted';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Merely reading window.localStorage can throw (blocked cookies, sandboxed frame). */
function browserStore(): Store | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

function load(key: string, store: Store | null): boolean {
  try { return store?.getItem(key) === '1'; } catch { return false; }
}

function save(key: string, on: boolean, store: Store | null): void {
  try { store?.setItem(key, on ? '1' : '0'); } catch { /* full or blocked: not persisted */ }
}

export const loadPerformance = (store = browserStore()): boolean => load(LOW_KEY, store);
export const savePerformance = (on: boolean, store = browserStore()): void => save(LOW_KEY, on, store);
export const loadMuted = (store = browserStore()): boolean => load(MUTE_KEY, store);
export const saveMuted = (on: boolean, store = browserStore()): void => save(MUTE_KEY, on, store);

/** A "performance mode" checkbox. Space ticks it without reaching the game. */
export function performanceBox(label: string, changed: (on: boolean) => void): HTMLLabelElement {
  const row = document.createElement('label');
  row.className = 'perf';
  row.style.cssText = 'pointer-events:auto;cursor:pointer;font-size:14px';
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.dataset.id = 'performance';
  box.checked = loadPerformance();
  box.addEventListener('keydown', (ev) => { if (ev.code === 'Space') ev.stopPropagation(); });
  box.addEventListener('change', () => {
    // Several screens carry the box: keep them in step.
    for (const other of document.querySelectorAll<HTMLInputElement>('input[data-id="performance"]')) other.checked = box.checked;
    savePerformance(box.checked);
    box.blur();
    changed(box.checked);
  });
  row.append(box, ` ${label}`);
  return row;
}
