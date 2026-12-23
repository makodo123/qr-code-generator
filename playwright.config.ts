import { defineConfig } from '@playwright/test';

// Runs against the production build (npm run test:e2e builds it first).
export default defineConfig({
  testDir: 'tests',
  testMatch: '*.e2e.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: 'http://127.0.0.1:4173/qr-code-generator/',
    // GitHub's runners come with Chrome, so CI does not need to download a browser.
    channel: process.env.CI ? 'chrome' : undefined,
    // On Linux without a UTF-8 locale, Chromium cannot save files with Chinese names.
    launchOptions: { env: { ...process.env, LC_ALL: 'C.UTF-8' } },
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173/qr-code-generator/',
    reuseExistingServer: false,
  },
});
