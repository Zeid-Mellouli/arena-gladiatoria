// The "How to play" guide: first launch, memory, "?", keys, desktop and touch contents, FR and EN,
// 640x360 and 390x844 with a notch. Pictures in docs/screenshots/guide/.
import { expect as base, test, type Browser, type Page } from '@playwright/test';

const DIR = 'docs/screenshots/guide';
const expect = base.configure({ timeout: 30_000 });
const SOLO = '/?manual=1&test=1';
const ONLINE = '/online.html?test=1&quality=low&server=ws://localhost:8091';

type Size = { width: number; height: number };
type Lang = 'fr' | 'en';

test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
});

const id = (page: Page, name: string) => page.locator(`[data-id="${name}"]`);

async function open(browser: Browser, lang: Lang, size: Size = { width: 1280, height: 720 }, mobile = false) {
  const context = await browser.newContext({ viewport: size, locale: lang === 'fr' ? 'fr-FR' : 'en-US', isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  return { page, errors };
}

async function load(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await expect.poll(() => page.evaluate(() => window.game?.ready === true || window.online !== undefined), { timeout: 60_000 }).toBe(true);
}

/** Off the glass, too small for a finger, or words that need a scroll. */
function faults(page: Page, inset = { top: 0, right: 0, bottom: 0, left: 0 }): Promise<string[]> {
  return page.evaluate((i) => {
    const found: string[] = [];
    for (const e of document.querySelectorAll<HTMLElement>('.guide *')) {
      if (!e.checkVisibility()) continue;
      const r = e.getBoundingClientRect();
      const name = e.dataset.id ?? e.tagName.toLowerCase();
      if (r.left < i.left - 0.5 || r.right > innerWidth - i.right + 0.5 || r.top < i.top - 0.5 || r.bottom > innerHeight - i.bottom + 0.5) found.push(`${name} leaves the screen`);
      if (e.matches('button, label') && (r.width < 43.5 || r.height < 43.5)) found.push(`${name} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    const content = document.querySelector<HTMLElement>('.guide .content')!;
    if (content.scrollHeight > content.clientHeight + 1) found.push(`content scrolls by ${content.scrollHeight - content.clientHeight}`);
    const picture = document.querySelector<HTMLImageElement>('.guide img')!;
    const r = picture.getBoundingClientRect();
    if (r.width < 150 || r.height < 80) found.push(`picture ${Math.round(r.width)}x${Math.round(r.height)}`);
    return found;
  }, inset);
}

/** Reads the three pages: picture loaded, nothing wrong, one capture each. */
async function leaf(page: Page, name: string, inset?: Parameters<typeof faults>[1]): Promise<string[]> {
  const texts: string[] = [];
  for (let n = 1; n <= 3; n++) {
    await expect(id(page, 'guideCount')).toHaveText(`${n} / 3`);
    await expect.poll(() => id(page, 'guidePicture').evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0)).toBe(true);
    await page.screenshot({ path: `${DIR}/${name}-${n}.png` });
    expect.soft(await faults(page, inset), `${name} page ${n}`).toEqual([]);
    texts.push(await id(page, 'guide').innerText());
    if (n < 3) await id(page, 'guideNext').click();
  }
  return texts;
}

/** "?" is a 44 px target that touches no other control, gauge or panel on show. */
function helpClashes(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const help = [...document.querySelectorAll<HTMLElement>('#hud .help')].find((e) => e.checkVisibility());
    if (!help) return ['no "?" on screen'];
    const a = help.getBoundingClientRect();
    const found = a.width < 43.5 || a.height < 43.5 ? [`"?" ${a.width}x${a.height}`] : [];
    if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight) found.push('"?" off the screen');
    // The panel that holds it is not an obstacle; its words and buttons are.
    for (const e of document.querySelectorAll<HTMLElement>('#hud :is(button, input, h1, p, .panel, .bets, .stands, .bar, [data-id="score"], [data-id="wave"])')) {
      if (e === help || e.contains(help) || !e.checkVisibility()) continue;
      // Behind the menu on top: the fight screen under the online pause.
      if (help.closest('[data-screen="pause"]') && !help.closest('[data-screen="pause"]')!.contains(e)) continue;
      const b = e.getBoundingClientRect();
      // A heading spans its whole line: only its letters count.
      const range = document.createRange();
      range.selectNodeContents(e);
      const box = e.matches('h1, p') ? range.getBoundingClientRect() : b;
      if (box.width && a.left < box.right - 0.5 && box.left < a.right - 0.5 && a.top < box.bottom - 0.5 && box.top < a.bottom - 0.5) found.push(`over ${e.dataset.id ?? e.dataset.act ?? e.tagName}`);
    }
    return found;
  });
}

const WORDS = {
  fr: { goal: 'Gagne l’arène', mouse: 'Clic gauche', never: 'Ne plus afficher', online: 'Chacun pour soi', bet: 'aucun argent', stick: 'Joystick', limit: 'Après 5 minutes' },
  en: { goal: 'Win the arena', mouse: 'Left click', never: 'Do not show again', online: 'Free for all', bet: 'no money', stick: 'Stick', limit: 'After 5 minutes' },
} as const;

for (const lang of ['fr', 'en'] as const) {
  test(`solo desktop: first launch, keys, memory and "?" (${lang}) @guide`, async ({ browser }) => {
    test.setTimeout(180_000);
    const { page, errors } = await open(browser, lang);
    await load(page, `${SOLO}&guide=1`);
    await expect(id(page, 'guide')).toBeVisible();
    // Keys stay in the guide: Enter turns its page and does not start the game.
    await page.keyboard.press('Enter');
    await page.evaluate(() => window.game!.step(2));
    expect(await page.evaluate(() => window.game!.scene)).toBe('title');
    await expect(id(page, 'guideCount')).toHaveText('2 / 3');
    await page.keyboard.press('ArrowLeft');
    const texts = await leaf(page, `solo-desktop-${lang}`);
    expect(texts[0]).toContain(WORDS[lang].goal);
    expect(texts[0]).toContain(WORDS[lang].never);
    expect(texts[1]).toContain(WORDS[lang].mouse);
    await page.keyboard.press('Escape');
    await expect(id(page, 'guide')).toBeHidden();

    await load(page, `${SOLO}&guide=1`);
    await page.evaluate(() => window.game!.step(2));
    await expect(id(page, 'guide')).toBeHidden();
    expect(await helpClashes(page)).toEqual([]);
    await page.screenshot({ path: `${DIR}/title-${lang}.png` });
    await page.locator('[data-id="title"] .help').click();
    await expect(id(page, 'guide')).toBeVisible();
    await id(page, 'guideClose').click();
    await expect(id(page, 'guide')).toBeHidden();

    // From the pause menu: Escape closes the guide only.
    await page.evaluate(() => { window.game!.start('sword'); window.game!.step(2); window.game!.press('Escape'); window.game!.step(2); });
    expect(await helpClashes(page)).toEqual([]);
    await page.screenshot({ path: `${DIR}/pause-${lang}.png` });
    await page.locator('[data-id="pause"] .help').click();
    await expect(id(page, 'guide')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.game!.step(2));
    expect(await page.evaluate(() => window.game!.scene)).toBe('pause');
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test(`online desktop: first launch, "?" in the menus and the fight menu (${lang}) @guide`, async ({ browser }) => {
    test.setTimeout(180_000);
    const { page, errors } = await open(browser, lang);
    await load(page, `${ONLINE}&guide=1`);
    await expect(id(page, 'guide')).toBeVisible();
    const texts = await leaf(page, `online-desktop-${lang}`);
    expect(texts[0]).toContain(WORDS[lang].online);
    expect(texts[0]).toContain(WORDS[lang].limit);
    expect(texts[2]).toContain(WORDS[lang].bet);
    await id(page, 'guideNext').click(); // "Play" on the last page
    await expect(id(page, 'guide')).toBeHidden();
    await load(page, `${ONLINE}&guide=1`);
    await expect(id(page, 'name')).toBeVisible();
    await expect(id(page, 'guide')).toBeHidden();

    await id(page, 'name').fill('Alba');
    await id(page, 'connect').click();
    await expect(id(page, 'create')).toBeVisible();
    expect(await helpClashes(page)).toEqual([]);
    await page.screenshot({ path: `${DIR}/online-menu-${lang}.png` });
    await page.locator('[data-id="langs"] .help').click();
    await expect(id(page, 'guide')).toBeVisible();
    // A fight that starts takes the screen back.
    await page.evaluate(() => window.online!.feed({ t: 'watching', id: '0badcafe', host: 'Brutus', private: false, phase: 'fight', players: [{ slot: 0, name: 'Brutus', cls: 'sword' }] }));
    await expect(id(page, 'guide')).toBeHidden();
    await expect(page.locator('[data-id="langs"] .help')).toBeHidden();
    await page.keyboard.press('Escape');
    const help = page.locator('[data-screen="pause"] .help');
    await expect(help).toBeVisible();
    expect(await helpClashes(page)).toEqual([]);
    await help.click();
    await expect(id(page, 'guide')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(id(page, 'guide')).toBeHidden();
    await expect(help).toBeVisible();
    expect(errors, errors.join('\n')).toEqual([]);
  });
}

const PHONES = [
  { size: { width: 390, height: 844 }, notch: { top: 47, right: 0, bottom: 34, left: 0 }, lang: 'fr' },
  { size: { width: 390, height: 844 }, notch: { top: 47, right: 0, bottom: 34, left: 0 }, lang: 'en' },
  { size: { width: 640, height: 360 }, notch: { top: 0, right: 47, bottom: 21, left: 47 }, lang: 'fr' },
  { size: { width: 640, height: 360 }, notch: { top: 0, right: 47, bottom: 21, left: 47 }, lang: 'en' },
] as const;

for (const { size, notch, lang } of PHONES) {
  const tag = `${size.width}x${size.height}-${lang}`;
  test(`touch guide fits ${tag}, notch included @guide`, async ({ browser }) => {
    test.setTimeout(240_000);
    const { page, errors } = await open(browser, lang, size, true);
    // Chromium has no notch: the variables that hold env(safe-area-inset-*) are set by hand.
    const cut = `:root{--sat:${notch.top}px;--sar:${notch.right}px;--sab:${notch.bottom}px;--sal:${notch.left}px}`;
    for (const [mode, url] of [['solo', SOLO], ['online', ONLINE]] as const) {
      await load(page, `${url}&guide=1`);
      await page.addStyleTag({ content: cut });
      const texts = await leaf(page, `${mode}-touch-${tag}`, notch);
      expect(texts[1]).toContain(WORDS[lang].stick);
      expect(texts[1]).not.toContain(WORDS[lang].mouse);
      await id(page, 'guideClose').tap();
      if (mode === 'solo') await page.evaluate(() => window.game!.step(2));
      expect.soft(await helpClashes(page), `${mode} "?"`).toEqual([]);
      await page.screenshot({ path: `${DIR}/${mode}-help-${tag}.png` });
    }
    expect(errors, errors.join('\n')).toEqual([]);
  });
}

test('test mode stays quiet, an unticked box brings the guide back @guide', async ({ browser }) => {
  test.setTimeout(180_000);
  const { page, errors } = await open(browser, 'fr');
  await load(page, SOLO);
  await expect(id(page, 'guide')).toBeHidden();
  await load(page, ONLINE);
  await expect(id(page, 'guide')).toBeHidden();
  // Outside test mode (no hook to wait for), the first launch shows it by itself.
  await page.goto('/online.html?quality=low');
  await expect(id(page, 'guide')).toBeVisible();
  await id(page, 'guideNever').uncheck();
  await id(page, 'guideClose').click();
  await page.goto('/online.html?quality=low');
  await expect(id(page, 'guide')).toBeVisible();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('works without storage @guide', async ({ browser }) => {
  test.setTimeout(180_000);
  const { page, errors } = await open(browser, 'en');
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
  });
  await load(page, `${SOLO}&guide=1`);
  await expect(id(page, 'guide')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(id(page, 'guide')).toBeHidden();
  await page.evaluate(() => window.game!.step(2));
  await page.locator('[data-id="title"] .help').click();
  await expect(id(page, 'guide')).toBeVisible();
  expect(errors, errors.join('\n')).toEqual([]);
});
