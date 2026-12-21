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
    include: ['src/**/*.test.{ts,tsx}', 'packages/player/test/**/*.test.{ts,tsx}', 'scripts/**/*.test.mjs'],
    setupFiles: ['src/__tests__/setup/global.ts'],
    css: false,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}', 'packages/player/index.ts', 'packages/player/react.tsx', 'packages/player/vue.ts', 'packages/player/svelte.ts'],
      exclude: ['src/__tests__/**', 'src/**/*.d.ts', 'src/main.tsx', 'src/vite-env.d.ts'],
      reporter: ['text-summary', 'json-summary', 'html', 'lcov'],
      reportsDirectory: 'coverage',
      // Ratchet (Piano v10 Q8): measured 91.85 lines / 90.46 statements / 89.12 functions / 84.26 branches
      // (`packages/player` and `src/pwa/register.ts` inside the perimeter). Raise when coverage grows, never lower.
      // `src/pwa/sw.template.js` is plain JS outside the perimeter; its logic is pinned by `pwaServiceWorker.test.ts`.
      thresholds: { lines: 88, statements: 87, functions: 85, branches: 80 },
    },
  },
});
