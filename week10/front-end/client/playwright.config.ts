import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: './tests/browser',
  globalSetup: './tests/browser/viteSetup.ts',
  use: { baseURL, browserName: 'chromium' },
});
