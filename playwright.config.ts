import { defineConfig } from '@playwright/test'

const external = process.env.PLAYWRIGHT_BASE_URL
const local = 'http://127.0.0.1:5173'

export default defineConfig({
  testDir: './tests',
  workers: 1,
  timeout: 120_000,
  use: {
    baseURL: external || local,
    browserName: 'chromium',
    viewport: { width: 960, height: 640 },
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM,
      args: ['--enable-unsafe-swiftshader'],
    },
  },
  webServer: external ? undefined : {
    command: 'npm run dev',
    url: local,
    reuseExistingServer: !process.env.CI,
  },
})
