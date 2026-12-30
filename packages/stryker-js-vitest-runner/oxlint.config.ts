import recommended from '@systemfsoftware/oxlint-config-recommended'
import { defineConfig } from 'oxlint'

import { effectSpellingRulesOff } from '../../oxlint-effect-spelling-rules.ts'

const userProjectSetupFile = 'sandbox/stryker-setup.ts'
const moduleHookBootstrap = 'src/main.ts'

export default defineConfig({
  extends: [recommended, effectSpellingRulesOff],
  rules: {
    'effecttsgo/unstable-api-usage': 'off',
    'typescript/no-unnecessary-condition': 'error',
    'typescript/strict-boolean-expressions': 'error',
    'typescript/no-non-null-assertion': 'error',
    'no-restricted-globals': ['error', { name: 'process', message: 'use @effect/platform instead' }],
  },
  overrides: [
    {
      files: [moduleHookBootstrap],
      rules: {
        'no-restricted-imports': 'off',
        '@systemfsoftware/effect-platform/entrypoint-interprets-once': 'off',
      },
    },
    {
      files: [userProjectSetupFile],
      rules: {
        '@systemfsoftware/oxlint-plugin-test-discipline/vitest-from-systemfsoftware-vitest': 'off',
        'no-empty-pattern': ['error', { allowObjectPatternsAsParameters: true }],
      },
    },
    { files: ['**/*'], rules: { complexity: 'off' } },
  ],
  ignorePatterns: [...(recommended.ignorePatterns ?? []), '**/testResources/**'],
})
