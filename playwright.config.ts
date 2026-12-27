import { defineConfig, devices } from '@playwright/test';

/** Browser tests of the version without a server (the one published on GitHub Pages). */
const PORT = 3100;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'pl-PL',
    timezoneId: 'Europe/Warsaw',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npm run build:pages && node e2e/serve.mjs ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    timeout: 180_000, // includes the build
  },
});
