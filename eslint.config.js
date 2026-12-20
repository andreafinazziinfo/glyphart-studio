import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'packages/*/dist', 'node_modules', 'coverage'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-empty': ['error', { allowEmptyCatch: true }],
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    // Type-aware rules (TD-004): only the rules that catch swallowed/forgotten promises, kept narrow so
    // linting stays fast. Everything else uses the non-typed recommended set above.
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/only-throw-error': 'error',
    },
  },
  {
    // Global complexity ratchet (TD-042 -> TD-048, Piano v10 Q3): no function in src/ above 20.
    // All four legacy engine exemptions and the Paint 21 override were removed after splitting
    // the remaining high-complexity functions. Lower it, never raise it.
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      complexity: ['error', 20],
    },
  },
  {
    // Complexity ratchet for the render/export engine (TD-003): renderStep was 86 and
    // captureAsciiFrame 85 before the pass extraction. Set at the current max; lower it, never raise it.
    // EngineGLResources / engineTables hold code moved out of AsciiWebGLEngine (Piano v10 Q7).
    files: [
      'src/engine/AsciiWebGLEngine.ts',
      'src/engine/EngineGLResources.ts',
      'src/engine/engineTables.ts',
      'src/engine/asciiFrameCapture.ts',
    ],
    rules: {
      complexity: ['error', 18],
    },
  },
  {
    // Complexity ratchet for the App composition root and its domain hooks (TD-001/TD-003, Piano v9
    // M2): `App` was a 2,009-line function with complexity 46 before the extraction into src/app/.
    // Set at the M2 acceptance limit (20); lower it, never raise it.
    files: [
      'src/App.tsx',
      'src/app/**/*.{ts,tsx}',
      'src/components/StudioShell.tsx',
      'src/components/StudioWorkspace.tsx',
      'src/components/StudioViewport.tsx',
      'src/components/StudioModals.tsx',
      'src/components/AppBanners.tsx',
    ],
    rules: {
      complexity: ['error', 20],
    },
  }
);
