import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 45_000,
  use: { baseURL: 'http://localhost:5180' },
  webServer: { command: 'pnpm dev', url: 'http://localhost:5180', reuseExistingServer: true },
  projects: [
    { name: 'chrome', use: devices['Desktop Chrome'] },
    { name: 'safari', use: devices['Desktop Safari'] },
  ],
});
