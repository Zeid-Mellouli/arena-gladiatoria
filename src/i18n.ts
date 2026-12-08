// The two languages of the game (data/text/*.json). Static texts carry their key on the element
// (data-i18n…), so a change of language rewrites them in place: nothing is rebuilt or reloaded.
import fr from '../data/text/fr.json';
import en from '../data/text/en.json';

export const LANGS = ['fr', 'en'] as const;
export type Lang = (typeof LANGS)[number];
export type Vars = Record<string, string | number>;

export const LANG_KEY = 'arena-gladiatoria.lang';
const TEXTS: Record<Lang, Partial<Record<string, string>>> = { fr, en };

const isLang = (v: unknown): v is Lang => v === 'fr' || v === 'en';

/** The browser's language: French for fr, fr-CA…, English for everyone else. */
export const detectLang = (browser: string): Lang => (/^fr\b/i.test(browser) ? 'fr' : 'en');

// Reading window.localStorage itself can throw (blocked cookies, sandboxed frame).
function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (isLang(saved)) return saved;
  } catch { /* no storage: follow the browser */ }
  return detectLang(typeof navigator === 'undefined' ? '' : navigator.language);
}

let lang = initialLang();
let touchTexts = false;
/** On a touch device, `key.touch` replaces `key` where it exists (help that names keys or clicks). */
export function useTouchTexts(on: boolean): void { touchTexts = on; }
let titleKeys: string[] = [];
const listeners: (() => void)[] = [];

export const getLang = (): Lang => lang;

export function t(key: string, vars: Vars = {}): string {
  const s = (touchTexts ? TEXTS[lang][`${key}.touch`] : undefined) ?? TEXTS[lang][key] ?? key;
  return s.replace(/\{(\w+)\}/g, (all, k: string) => String(vars[k] ?? all));
}

/** Writes a text on an element and remembers its key; an empty key clears it. */
export function say(el: HTMLElement, key: string, vars?: Vars): void {
  if (key) el.dataset.i18n = key;
  else delete el.dataset.i18n;
  if (key && vars) el.dataset.i18nVars = JSON.stringify(vars);
  else delete el.dataset.i18nVars;
  el.textContent = key ? t(key, vars) : '';
}

/** Rewrites every keyed text, accessible label and placeholder under `root`. */
export function applyTexts(root: ParentNode): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) {
    el.textContent = t(el.dataset.i18n!, el.dataset.i18nVars ? (JSON.parse(el.dataset.i18nVars) as Vars) : undefined);
  }
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-label]')) el.setAttribute('aria-label', t(el.dataset.i18nLabel!));
  for (const el of root.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder!);
}

function applyDocument(): void {
  document.documentElement.lang = lang;
  if (titleKeys.length) document.title = titleKeys.map((k) => t(k)).join(' · ');
}

/** Sets <html lang> and the tab's title, now and at each change of language. */
export function pageTitle(...keys: string[]): void {
  titleKeys = keys;
  applyDocument();
}

export function onLang(run: () => void): void { listeners.push(run); }

export function setLang(next: Lang): void {
  try { localStorage.setItem(LANG_KEY, next); } catch { /* not persisted */ }
  if (next === lang) return;
  lang = next;
  applyDocument();
  for (const run of listeners) run();
}
