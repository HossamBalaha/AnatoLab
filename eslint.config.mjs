import eslint from '@eslint/js'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'

export default tseslint.config(
  {
    ignores: [
      'dist',
      '.next',
      'out',
      'node_modules',
      'public',
      'skills',
      'upload',
      'dev.log',
      '*.cjs',
      // the generated Sphinx output (the docs build) — copied JS from the
      // Furo theme, linting it only reports upstream noise
      'docs/_build',
      // vendored third-party bundles copied as test fixtures (the sql.js UMD
      // build) — never hand-edited, linting them only reports upstream noise
      'tests/fixtures/**',
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      // eslint-plugin-react-hooks 7 added the React-Compiler analysis rules
      // (set-state-in-effect, refs, purity, immutability…); they flag 180+
      // pre-existing working patterns, so the config keeps the classic v5
      // contract (rules-of-hooks + exhaustive-deps) until a deliberate
      // migration pass can address them one by one
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'react-refresh/only-export-components': 'off',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      // eslint 10 turned these two on by default; the codebase predates them
      // and they flag working patterns (scratch vectors assigned then .set(),
      // rethrown errors without a cause), so they stay off until a deliberate
      // pass can address them one by one
      'no-useless-assignment': 'off',
      'preserve-caught-error': 'off',
    },
  },
  {
    // Node-environment developer scripts (BLD-02): the tools/desktop
    // scripts' console/process usage and intentionally unused destructure
    // names are fine under the Node globals block. The
    // repo-side runner scripts (scripts/*.mjs) ride the same block.
    files: ['tools/**/*.mjs', 'desktop/**/*.mjs', 'scripts/**/*.mjs', 'scripts/**/*.js', 'tests/e2e/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        console: 'readonly',
        process: 'readonly',
        Buffer: 'readonly',
        __dirname: 'readonly',
        URL: 'readonly',
        fetch: 'readonly',
        setTimeout: 'readonly',
        // the classroom relay core runs its presence sweep on an interval
        setInterval: 'readonly',
        clearInterval: 'readonly',
        performance: 'readonly',
        // the desktop scripts run under Bun — its globals are ambient there
        Bun: 'readonly',
        // the window-state persistence debounces with the full timer pair
        clearTimeout: 'readonly',
        Response: 'readonly',
        Request: 'readonly',
        // the in-page debug agents touch the DOM (localStorage/events)
        document: 'readonly',
        window: 'readonly',
        localStorage: 'readonly',
        Event: 'readonly',
        CustomEvent: 'readonly',
        navigator: 'readonly',
        requestAnimationFrame: 'readonly',
        location: 'readonly',
        getComputedStyle: 'readonly',
        // the visual-check runner drives Playwright
        browser: 'readonly',
      },
    },
    rules: {
      'no-console': 'off',
      // developer audit scripts intentionally keep unused destructure names
      // (e.g. eyecheck.mjs's pz/nz symmetry probes) — they never ship
      '@typescript-eslint/no-unused-vars': 'off',
      // the same eslint-10 defaults kept off above, for the .mjs tooling
      'no-useless-assignment': 'off',
      'preserve-caught-error': 'off',
    },
  },
)
