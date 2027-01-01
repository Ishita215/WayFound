import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { env: { NODE_ENV: 'test', AI_PROVIDER: 'none', GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret' }, testTimeout: 20_000, hookTimeout: 30_000, maxWorkers: 4 } });
