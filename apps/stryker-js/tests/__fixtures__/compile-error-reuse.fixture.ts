import * as Option from 'effect/Option'
import * as S from 'effect/Schema'

import { type PreparedRunKey, preparedRunKeyOf } from './fixture-store.js'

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

const encodeJsonText = (value: S.Json): string =>
  Option.getOrThrowWith(
    S.encodeOption(S.fromJsonString(S.Json))(value),
    () => new Error('compile fixture value must encode as JSON'),
  )

const encodePrettyJsonText = (value: S.Json): string =>
  Option.getOrThrowWith(
    S.encodeOption(S.fromJsonString(S.Json, { space: 2 }))(value),
    () => new Error('compile fixture value must encode as JSON'),
  )

const configSourceOf = (directory: string, twoModules: boolean): string => {
  const mutate = twoModules ? `['${COMPILE_SUBJECT_FILE}', '${COMPILE_OTHER_FILE}']` : `['${COMPILE_SUBJECT_FILE}']`
  return `export default {
  testRunner: 'vm',
  plugins: [],
  reporters: [],
  checkers: [{ plugin: ${encodeJsonText(COMPILE_CHECKER_PLUGIN)} }],
  testFiles: ['test/**/*.mjs'],
  mutate: ${mutate},
  coverageAnalysis: 'perTest',
  cleanTempDir: 'always',
  incremental: true,
  incrementalFile: ${encodeJsonText(`${directory}/reports/main.json`)},
}
`
}

export const compileConfigSourceOf = (directory: string): string => configSourceOf(directory, false)

export const compileTwoModuleConfigSourceOf = (directory: string): string => configSourceOf(directory, true)

export const COMPILE_BASE_TSCONFIG_FILE = 'tsconfig.base.json'

export const COMPILE_BASE_TSCONFIG_SOURCE = encodePrettyJsonText(
  { compilerOptions: { target: 'ES2022', strict: true } },
) + '\n'

export const COMPILE_EXTENDS_TSCONFIG_SOURCE = encodePrettyJsonText(
  { extends: `./${COMPILE_BASE_TSCONFIG_FILE}`, compilerOptions: { target: 'ES2022' }, include: ['src'] },
) + '\n'

export const COMPILE_TEST_FILE = 'compile-error-reuse.integration.test.ts' as const

export type CompilePreparedName = PreparedRunKey<typeof COMPILE_TEST_FILE>

export const COMPILE_BAKED_NAMES = {
  configured: preparedRunKeyOf(COMPILE_TEST_FILE, 'configured'),
  default: preparedRunKeyOf(COMPILE_TEST_FILE, 'default'),
} as const

export const BakedCompileFirstRunMeta = S.Struct({
  reuseJson: S.NullOr(S.String),
  testRunnerStartups: S.Finite,
  dryRunTestRunners: S.Finite,
})
