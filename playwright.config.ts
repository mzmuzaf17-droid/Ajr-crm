import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 3100);
/** E2E_BASE_URL=https://… runs the same flows against a deployed demo (no local server). */
const REMOTE = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  // Remote demo: serverless cold starts load the demo database snapshot first.
  expect: { timeout: REMOTE ? 20_000 : 5_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: REMOTE ?? `http://localhost:${PORT}`,
    locale: 'uz-UZ',
    timezoneId: 'Asia/Tashkent',
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
    // The copy buttons log a copy only when the number really reached the clipboard.
    permissions: ['clipboard-read', 'clipboard-write'],
    ...(REMOTE && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY }, ignoreHTTPSErrors: true } : {}),
  },
  webServer: REMOTE
    ? undefined
    : {
        command: `node .next/standalone/server.js`,
        env: { PORT: String(PORT), HOSTNAME: '127.0.0.1' },
        url: `http://localhost:${PORT}/api/health`,
        reuseExistingServer: true,
        timeout: 120_000,
      },
});
