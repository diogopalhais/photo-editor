import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 45_000,
  use: { baseURL: 'http://localhost:5180' },
  webServer: [
    { command: 'pnpm dev', url: 'http://localhost:5180', reuseExistingServer: true },
    // Only the built app has a service worker, so e2e/offline.spec.ts uses this one.
    { command: 'pnpm build && pnpm preview --port 5181 --strictPort', url: 'http://localhost:5181' },
  ],
  projects: [
    { name: 'chrome', use: devices['Desktop Chrome'] },
    { name: 'safari', use: devices['Desktop Safari'] },
  ],
});
