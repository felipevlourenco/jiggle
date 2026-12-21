import { defineConfig } from '@playwright/test'

// One retry on CI: the first Electron launch of a run sometimes fails to start (ETXTBSY on Linux, "Process failed to
// launch" on Windows) before any test code runs.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  retries: process.env['CI'] ? 1 : 0
})
