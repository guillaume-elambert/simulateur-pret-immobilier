import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests in a real browser (ADR-013). The app is served by Vite; hosted-database scenarios also need a
 * throw-away PocketBase (PB_URL, PB_ADMIN_EMAIL, PB_ADMIN_PASSWORD, as for the adapter contract) and are skipped without.
 * `PW_BROWSER` points at a Chromium-based browser to use instead of the one `playwright install chromium` downloads.
 */
const PORT = 5199;
export default defineConfig({
  testDir: 'e2e',
  // One browser at a time: the hosted scenarios share one database and change its layout on purpose.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 8_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'fr-FR',
    colorScheme: 'light',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: process.env.PW_BROWSER ? { executablePath: process.env.PW_BROWSER } : {},
  },
  webServer: {
    command: `pnpm vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
