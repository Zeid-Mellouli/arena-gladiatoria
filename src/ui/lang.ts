// The "FR | EN" switch of both menus. The codes are the same in every language.
import { LANGS, getLang, onLang, setLang, t } from '../i18n';

export function languageSwitch(): HTMLElement {
  const box = document.createElement('div');
  box.className = 'langs';
  box.dataset.id = 'langs';
  box.setAttribute('role', 'group');
  box.dataset.i18nLabel = 'lang.label';
  box.setAttribute('aria-label', t('lang.label'));
  box.style.cssText = 'position:absolute;top:12px;right:12px;display:flex;gap:6px;align-items:center;pointer-events:auto;z-index:1';
  const buttons = LANGS.map((lang) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.lang = lang;
    b.lang = lang;
    b.textContent = lang.toUpperCase();
    b.style.cssText = 'min-width:48px;padding:6px 10px';
    b.addEventListener('click', () => { b.blur(); setLang(lang); });
    return b;
  });
  const mark = (): void => {
    for (const b of buttons) {
      const on = b.dataset.lang === getLang();
      b.setAttribute('aria-pressed', String(on));
      // Not by colour alone: the current language is also outlined and underlined.
      b.style.outline = on ? '3px solid #fff' : '';
      b.style.textDecoration = on ? 'underline' : '';
    }
  };
  mark();
  onLang(mark);
  box.append(buttons[0], '|', buttons[1]);
  return box;
}
