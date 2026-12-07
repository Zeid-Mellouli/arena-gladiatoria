// Dev-only sound page (/sounds.html under `npm run dev`; the production build never includes it).
import { Sound } from './sound';
import { RECIPES, SWORD, SWORD_DEFAULT, type SoundId, type SwordSound } from './synth';
import type { FxType } from '../../shared/sim/state';

const sound = new Sound();
const board = document.getElementById('board')!;

function section(title: string): HTMLElement {
  const h = document.createElement('h2');
  h.textContent = title;
  const div = document.createElement('div');
  board.append(h, div);
  return div;
}

function button(to: HTMLElement, label: string, play: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = () => { sound.unlock(); play(); };
  to.append(b);
  return b;
}

const TITLES: Record<SwordSound, string> = {
  swing: "Coup d'épée dans l'air", hit: 'Épée sur la chair', hitArmor: "Épée sur l'armure", shing: 'Dégainer (« shing »)',
};
for (const id of Object.keys(TITLES) as SwordSound[]) {
  const div = section(TITLES[id]);
  SWORD[id].forEach((take, i) => {
    const chosen = SWORD_DEFAULT[id] === i + 1;
    const b = button(div, `${i + 1}. ${take.name}${chosen ? ' (par défaut)' : ''}`, () => sound.audition(id, i + 1));
    if (chosen) b.className = 'default';
  });
}

const all = section('Tous les sons du jeu');
for (const id of Object.keys(RECIPES) as SoundId[]) {
  button(all, id, () => {
    // The same calls as the game makes, so the crowd answers too.
    if (id === 'hitArmor') sound.play('hit', true);
    else if (id === 'shing') sound.audition('shing', SWORD_DEFAULT.shing);
    else sound.play(id as FxType);
  });
}

window.addEventListener('keydown', (e) => { if (e.code === 'KeyM' || e.key.toLowerCase() === 'm') sound.toggleMute(); });
