import { defineConfig, devices } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEV_LOG, MAIL_API, MAIL_PORT } from './e2e/links';

const PORT = 3111;
const temporaryDatabase = () => join(mkdtempSync(join(tmpdir(), 'alfred-e2e-')), 'test.db');

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, screenshot: 'only-on-failure', timezoneId: 'America/Chicago', actionTimeout: 10_000 },
  webServer: [
    { command: `npx tsx e2e/mail-server.ts ${MAIL_PORT} ${new URL(MAIL_API).port}`, url: MAIL_API },
    {
      command: 'npm start',
      url: `http://localhost:${PORT}/api/health`,
      env: {
        PORT: String(PORT), DATABASE_PATH: temporaryDatabase(), APP_URL: `http://localhost:${PORT}`,
        SMTP_HOST: '127.0.0.1', SMTP_PORT: String(MAIL_PORT), SMTP_USER: '', SMTP_PASSWORD: '', EMAIL_FROM: 'alfred@example.com',
      },
    },
    // What people run from the README. It needs ports 3000 and 5173 free.
    // The empty settings keep a developer's own .env from sending real email.
    {
      command: `npm run dev > "${DEV_LOG}" 2>&1`,
      url: 'http://localhost:5173/api/health',
      env: { DATABASE_PATH: temporaryDatabase(), PORT: '', APP_URL: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASSWORD: '', EMAIL_FROM: '' },
    },
  ],
  projects: [
    { name: 'desktop', testMatch: 'household.spec.ts', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', testMatch: 'household.spec.ts', use: { ...devices['Pixel 7'] } },
    { name: 'dev', testMatch: 'dev.spec.ts', use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:5173' } },
  ],
});
