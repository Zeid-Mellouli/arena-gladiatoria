// "How to play": three short pages with pictures taken from the game (tools/guide-shots.mjs), shown
// at the first launch of each mode and reopened by the "?" button. It lives outside #hud, which is
// inert while it is open, and keeps every key to itself. Styles: styles.css (.guide).
import { applyTexts, getLang, onLang, say, t } from '../i18n';
import { params, testMode } from '../engine/hook';
import { CFG } from '../../shared/sim/data';

export type GuideMode = 'solo' | 'online';

/** Figures the guide quotes, from data/config.json. */
const FIGURES = { minutes: CFG.online.matchSeconds / 60 };

const PICTURES = import.meta.glob<string>('../../assets/guide/*.jpg', { eager: true, query: '?url', import: 'default' });

interface Page {
  title: string;
  /** `{lang}` in the name: the picture holds texts of the game. */
  picture: string;
  alt: string;
  lines: readonly string[];
}

const controls = (touch: boolean): Page => ({
  title: 'guide.controls',
  picture: touch ? 'touch-{lang}' : 'fight',
  alt: touch ? 'guide.alt.touch' : 'guide.alt.fight',
  lines: ['controls.move', 'controls.aim', 'controls.attack', 'controls.block', 'controls.dodge', 'controls.special'],
});

function pagesOf(mode: GuideMode, touch: boolean): Page[] {
  return mode === 'solo' ? [
    { title: 'guide.solo.goal', picture: 'boss', alt: 'guide.alt.boss', lines: ['guide.solo.waves', 'guide.solo.upgrade'] },
    controls(touch),
    { title: 'guide.solo.tips', picture: 'warning', alt: 'guide.alt.warning', lines: ['guide.solo.ring', 'guide.solo.crowd'] },
  ] : [
    { title: 'guide.online.goal', picture: 'duel', alt: 'guide.alt.duel', lines: ['guide.online.room', 'guide.online.last'] },
    controls(touch),
    { title: 'guide.online.stands', picture: 'stands-{lang}', alt: 'guide.alt.stands', lines: ['guide.online.vote', 'guide.online.bet', 'bet.notice'] },
  ];
}

const seenKey = (mode: GuideMode): string => `arena-gladiatoria.guide.${mode}`;

// Storage can throw (blocked cookies, sandboxed frame): the guide then comes back at the next launch.
function seen(mode: GuideMode): boolean {
  try { return localStorage.getItem(seenKey(mode)) === '1'; } catch { return false; }
}

function remember(mode: GuideMode, on: boolean): void {
  try {
    if (on) localStorage.setItem(seenKey(mode), '1');
    else localStorage.removeItem(seenKey(mode));
  } catch { /* not kept */ }
}

/** The round "?" that reopens the guide. */
export function helpButton(open: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'help';
  b.dataset.id = 'help';
  b.textContent = '?';
  b.dataset.i18nLabel = 'guide.open';
  b.setAttribute('aria-label', t('guide.open'));
  b.addEventListener('click', () => { b.blur(); open(); });
  return b;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, parent: HTMLElement, className = '', id = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (id) e.dataset.id = id;
  parent.appendChild(e);
  return e;
}

export class Guide {
  private readonly root = document.createElement('div');
  private readonly heading: HTMLElement;
  private readonly content: HTMLElement;
  private readonly picture: HTMLImageElement;
  private readonly lines: HTMLElement;
  private readonly never: HTMLInputElement;
  private readonly prev: HTMLButtonElement;
  private readonly count: HTMLElement;
  private readonly next: HTMLButtonElement;
  private readonly pages: Page[];
  private page = 0;
  private shown = false;

  constructor(private readonly hud: HTMLElement, private readonly mode: GuideMode, touch: boolean) {
    this.pages = pagesOf(mode, touch);
    this.root.className = 'guide';
    this.root.dataset.id = 'guide';
    this.root.hidden = true;
    const card = make('div', this.root, 'card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'guide-title');
    const head = make('header', card);
    this.heading = make('h2', head, '', 'guideTitle');
    this.heading.id = 'guide-title';
    const close = make('button', head, 'close', 'guideClose');
    close.type = 'button';
    close.dataset.i18nLabel = 'guide.close';
    close.addEventListener('click', () => this.close());
    this.content = make('div', card, 'content', 'guideContent');
    this.picture = make('img', this.content, '', 'guidePicture');
    this.lines = make('ul', this.content, '', 'guideLines');
    const foot = make('footer', card);
    const label = make('label', foot);
    this.never = make('input', label, '', 'guideNever');
    this.never.type = 'checkbox';
    this.never.checked = true;
    say(make('span', label), 'guide.never');
    const nav = make('nav', foot);
    this.prev = make('button', nav, '', 'guidePrev');
    this.prev.type = 'button';
    say(this.prev, 'guide.prev');
    this.prev.addEventListener('click', () => this.turn(-1));
    this.count = make('span', nav, '', 'guideCount');
    this.next = make('button', nav, '', 'guideNext');
    this.next.type = 'button';
    this.next.addEventListener('click', () => {
      if (this.page === this.pages.length - 1) this.close();
      else this.turn(1);
    });
    document.body.appendChild(this.root);
    onLang(() => this.render());
    this.render();
  }

  /** At launch: once per mode. Never under ?test=1 unless ?guide=1 asks; ?guide=0 silences it. */
  firstLaunch(): void {
    const asked = params.get('guide');
    if (asked === '0' || (testMode && asked !== '1') || seen(this.mode)) return;
    this.open();
  }

  open(): void {
    this.page = 0;
    this.render();
    if (this.shown) return;
    this.shown = true;
    this.root.hidden = false;
    this.hud.inert = true;
    window.addEventListener('keydown', this.onKey, true);
    this.next.focus();
  }

  /** `byPlayer` false: the game takes the screen back, nothing is remembered. */
  close(byPlayer = true): void {
    if (!this.shown) return;
    this.shown = false;
    this.root.hidden = true;
    this.hud.inert = false;
    window.removeEventListener('keydown', this.onKey, true);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (byPlayer) remember(this.mode, this.never.checked);
  }

  private turn(by: number): void {
    this.page = Math.max(0, Math.min(this.pages.length - 1, this.page + by));
    this.render();
    // A button that has just been disabled loses the focus.
    if (this.prev.disabled && document.activeElement !== this.next) this.next.focus();
  }

  private render(): void {
    const page = this.pages[this.page];
    say(this.heading, page.title);
    const url = PICTURES[`../../assets/guide/${page.picture.replace('{lang}', getLang())}.jpg`];
    this.picture.hidden = !url;
    if (url && this.picture.getAttribute('src') !== url) this.picture.src = url;
    this.picture.alt = t(page.alt);
    this.lines.replaceChildren();
    for (const key of page.lines) say(make('li', this.lines), key, FIGURES);
    this.prev.disabled = this.page === 0;
    say(this.count, 'guide.page', { n: this.page + 1, total: this.pages.length });
    say(this.next, this.page === this.pages.length - 1 ? 'guide.done' : 'guide.next');
    applyTexts(this.root);
    this.content.scrollTop = 0;
  }

  // Captured on the window, before the game's own listeners: Enter, Space or Escape stay here.
  private readonly onKey = (e: KeyboardEvent): void => {
    e.stopPropagation();
    if (e.code === 'Escape') { e.preventDefault(); this.close(); }
    else if (e.code === 'ArrowLeft') this.turn(-1);
    else if (e.code === 'ArrowRight') this.turn(1);
  };
}
