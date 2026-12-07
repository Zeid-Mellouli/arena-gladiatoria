import { expect, type Page } from '@playwright/test';

/** Opens the game, collects every console error and page error, waits for window.game. */
export async function openGame(page: Page, query = 'manual=1&test=1'): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText ?? ''}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`); });
  await page.goto(`/?${query}`);
  await expect.poll(() => page.evaluate(() => window.game?.ready === true), { timeout: 30_000 }).toBe(true);
  return errors;
}

export interface CanvasStats {
  width: number; height: number;
  meanLum: number; stdLum: number; uniqueColors: number;
  dark: number; mid: number; light: number; clipped: number;
}

/** Reads the WebGL canvas (test mode keeps the drawing buffer) and measures its values. */
export function canvasStats(page: Page): Promise<CanvasStats> {
  return page.evaluate(() => {
    const src = document.querySelector<HTMLCanvasElement>('#game')!;
    const w = 320, h = Math.max(1, Math.round((src.height / src.width) * 320));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(src, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    let sum = 0, sum2 = 0, dark = 0, mid = 0, light = 0, clipped = 0;
    const colors = new Set<number>();
    const n = w * h;
    for (let i = 0; i < d.length; i += 4) {
      const l = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
      sum += l; sum2 += l * l;
      if (l < 0.33) dark++; else if (l < 0.66) mid++; else light++;
      if (l < 0.02 || l > 0.98) clipped++;
      colors.add(((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3));
    }
    const mean = sum / n;
    return {
      width: src.width, height: src.height, meanLum: mean, stdLum: Math.sqrt(Math.max(0, sum2 / n - mean * mean)),
      uniqueColors: colors.size, dark: dark / n, mid: mid / n, light: light / n, clipped: clipped / n,
    };
  });
}
