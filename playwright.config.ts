import path from 'node:path';
import dotenv from 'dotenv';
import { defineConfig, devices } from '@playwright/test';

dotenv.config({ path: path.resolve(process.cwd(), '.env.e2e'), override: true });

const backendPort = Number(process.env.E2E_BACKEND_PORT || 5011);
const frontendPort = Number(process.env.E2E_FRONTEND_PORT || 5183);
const baseURL = process.env.E2E_BASE_URL || `http://localhost:${frontendPort}`;
const backendUrl = `http://127.0.0.1:${backendPort}`;

const sharedBackendEnv: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
  ),
  NODE_ENV: 'development',
  PORT: String(backendPort),
  ALLOW_MEMORY_FALLBACK: 'false',
  DISABLE_EMBEDDED_VITE: 'true',
  RESEND_API_KEY: '',
  FRONTEND_URL: baseURL,
  APP_URL: baseURL,
};

const sharedFrontendEnv: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
  ),
  VITE_BACKEND_URL: backendUrl,
  VITE_PORT: String(frontendPort),
  VITE_ADMIN_EMAIL: process.env.ADMIN_EMAIL || '',
  VITE_SUPER_ADMIN_EMAIL: process.env.SUPER_ADMIN_EMAIL || '',
  VITE_CA_ADMIN: process.env.CA_ADMIN || '',
};

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 60_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [['list'], ['html', { open: 'never' }]],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    headless: true,
    viewport: { width: 1280, height: 800 },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'node server/src/server.js',
      url: `${backendUrl}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      stdout: 'pipe',
      stderr: 'pipe',
      env: sharedBackendEnv,
    },
    {
      command: `npm run dev --workspace=client -- --port ${frontendPort} --strictPort`,
      url: baseURL,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      stdout: 'pipe',
      stderr: 'pipe',
      env: sharedFrontendEnv,
    },
  ],
});
