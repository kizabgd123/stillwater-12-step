import { defineConfig } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const e2eDbPath = path.join(os.tmpdir(), 'stillwater-playwright-e2e.db');
if (fs.existsSync(e2eDbPath)) fs.rmSync(e2eDbPath, { force: true });
if (fs.existsSync(`${e2eDbPath}-wal`)) fs.rmSync(`${e2eDbPath}-wal`, { force: true });
if (fs.existsSync(`${e2eDbPath}-shm`)) fs.rmSync(`${e2eDbPath}-shm`, { force: true });

const PORT = 3421;
const MOCK_GEMINI_PORT = 4199;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'on-first-retry',
    launchOptions: {
      executablePath: fs.existsSync('/usr/bin/google-chrome')
        ? '/usr/bin/google-chrome'
        : undefined,
    },
  },
  webServer: [
    {
      command: 'node tests/e2e/mock-gemini-server.mjs',
      url: `http://127.0.0.1:${MOCK_GEMINI_PORT}/health`,
      reuseExistingServer: false,
      timeout: 15_000,
    },
    {
      command: `npx next start -H 127.0.0.1 -p ${PORT}`,
      url: `http://127.0.0.1:${PORT}`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        ...process.env,
        STILLWATER_DB_PATH: e2eDbPath,
        GEMINI_API_BASE_URL: `http://127.0.0.1:${MOCK_GEMINI_PORT}`,
        NODE_ENV: 'production',
      },
    },
  ],
});
