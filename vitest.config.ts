import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Separate from vite.config.ts on purpose: no CSP / single-file plugins in unit tests.
// Default environment stays `node` (fast); component tests opt in with `// @vitest-environment jsdom`.
export default defineConfig({
  plugins: [react()],
  test: {
    testTimeout: 20_000,
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/__tests__/setup/global.ts'],
    css: false,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/__tests__/**', 'src/**/*.d.ts', 'src/main.tsx', 'src/vite-env.d.ts'],
      reporter: ['text-summary', 'json-summary', 'html', 'lcov'],
      reportsDirectory: 'coverage',
      // Ratchet: just under the measured values (63.74 / 63.28 / 62.66 / 59.95, after the Paint characterization
      // and unit tests, TD-002). Raise when coverage grows, never lower.
      thresholds: { lines: 63.2, statements: 62.7, functions: 62.1, branches: 59.4 },
    },
  },
});
