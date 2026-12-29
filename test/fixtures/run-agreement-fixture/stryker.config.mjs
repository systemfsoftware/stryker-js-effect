export default {
  testRunner: 'vm',
  plugins: [],
  reporters: ['json'],
  jsonReporter: { fileName: 'reports/mutation/mutation.json' },
  checkers: [],
  mutate: ['src/**/*.js'],
  coverageAnalysis: 'perTest',
  concurrency: 1,
  cleanTempDir: 'always',
  thresholds: { high: 80, low: 60, break: null },
  incremental: true,
  incrementalFile: 'reports/main.json',
}
