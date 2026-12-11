import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';

/**
 * End-to-end tests run the real stack on separate ports against the TEST database:
 *   API 4100 (fresh migrate + seed on start), web 5174, ML service 8100.
 * ML_PYTHON selects the Python interpreter that has ml-service/requirements.txt installed.
 */
const root = path.resolve(__dirname, '..');
const API_PORT = 4100;
const WEB_PORT = 5174;
const ML_PORT = 8100;
const python = process.env.ML_PYTHON ?? (process.platform === 'win32' ? '.venv\\Scripts\\python.exe' : '.venv/bin/python');

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1, // specs share one seeded database
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Geolocation is granted with a fixed test point so location flows are deterministic.
    geolocation: { latitude: 23.0365, longitude: 72.5611 },
    permissions: ['geolocation'],
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `"${python}" -m uvicorn app.main:app --port ${ML_PORT}`,
      cwd: path.join(root, 'ml-service'),
      url: `http://localhost:${ML_PORT}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: 'npm run e2e:server',
      cwd: path.join(root, 'backend'),
      url: `http://localhost:${API_PORT}/api/health`,
      env: { E2E_API_PORT: String(API_PORT), E2E_WEB_ORIGIN: `http://localhost:${WEB_PORT}`, E2E_ML_URL: `http://localhost:${ML_PORT}` },
      reuseExistingServer: false,
      timeout: 240_000,
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      cwd: path.join(root, 'frontend'),
      url: `http://localhost:${WEB_PORT}`,
      env: { VITE_API_BASE_URL: `http://localhost:${API_PORT}/api` },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
