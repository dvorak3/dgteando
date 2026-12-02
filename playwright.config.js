import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    browserName: 'chromium',
    trace: 'retain-on-failure'
  },
  projects: [
    {
      name: 'dev',
      use: { baseURL: 'http://localhost:5173/dgteando/' }
    },
    {
      name: 'preview',
      use: { baseURL: 'http://localhost:4173/dgteando/' }
    }
  ],
  webServer: [
    {
      command: 'npm run dev -- --port 5173 --strictPort',
      url: 'http://localhost:5173/dgteando/',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000
    },
    {
      command: 'npm run build && npx vite preview --port 4173 --strictPort',
      url: 'http://localhost:4173/dgteando/',
      reuseExistingServer: !process.env.CI,
      timeout: 180_000
    }
  ]
});
