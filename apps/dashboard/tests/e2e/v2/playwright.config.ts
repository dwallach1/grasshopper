import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.test\.ts/,
  timeout: 120_000,
  fullyParallel: false,
  reporter: 'line',
  use: { headless: true },
});
