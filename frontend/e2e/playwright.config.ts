import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium, defineConfig, devices } from '@playwright/test'
import { API_BASE_URL } from './support/mockApi'

const PORT = 5174
const BASE_URL = `http://localhost:${PORT}`
// Not dist/, which holds the real build: this one has test-only flags.
const CI_DIST = 'node_modules/.tmp/e2e-dist'

// Agent containers ship one Chromium, at a fixed path, that may be a newer build
// than the one this Playwright version asks for. Use it when ours is not
// installed, rather than downloading a browser or writing a throwaway config.
const SHARED_CHROMIUM = '/opt/pw-browsers/chromium'
const executablePath = !existsSync(chromium.executablePath()) && existsSync(SHARED_CHROMIUM) ? SHARED_CHROMIUM : undefined

export default defineConfig({
  testDir: '.',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Playwright uses half the cores by default. CI machines run nothing else.
  workers: process.env.CI ? '100%' : undefined,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: BASE_URL,
    launchOptions: { executablePath },
    // Recording every test costs about a third of the run's CPU. CI records the
    // retry of a failed one; on your machine, run it again with `--trace on`.
    trace: process.env.CI ? 'on-first-retry' : 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    // iPhone 13 size and touch, run in Chromium (the device preset defaults to WebKit).
    { name: 'mobile', use: { ...devices['iPhone 13'], browserName: 'chromium' } },
  ],
  webServer: {
    // CI tests the built site: the dev server sends every source file on its own,
    // hundreds per page load, and compiles them on the cores the browsers need.
    command: process.env.CI
      ? `npx vite build --outDir ${CI_DIST} --emptyOutDir && npx vite preview --outDir ${CI_DIST} --port ${PORT} --strictPort`
      : `npm run dev -- --port ${PORT} --strictPort`,
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    // Real env vars beat any local .env, so specs see the same build everywhere:
    // API calls go to the mocked localhost backend and seasonal/debug flags stay off.
    env: {
      VITE_API_BASE_URL: API_BASE_URL,
      E2E_BUILD: 'true',
      VITE_FF_FEATURE_STORE: 'false',
      VITE_FF_PAST_SLATES: 'false',
      VITE_FF_DRAFT_REPORT: process.env.MR_DRAFT_PAGES ? 'true' : 'false',
      VITE_FF_DRAFT_PAGES: 'false',
      VITE_FF_DRAFT_STEALS_BUSTS: process.env.MR_DRAFT_PAGES ? 'true' : 'false',
      VITE_FF_SHARE_CARDS: 'true',
      VITE_FF_LEAGUE_ACTIVITY: 'true',
      VITE_FF_WITH_WITHOUT: 'true',
      VITE_FF_BOOM_OR_BUST: 'true',
      // The existing Trade Analyzer specs cover today's pages; the merged page has unit tests.
      VITE_FF_TRADE_MERGE: 'false',
    },
  },
})
