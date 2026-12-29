import { describe, it } from '@systemfsoftware/vitest'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'

import { analyzeImportClosure } from '../import-closure.cell.js'
import { nodePlatformLayer } from '../node-platform.js'
import type { SourceParser } from '../source-parser.service.js'

type FixtureFiles = Readonly<Record<string, string>>

interface ClosureObservation {
  readonly files: readonly string[]
  readonly open: boolean
}

interface ParsingRow {
  readonly name: string
  readonly files: FixtureFiles
  readonly expected: ClosureObservation
}

const TEST_FILE = 'test/forms.test.ts'

const VITEST_STUB: FixtureFiles = {
  'node_modules/vitest/package.json': '{"name":"vitest","main":"index.js"}',
  'node_modules/vitest/index.js':
    'export const test = () => undefined\nexport const vi = {}\nexport const vitest = {}\n',
}

const EVERY_FORM: FixtureFiles = {
  'src/all.ts': 'export const all = 1\n',
  'src/named.ts': 'export const named = 1\n',
  'src/do-mocked.ts': 'export const doMocked = 1\n',
  'src/unmocked.ts': 'export const unmocked = 1\n',
  'src/import-mocked.ts': 'export const importMocked = 1\n',
  'src/vitest-mocked.ts': 'export const vitestMocked = 1\n',
  'src/unreached.ts': 'export const unreached = 1\n',
  [TEST_FILE]: [
    "import { test, vi, vitest } from 'vitest'",
    "export * from '../src/all.js'",
    "export { named } from '../src/named.js'",
    "vi.doMock('../src/do-mocked.js')",
    "vi.unmock('../src/unmocked.js')",
    "vi.importMock('../src/import-mocked.js')",
    "vitest.mock('../src/vitest-mocked.js')",
    "vi.fn('../src/unreached.js')",
    'const pattern = /forms?/giu',
    'const big = 9007199254740993n',
    "test('forms', () => { pattern; big })",
    '',
  ].join('\n'),
}

const TEMPLATE_SPECIFIER: FixtureFiles = {
  'src/lazy.ts': 'export const lazy = 1\n',
  [TEST_FILE]:
    "import { test } from 'vitest'\nconst lazy = import(`../src/lazy.js`)\ntest('template', () => { lazy })\n",
}

const UNPARSABLE: FixtureFiles = {
  'src/static.ts': 'export const stat = 1\n',
  [TEST_FILE]: "import { test } from 'vitest'\nimport { stat } from '../src/static.js'\ntest('broken', () => { stat\n",
}

const ESCAPED_SPECIFIER: FixtureFiles = {
  'src/a.ts': 'export const a = 1\n',
  [TEST_FILE]: "import { test } from 'vitest'\nimport { a } from '../src/\\x61.js'\ntest('escaped', () => { a })\n",
}

const BIGINT_MOCK: FixtureFiles = {
  'src/kept.ts': 'export const kept = 1\n',
  [TEST_FILE]:
    "import { test, vi } from 'vitest'\nimport { kept } from '../src/kept.js'\nvi.mock(1n)\ntest('bigint mock', () => { kept })\n",
}

const rows: readonly ParsingRow[] = [
  {
    name: 'Re-exports and every vitest mock form are followed while regex and bigint literals parse cleanly',
    files: EVERY_FORM,
    expected: {
      files: [
        'src/all.ts',
        'src/do-mocked.ts',
        'src/import-mocked.ts',
        'src/named.ts',
        'src/unmocked.ts',
        'src/vitest-mocked.ts',
        TEST_FILE,
      ],
      open: false,
    },
  },
  {
    name: 'A dynamic import written as a template literal opens the closure',
    files: TEMPLATE_SPECIFIER,
    expected: { files: [TEST_FILE], open: true },
  },
  {
    name: 'A test file the parser rejects opens its closure and follows none of its imports',
    files: UNPARSABLE,
    expected: { files: [TEST_FILE], open: true },
  },
  {
    name: 'An import specifier written with an escape names the module its cooked text spells',
    files: ESCAPED_SPECIFIER,
    expected: { files: ['src/a.ts', TEST_FILE], open: false },
  },
  {
    name: 'A vitest mock of a bigint literal neither names a module nor opens the closure',
    files: BIGINT_MOCK,
    expected: { files: ['src/kept.ts', TEST_FILE], open: false },
  },
]

const writeFixture = (
  files: FixtureFiles,
): Effect.Effect<string, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* fs.makeTempDirectory({ prefix: 'stryker-import-closure-parsing-' })
    yield* Effect.forEach(
      Object.entries({ ...VITEST_STUB, ...files }),
      ([file, content]) =>
        fs.makeDirectory(path.dirname(path.join(root, file)), { recursive: true }).pipe(
          Effect.andThen(fs.writeFileString(path.join(root, file), content)),
        ),
      { discard: true },
    )
    return root
  }).pipe(Effect.orDie)

const observe = (
  root: string,
  files: FixtureFiles,
): Effect.Effect<
  ClosureObservation,
  never,
  FileSystem.FileSystem | Path.Path | SourceParser
> =>
  Effect.gen(function*() {
    const path = yield* Path.Path
    const analysis = yield* analyzeImportClosure({
      rootDir: root,
      projectFiles: Object.keys(files),
      testFiles: [path.join(root, TEST_FILE)],
      globalInputs: [],
    }).pipe(Effect.orDie)
    return Option.getOrElse(
      Option.map(
        Option.fromUndefinedOr(analysis.closures.find((closure) => closure.testFile === TEST_FILE)),
        (closure) => ({ files: [...closure.files].sort(), open: closure.open }),
      ),
      () => ({ files: [], open: false }),
    )
  })

describe('reading the import forms of a module from its parsed source', () => {
  it.each(rows)('$name', function*(row, { expect }) {
    const observation = yield* Effect.gen(function*() {
      const root = yield* writeFixture(row.files)
      return yield* observe(root, row.files).pipe(
        Effect.ensuring(
          FileSystem.FileSystem.pipe(
            Effect.flatMap((fs) => fs.remove(root, { recursive: true })),
            Effect.ignore,
          ),
        ),
      )
    }).pipe(Effect.provide(nodePlatformLayer))
    yield* expect(observation).toEqual(row.expected)
  })
})
