import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Separate from vite.config.ts on purpose: no CSP / single-file plugins in unit tests.
// Default environment stays `node` (fast); component tests opt in with `// @vitest-environment jsdom`.
export default defineConfig({
  plugins: [react()],
  // `framer` and `vue` are optional peers not installed in this repo: tests resolve them to stubs.
  resolve: {
    alias: {
      framer: new URL('./packages/player/test/framer-stub.ts', import.meta.url).pathname,
      vue: new URL('./packages/player/test/vue-stub.ts', import.meta.url).pathname,
    },
  },
  test: {
    testTimeout: 20_000,
    include: ['src/**/*.test.{ts,tsx}', 'packages/player/test/**/*.test.{ts,tsx}'],
    setupFiles: ['src/__tests__/setup/global.ts'],
    css: false,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}', 'packages/player/index.ts', 'packages/player/react.tsx', 'packages/player/vue.ts', 'packages/player/svelte.ts'],
      exclude: ['src/__tests__/**', 'src/**/*.d.ts', 'src/main.tsx', 'src/vite-env.d.ts'],
      reporter: ['text-summary', 'json-summary', 'html', 'lcov'],
      reportsDirectory: 'coverage',
      // Ratchet: just under the measured values (83.36 lines / 82.04 statements / 73.48 functions / 73.48 branches,
      // Piano v9 M4, with `packages/player` now inside the perimeter). Raise when coverage grows, never lower.
      thresholds: { lines: 82.8, statements: 81.5, functions: 72.9, branches: 72.9 },
    },
  },
});
