// The loading screen of both pages: the spinner is in the HTML, so it shows before any script.
import { say } from '../i18n';

const screen = (): HTMLElement | null => document.getElementById('loading');
const tell = (key: string): void => {
  const line = screen()?.querySelector('p');
  if (line) say(line, key);
};

export function loadingStarted(): void { tell('loading.wait'); }
export function loadingDone(): void { screen()?.remove(); }

/** Runs a start-up step; if it throws, the player is told in their language before the error goes on. */
export function orExplain<T>(step: () => T, key: string): T {
  try { return step(); } catch (error) {
    screen()?.querySelector('.spin')?.remove();
    tell(key);
    throw error;
  }
}
