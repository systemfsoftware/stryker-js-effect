import recommended from '@systemfsoftware/oxlint-config-recommended'
import { defineConfig } from 'oxlint'

import { effectSpellingRulesOff } from '../../oxlint-effect-spelling-rules.ts'

export default defineConfig({
  extends: [recommended, effectSpellingRulesOff],

  rules: {
    'effecttsgo/unstable-api-usage': 'off',
    'typescript/no-unnecessary-condition': 'error',
    'typescript/strict-boolean-expressions': 'error',
    'typescript/no-non-null-assertion': 'error',
    'no-restricted-globals': ['error', { name: 'process', message: 'use @effect/platform instead' }],
  },

  overrides: [{ files: ['**/*'], rules: { complexity: 'off' } }],

  ignorePatterns: [
    ...(recommended.ignorePatterns ?? []),
    '**/src/generated/**',
  ],
})
