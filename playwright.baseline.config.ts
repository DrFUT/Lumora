import { defineConfig, devices } from 'D:/MyCinema/node_modules/@playwright/test/index.js';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  outputDir: 'output/playwright/baseline-regression',
  use: {
    baseURL: 'http://127.0.0.1:18766',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  webServer: {
    command: 'python -m http.server 18766 --directory .integration-runtime/baseline-76f5b5d/prototype',
    url: 'http://127.0.0.1:18766/index.html',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
