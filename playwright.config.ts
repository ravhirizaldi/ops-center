import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 90000,
  use: { baseURL: 'http://localhost:5174', screenshot: 'only-on-failure' },
  webServer: {
    command: 'pnpm dev',
    url: 'http://localhost:5174/api/health',
    reuseExistingServer: true,
    timeout: 90000,
  },
})
