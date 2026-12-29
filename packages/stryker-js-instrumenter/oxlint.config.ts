import recommended from '@systemfsoftware/oxlint-config-recommended'
import { defineConfig } from 'oxlint'

import { effectSpellingRulesOff } from '../../oxlint-effect-spelling-rules.ts'
import { workflowPropertyRuleExemptionsFor } from '../../oxlint-workflow-property-exemptions.ts'

const workflowPropertyExemptions = workflowPropertyRuleExemptionsFor('packages/stryker-js-instrumenter')

export default defineConfig({
  extends: [recommended, effectSpellingRulesOff],

  rules: {
    'effecttsgo/unstable-api-usage': 'off',
    'typescript/no-unnecessary-condition': 'error',
    'typescript/strict-boolean-expressions': 'error',
    'typescript/no-non-null-assertion': 'error',
    '@systemfsoftware/oxlint-plugin-cell-architecture/ban-classes': 'error',
    'no-restricted-globals': ['error', { name: 'process', message: 'use @effect/platform instead' }],
  },

  overrides: workflowPropertyExemptions.length === 0 ? [] : [{
    files: [...workflowPropertyExemptions],
    rules: {
      '@systemfsoftware/oxlint-plugin-test-discipline/workflow-property-subject': 'off',
      '@systemfsoftware/oxlint-plugin-test-discipline/workflow-property-draws-command': 'off',
      '@systemfsoftware/oxlint-plugin-test-discipline/no-throw-in-property': 'off',
    },
  }],

  ignorePatterns: [...(recommended.ignorePatterns ?? []), '**/testResources/**'],
})
