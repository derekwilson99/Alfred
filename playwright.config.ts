import { defineConfig, devices } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 3111;
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, screenshot: 'only-on-failure', timezoneId: 'America/Chicago', actionTimeout: 10_000 },
  webServer: {
    command: 'npm start',
    url: `http://localhost:${PORT}/api/health`,
    env: { PORT: String(PORT), DATABASE_PATH: join(mkdtempSync(join(tmpdir(), 'alfred-e2e-')), 'test.db') },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
});
