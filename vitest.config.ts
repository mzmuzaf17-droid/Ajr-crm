import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src'), 'server-only': path.resolve(import.meta.dirname, 'tests/server-only-stub.ts') } },
  test: {
    projects: [
      { extends: true, test: { name: 'unit', include: ['src/**/*.test.ts'], environment: 'node' } },
      { extends: true, test: { name: 'db', include: ['tests/db/**/*.test.ts'], environment: 'node', testTimeout: 60000, hookTimeout: 120000 } },
      { extends: true, test: { name: 'load', include: ['tests/load/**/*.test.ts'], environment: 'node', testTimeout: 1200000, hookTimeout: 600000 } },
    ],
  },
});
