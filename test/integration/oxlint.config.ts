import { defineConfig } from 'oxlint'

const implementationPackages = [
  '@systemfsoftware/stryker-js',
  '@systemfsoftware/stryker-js-instrumenter',
  '@systemfsoftware/stryker-js-vitest-runner',
  '@systemfsoftware/stryker-js-typescript-checker',
  '@systemfsoftware/stryker-js-html-reporter',
  '@systemfsoftware/stryker-js-plugin-runtime',
  '@systemfsoftware/stryker-js-engine',
  '@systemfsoftware/stryker-js-language',
]

const implementationImportGroups = implementationPackages.flatMap((name) => [name, `${name}/*`])

const IMPLEMENTATION_IMPORT_MESSAGE =
  'tests/ decode the packed CLI through contracts: import @systemfsoftware/stryker-test-harness, @systemfsoftware/stryker-oracle, @systemfsoftware/stryker-js-cli-contract or @systemfsoftware/stryker-js-plugin-interface, never a Stryker implementation.'

const journeyFiles = [
  'tests/diff-scoped-plan.integration.test.ts',
  'tests/enterprise-composite-checker.integration.test.ts',
  'tests/enterprise-monorepo-sabotage.integration.test.ts',
  'tests/enterprise-mutation-lifecycle.integration.test.ts',
  'tests/enterprise-mutator-edge-cases.integration.test.ts',
  'tests/enterprise-runner-resilience.integration.test.ts',
  'tests/failing-run.integration.test.ts',
  'tests/mutation-run.integration.test.ts',
  'tests/run-agreement.integration.test.ts',
  'tests/svelte-app.integration.test.ts',
  'tests/typescript-checker.integration.test.ts',
  'tests/vitest-nested-describe.integration.test.ts',
  'tests/vm-vitest.integration.test.ts',
]

export default defineConfig({
  categories: { correctness: 'error' },
  plugins: ['vitest'],
  rules: {
    'typescript/no-non-null-assertion': 'error',
    'typescript/no-unnecessary-condition': 'error',
    'typescript/strict-boolean-expressions': 'error',
    'vitest/no-conditional-expect': 'error',
    'vitest/expect-expect': ['error', { assertFunctionNames: ['expect', 'fc.assert'] }],
  },
  overrides: [
    {
      files: ['tests/**'],
      rules: {
        'no-console': 'error',
      },
    },
    {
      files: journeyFiles,
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [{ group: implementationImportGroups, message: IMPLEMENTATION_IMPORT_MESSAGE }],
          },
        ],
      },
    },
  ],
})
