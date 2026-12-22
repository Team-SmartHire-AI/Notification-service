import { defineConfig } from '@playwright/test';

process.env['NODE_ENV'] ??= 'test';

export default defineConfig({
  testDir: './tests/integration',
  testMatch: '**/*.test.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  retries: 0,
  reporter: 'list',
});
