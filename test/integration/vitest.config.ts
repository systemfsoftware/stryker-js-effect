import { defineConfig, sharedConfig } from '@systemfsoftware/vitest-config'

const SETUP_TIMEOUT_MS = 600_000
const TEST_TIMEOUT_MS = 900_000

export default defineConfig({
  ...sharedConfig,
  test: {
    ...sharedConfig.test,
    environment: 'node',
    globals: false,
    globalSetup: ['./src/fixtures/global-setup.ts'],
    setupFiles: ['@systemfsoftware/stryker-process-coverage/setup'],
    include: ['tests/**/*.test.ts', 'src/**/__tests__/*.test.ts', 'src/**/*.test.ts'],
    passWithNoTests: false,
    testTimeout: TEST_TIMEOUT_MS,
    hookTimeout: SETUP_TIMEOUT_MS,
    teardownTimeout: 30_000,
    fileParallelism: false,
    coverage: {
      enabled: true,
      provider: 'istanbul',
      allowExternal: true,
      excludeAfterRemap: true,
      exclude: [
        '**/*.test.ts',
        '**/__tests__/**',
        '**/*.d.ts',
        '**/*.json',
        '**/node_modules/**',
        '**/dist/**',
        '**/testResources/**',
        '**/test/integration/**',
        'src/**',
        'tests/**',
      ],
      reporter: ['text', 'json'],
      reportsDirectory: './coverage',
    },
  },
})
