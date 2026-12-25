import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  test: {
    environment: 'node',
    include: ['src/**/*.test.js'],
    exclude: ['src/v4/**'],
    maxWorkers: 1,
    testTimeout: 15000,
  },
});
