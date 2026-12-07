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
      // Ratchet: just under the measured values (44.08 / 43.49 / 41.74 / 46.08). Raise when coverage grows, never lower.
      thresholds: { lines: 43, statements: 42.5, functions: 45, branches: 41 },
    },
  },
});
