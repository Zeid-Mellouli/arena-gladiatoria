// Phones and small windows: the style sheet, no page zoom, and the room the 3D view gets. A large
// desktop window matches none of the sheet's queries and keeps its canvas and its camera.
import './styles.css';
import type { ArenaCamera } from '../engine/camera';

export interface FitRules { fitAspect: number; maxZoomOut: number }
interface View { resize(): void; readonly camera: { readonly aspect: number } }

const PORTRAIT = '(max-width:900px) and (orientation:portrait)';
const SHORT = '(max-height:520px) and (orientation:landscape)';
const GAP = 6;

/** Keeps the 3D view clear of the stands' panels. True when the canvas gave up some room. */
function dock(canvas: HTMLCanvasElement, bets: HTMLElement, stands: HTMLElement, fighters: HTMLElement): boolean {
  const shown = (e: HTMLElement): DOMRect | null => {
    if (!e.closest('[data-screen="fight"]')) return null;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? r : null;
  };
  if (matchMedia(PORTRAIT).matches) {
    const below = [shown(bets), shown(stands)].filter((r) => r !== null);
    if (!below.length) return false;
    const top = Math.round((shown(fighters)?.bottom ?? 0) + GAP);
    const bottom = Math.floor(Math.min(...below.map((r) => r.top)) - GAP);
    canvas.style.marginTop = `${top}px`;
    canvas.style.height = `${Math.max(1, bottom - top)}px`;
    return true;
  }
  const side = matchMedia(SHORT).matches && bets.querySelector('.form.open') ? shown(bets) : null;
  if (!side) return false;
  canvas.style.width = `${Math.floor(side.left - GAP)}px`;
  return true;
}

/** `hud` is given by the online game, whose panels the view must avoid. */
export function mobileLayout(gfx: View, canvas: HTMLCanvasElement, cameras: ArenaCamera[], rules: FitRules, hud?: HTMLElement): void {
  // iOS ignores user-scalable=no: its pinch gesture is cancelled here.
  document.addEventListener('gesturestart', (ev) => ev.preventDefault());
  const find = (id: string): HTMLElement | null => hud?.querySelector<HTMLElement>(`[data-id="${id}"]`) ?? null;
  const bets = find('bets');
  const stands = find('stands');
  const fighters = find('fighters');
  const touch = matchMedia('(pointer: coarse)');
  const fit = (): void => {
    canvas.style.width = canvas.style.height = canvas.style.marginTop = '';
    const docked = bets && stands && fighters ? dock(canvas, bets, stands, fighters) : false;
    gfx.resize();
    const k = touch.matches || docked ? Math.min(rules.maxZoomOut, Math.max(1, rules.fitAspect / gfx.camera.aspect)) : 1;
    for (const c of cameras) c.setZoomOut(k);
  };
  addEventListener('resize', fit);
  if (bets && stands && fighters) {
    const watch = new ResizeObserver(fit);
    for (const e of [bets, stands, fighters]) watch.observe(e);
  }
  fit();
}
