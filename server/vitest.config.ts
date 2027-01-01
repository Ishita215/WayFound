import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { env: { NODE_ENV: 'test', AI_PROVIDER: 'none' }, testTimeout: 20_000, hookTimeout: 30_000, maxWorkers: 4 } });
