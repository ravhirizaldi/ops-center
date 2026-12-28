import js from '@eslint/js'
import ts from 'typescript-eslint'
export default [
  {
    ignores: [
      '**/dist/**',
      '**/.wrangler/**',
      '**/worker-configuration.d.ts',
      'apps/mobile/build/**',
      'apps/mobile/.dart_tool/**',
      'test-results/**',
      'playwright-report/**',
    ],
  },
  { files: ['**/*.{ts,tsx}'], ...js.configs.recommended },
  ...ts.configs.recommended,
]
