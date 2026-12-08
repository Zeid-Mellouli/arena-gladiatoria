// Real frame rate of the solo fight on this machine's GPU (not SwiftShader).
// Usage: npm run build, then: node tools/fps.mjs
import { spawn, execSync } from 'node:child_process';
import { chromium } from '@playwright/test';

const PORT = 4188;
const server = spawn('npx vite preview --port ' + PORT + ' --strictPort', { shell: true, stdio: 'ignore' });
const url = 'http://localhost:' + PORT + '/';
try {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(url)).ok) break; } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  const browser = await chromium.launch({
    headless: false,
    executablePath: process.env.PW_BROWSER || undefined,
    args: ['--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(url + '?guide=0'); // the first-launch guide would cover the fight
  await page.waitForTimeout(5000);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(3000);
  const out = await page.evaluate(() => new Promise((resolve) => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown';
    const gaps = [];
    let prev = performance.now();
    const start = prev;
    const step = (now) => {
      gaps.push(now - prev); prev = now;
      if (now - start < 10000) { requestAnimationFrame(step); return; }
      gaps.sort((a, b) => a - b);
      resolve({ gpu, fps: Math.round(gaps.length / ((now - start) / 1000)), p95ms: +gaps[Math.floor(gaps.length * 0.95)].toFixed(1) });
    };
    requestAnimationFrame(step);
  }));
  console.log(JSON.stringify(out));
  await browser.close();
} finally {
  if (process.platform === 'win32') execSync('taskkill /pid ' + server.pid + ' /T /F', { stdio: 'ignore' });
  else server.kill();
}
