import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    // Only this project's own unit/integration tests. The vendored
    // playwright-cli checkout has its own Playwright runner.
    include: ['src/__tests__/**/*.{test,spec}.{ts,tsx}'],
    environment: 'jsdom',
    // Gives each run its own copy of the database, never the live data folder.
    globalSetup: ['./src/__tests__/global-setup.ts'],
    setupFiles: ['./src/__tests__/setup.ts'],
    globals: true,
    // Unbounded forks (one per test file, default = CPU count) starve this
    // machine: workers miss their startup timeout, and vitest still reports
    // the run as "passed" while whole test files are quietly skipped. Capping
    // the pool keeps every file running and cuts the suite from ~2h to ~3min.
    maxWorkers: 6,
    testTimeout: 20000,
    hookTimeout: 20000,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      // `server-only` throws outside a React Server Component build; tests are
      // plain Node, so point it at an empty module.
      'server-only': path.resolve(__dirname, './src/__tests__/server-only-stub.ts'),
    },
  },
});
