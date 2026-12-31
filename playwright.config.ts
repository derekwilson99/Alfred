import { defineConfig, devices } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 3111;
const temporaryDatabase = () => join(mkdtempSync(join(tmpdir(), 'alfred-e2e-')), 'test.db');

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, screenshot: 'only-on-failure', timezoneId: 'America/Chicago', actionTimeout: 10_000 },
  webServer: [
    {
      command: 'npm start',
      url: `http://localhost:${PORT}/api/health`,
      env: { PORT: String(PORT), DATABASE_PATH: temporaryDatabase() },
    },
    // What people run from the README. It needs ports 3000 and 5173 free.
    { command: 'npm run dev', url: 'http://localhost:5173/api/health', env: { DATABASE_PATH: temporaryDatabase() } },
  ],
  projects: [
    { name: 'desktop', testMatch: 'household.spec.ts', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', testMatch: 'household.spec.ts', use: { ...devices['Pixel 7'] } },
    { name: 'dev', testMatch: 'dev.spec.ts', use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:5173' } },
  ],
});
