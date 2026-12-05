import { defineConfig } from '@playwright/test'

/**
 * Playwright config — the five critical user-path smokes run against the
 * BUILT site (vite preview), exactly what ships. Hash routing: routes are
 * #/atlas/..., #/quiz/... — baseURL + fragment.
 */
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: 'line',
  use: {
    baseURL: 'http://localhost:4173',
    headless: true,
    trace: 'retain-on-failure',
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: 'bunx vite preview --port 4173 --host',
    port: 4173,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
