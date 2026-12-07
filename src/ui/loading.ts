// The loading screen of both pages: the spinner is in the HTML, so it shows before any script.
import { t } from './hud';

const screen = (): HTMLElement | null => document.getElementById('loading');
const say = (text: string): void => {
  const line = screen()?.querySelector('p');
  if (line) line.textContent = text;
};

export function loadingStarted(): void { say(t('loading.wait')); }
export function loadingDone(): void { screen()?.remove(); }

/** Runs a start-up step; if it throws, the player is told in French before the error goes on. */
export function orExplain<T>(step: () => T, key: string): T {
  try { return step(); } catch (error) {
    screen()?.querySelector('.spin')?.remove();
    say(t(key));
    throw error;
  }
}
