import { defineConfig } from '@playwright/test';
import config from './playwright.config.js';

export default defineConfig({
  ...config,
  testIgnore: [],
  testMatch: '**/*.live.spec.js',
  outputDir: 'test-results/live',
  workers: 1,
  timeout: 90_000,
  webServer: [
    { command: 'npm run dev', url: 'http://127.0.0.1:5173' },
    {
      command: 'node --env-file-if-exists=../.env ../backend/src/server.js',
      url: 'http://127.0.0.1:3000/api/health',
    },
  ],
});
