import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5174',
    trace: 'retain-on-failure',
    launchOptions: {
      args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist'],
    },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'npx tsx apps/server/src/index.ts',
      url: 'http://127.0.0.1:3011/api/health',
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: 'pipe',
      stderr: 'pipe',
      env: {
        ...process.env,
        SERVER_PORT: '3011',
        DB_PATH: './data/e2e-test.db',
        NODE_ENV: 'development',
        DEV_TOOLS: 'true',
      },
    },
    {
      command: 'npm run dev -w @valleyyield/web',
      url: 'http://127.0.0.1:5174',
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: 'pipe',
      stderr: 'pipe',
      env: {
        ...process.env,
        VITE_PORT: '5174',
        VITE_API_TARGET: 'http://127.0.0.1:3011',
        VALLEYYIELD_OPEN: 'false',
      },
    },
  ],
});
