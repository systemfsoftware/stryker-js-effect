import * as S from 'effect/Schema'

export const COMPILE_CHECKER_PLUGIN = new URL('./program-digesting-checker/index.mjs', import.meta.url).href

export const COMPILE_SUBJECT_FILE = 'src/lib/subject.ts'
export const COMPILE_OTHER_FILE = 'src/lib/other.ts'

export const COMPILE_OTHER_SOURCE = 'export const tripled = (value: number): number => value * 3\n'

export const COMPILE_OTHER_TEST_SOURCE = [
  "import { expect, test } from 'vitest'",
  "import { tripled } from '../src/lib/other.ts'",
  '',
  "test('triples a number', () => {",
  '  expect(tripled(2)).toBe(6)',
  '})',
  '',
].join('\n')

const configSourceOf = (directory: string, twoModules: boolean): string => {
  const mutate = twoModules ? `['${COMPILE_SUBJECT_FILE}', '${COMPILE_OTHER_FILE}']` : `['${COMPILE_SUBJECT_FILE}']`
  return `export default {
  testRunner: 'vm',
  plugins: [],
  reporters: [],
  checkers: [{ plugin: ${JSON.stringify(COMPILE_CHECKER_PLUGIN)} }],
  testFiles: ['test/**/*.mjs'],
  mutate: ${mutate},
  coverageAnalysis: 'perTest',
  cleanTempDir: 'always',
  incremental: true,
  incrementalFile: ${JSON.stringify(`${directory}/reports/main.json`)},
}
`
}

export const compileConfigSourceOf = (directory: string): string => configSourceOf(directory, false)

export const compileTwoModuleConfigSourceOf = (directory: string): string => configSourceOf(directory, true)

export const COMPILE_BASE_TSCONFIG_FILE = 'tsconfig.base.json'

export const COMPILE_BASE_TSCONFIG_SOURCE = JSON.stringify(
  { compilerOptions: { target: 'ES2022', strict: true } },
  null,
  2,
) + '\n'

export const COMPILE_EXTENDS_TSCONFIG_SOURCE = JSON.stringify(
  { extends: `./${COMPILE_BASE_TSCONFIG_FILE}`, compilerOptions: { target: 'ES2022' }, include: ['src'] },
  null,
  2,
) + '\n'

export const COMPILE_BAKED_NAMES = {
  configured: 'compile-error-reuse-configured',
  default: 'compile-error-reuse-default',
  extends: 'compile-error-reuse-extends',
  twoModule: 'compile-error-reuse-two-module',
} as const

export const BakedCompileFirstRunMeta = S.Struct({
  exitSuccess: S.Boolean,
  reuseJson: S.NullOr(S.String),
  testRunnerStartups: S.Finite,
  dryRunTestRunners: S.Finite,
})
