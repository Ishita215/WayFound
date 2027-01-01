import { defineConfig } from '@playwright/test';

// Uses the Chrome that is already installed, so no browser download is needed.
// The API runs on its own port with its own database, which global-setup empties first.
const PORT = process.env.E2E_PORT ?? '4199';
export default defineConfig({
  testDir: 'e2e',
  outputDir: `test-results/${PORT}`,
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  workers: Number(process.env.E2E_WORKERS ?? 4),
  timeout: 30_000,
  expect: { timeout: 6_000 },
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, channel: 'chrome', trace: 'off', screenshot: 'only-on-failure', permissions: [] },
  webServer: {
    command: `${process.env.E2E_BUILT ? '' : 'NODE_ENV=production npm run build && '}node server/dist/index.js`,
    url: `http://localhost:${PORT}/api/health`,
    timeout: 60_000,
    reuseExistingServer: false,
    env: { NODE_ENV: 'test', PORT, MONGO_URI: 'mongodb://127.0.0.1:27017/everyone_e2e_' + PORT, CLIENT_URL: `http://localhost:${PORT}`, SERVE_CLIENT: 'true', AI_PROVIDER: 'none', NOMINATIM_URL: 'http://127.0.0.1:9', OVERPASS_URL: 'http://127.0.0.1:9', GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret', LOG_LEVEL: 'warn' },
  },
});
