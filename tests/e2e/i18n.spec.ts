// French and English: the browser's language by default, the FR | EN switch, the choice kept,
// a browser whose storage throws, and a lobby that changes language without leaving the room.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { openGame } from './helpers';

test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
});

const SERVER = 'ws://localhost:8091';
const id = (page: Page, name: string) => page.locator(`[data-id="${name}"]`);
const view = (page: Page): Promise<string> => page.evaluate(() => (window.online!.state as { view: string }).view);
const htmlLang = (page: Page): Promise<string> => page.evaluate(() => document.documentElement.lang);

/** Every localStorage and sessionStorage access throws, as with blocked site data. */
function blockStorage(): void {
  for (const name of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(window, name, { configurable: true, get() { throw new DOMException('blocked', 'SecurityError'); } });
  }
}

async function open(browser: Browser, locale: string, blocked = false): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext({ locale, viewport: { width: 1280, height: 720 } });
  if (blocked) await context.addInitScript(blockStorage);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  return { page, errors };
}

async function openOnline(page: Page): Promise<void> {
  await page.goto(`/online.html?test=1&quality=low&server=${SERVER}`);
  await expect.poll(() => page.evaluate(() => window.online !== undefined), { timeout: 60_000 }).toBe(true);
}

for (const [locale, lang, start] of [['fr-CA', 'fr', 'Commencer'], ['en-US', 'en', 'Start'], ['de-DE', 'en', 'Start']] as const) {
  test(`the browser's language decides: ${locale} @i18n`, async ({ browser }) => {
    const { page, errors } = await open(browser, locale);
    await openGame(page);
    expect(await htmlLang(page)).toBe(lang);
    await expect(page.getByRole('button', { name: start, exact: true })).toBeVisible();
    await expect(page.locator(`button[data-lang="${lang}"]`)).toHaveAttribute('aria-pressed', 'true');
    expect(errors, errors.join('\n')).toEqual([]);
  });
}

test('the switch changes the title screen and the choice survives a reload @i18n', async ({ browser }) => {
  const { page, errors } = await open(browser, 'fr-FR');
  await openGame(page);
  await page.evaluate(() => window.game!.step(2));
  await expect(page.getByRole('button', { name: 'Commencer' })).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/i18n/menu-fr.png' });

  await page.locator('button[data-lang="en"]').click();
  await expect(page.getByRole('button', { name: 'Play online' })).toBeVisible();
  await expect(page.getByText('Jouer en ligne')).toHaveCount(0);
  expect(await htmlLang(page)).toBe('en');
  // The click went to the switch, not to the game.
  await page.evaluate(() => window.game!.step(2));
  expect(await page.evaluate(() => window.game!.scene)).toBe('title');
  await page.screenshot({ path: 'docs/screenshots/i18n/menu-en.png' });

  // Texts written during play follow too.
  await page.evaluate(() => { window.game!.start('sword'); window.game!.step(2); });
  await expect(id(page, 'wave')).toHaveText('Wave 1 / 5');
  await expect(id(page, 'specialName')).toHaveText('Whirlwind');

  await openGame(page);
  expect(await htmlLang(page)).toBe('en');
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
  await page.locator('button[data-lang="fr"]').click();
  await expect(page.getByRole('button', { name: 'Commencer' })).toBeVisible();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('a storage that throws breaks nothing, solo and online @i18n', async ({ browser }) => {
  const { page, errors } = await open(browser, 'en-US', true);
  await openGame(page);
  await page.locator('button[data-lang="fr"]').click();
  await expect(page.getByRole('button', { name: 'Commencer' })).toBeVisible();

  await openOnline(page);
  expect(await htmlLang(page)).toBe('en'); // nothing could be kept: the browser decides again
  await page.locator('button[data-lang="fr"]').click();
  await id(page, 'name').fill('Alba');
  await id(page, 'connect').click();
  await expect.poll(() => view(page)).toBe('menu');
  expect(errors, errors.join('\n')).toEqual([]);
  expect(await page.evaluate(() => window.__errors)).toEqual([]);
});

test('the lobby changes language without leaving the room @i18n', async ({ browser }) => {
  test.setTimeout(120_000);
  const { page, errors } = await open(browser, 'fr-FR');
  await openOnline(page);
  await expect(page).toHaveTitle('Arena Gladiatoria · Arène en ligne');
  await id(page, 'name').fill('Alba');
  await id(page, 'connect').click();
  await expect.poll(() => view(page)).toBe('menu');
  await page.locator('button[data-lang="en"]').click();
  await expect(id(page, 'create')).toHaveText('Create a room');
  await expect(id(page, 'code')).toHaveAttribute('placeholder', 'Code');
  await page.locator('button[data-lang="fr"]').click();
  await expect(id(page, 'create')).toHaveText('Créer une salle');

  await id(page, 'create').click();
  await expect.poll(() => view(page)).toBe('room');
  const code = await id(page, 'roomCode').innerText();
  await expect(page.getByText('Alba (toi) · Glaive et bouclier · créateur')).toBeVisible();
  await expect(page.getByText('Il faut au moins 2 joueurs.')).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/i18n/lobby-fr.png' });

  await page.locator('button[data-lang="en"]').click();
  await expect(page.getByText('Alba (you) · Gladius and shield · host')).toBeVisible();
  await expect(page.getByText('At least 2 players are needed.')).toBeVisible();
  await expect(id(page, 'start')).toHaveText('Start the fight');
  await expect(page).toHaveTitle('Arena Gladiatoria · Online arena');
  await page.screenshot({ path: 'docs/screenshots/i18n/lobby-en.png' });

  // Same room, same link, and server error codes are worded in the current language.
  await expect(id(page, 'roomCode')).toHaveText(code);
  expect(await page.evaluate(() => (window.online!.state as { link: string }).link)).toBe('open');
  await page.evaluate(() => window.online!.feed({ t: 'error', code: 'full' }));
  await expect(id(page, 'error')).toHaveText('The room is full.');
  await page.locator('button[data-lang="fr"]').click();
  await expect(id(page, 'error')).toHaveText('La salle est pleine.');
  expect(errors, errors.join('\n')).toEqual([]);
});
