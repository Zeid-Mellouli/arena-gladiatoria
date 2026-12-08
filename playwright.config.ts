// Playwright checks run against the production build served by `vite preview`.
// Browser: PW_BROWSER (path to Chrome/Edge/Chromium) if set, otherwise Playwright's Chromium
// (install it once with: npx playwright install chromium).
// WebGL runs in software (SwiftShader) so a check draws the same with or without a GPU.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  retries: 0,
  // One browser at a time: software rendering makes parallel files miss their deadlines.
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1280, height: 720 },
    // The tests read French texts; i18n.spec.ts sets other locales itself.
    locale: 'fr-FR',
    launchOptions: {
      executablePath: process.env.PW_BROWSER || undefined,
      args: ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    },
  },
  webServer: [
    {
      command: 'npx vite preview --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    // The online game's server, on its own port so a running `npm run server` is left alone.
    {
      command: 'npm run server:build && node dist-server/main.js',
      port: 8091,
      env: { PORT: '8091', SEED: '7' },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
