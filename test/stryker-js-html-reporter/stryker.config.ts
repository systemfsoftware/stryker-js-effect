import { installedPlugin, sharedConfig } from '@systemfsoftware/stryker-config'
import type { PartialStrykerOptions } from '@systemfsoftware/stryker-js/config'

const config = {
  ...sharedConfig,
  testRunner: {
    plugin: installedPlugin('@systemfsoftware/stryker-js-vitest-runner', import.meta.url),
    options: { configFile: 'vitest.config.ts', dir: '.', related: true },
  },
  checkers: [{ plugin: installedPlugin('@systemfsoftware/stryker-js-typescript-checker', import.meta.url) }],
  ignorers: [
    import.meta.resolve('@systemfsoftware/stryker-ignorer-effect-schema-declarations'),
    import.meta.resolve('@systemfsoftware/stryker-ignorer-in-source-vitest-block'),
  ],
  mutate: [
    '../../packages/stryker-js-html-reporter/src/**/*.workflow.ts',
    '../../packages/stryker-js-html-reporter/src/**/*.schema.ts',
    '!../../packages/stryker-js-html-reporter/src/**/*.test.ts',
    '!../../packages/stryker-js-html-reporter/src/**/*.property.test.ts',
    '!../../packages/stryker-js-html-reporter/src/**/*.d.ts',
    '!../../packages/stryker-js-html-reporter/src/**/__tests__/**',
  ],
  dryRunTimeoutMinutes: 10,
} satisfies PartialStrykerOptions

export default config
