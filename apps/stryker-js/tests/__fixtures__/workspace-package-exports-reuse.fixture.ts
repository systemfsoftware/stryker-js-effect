import { RunEvent } from '@systemfsoftware/stryker-js-cli-contract'
import * as Arr from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as Fiber from 'effect/Fiber'
import * as FileSystem from 'effect/FileSystem'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import * as ChildProcess from 'effect/process/ChildProcess'
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner'
import * as S from 'effect/Schema'
import * as Scope from 'effect/Scope'
import * as Stream from 'effect/Stream'

import {
  copyTemplate,
  copyTemplateInto,
  firstRunMetaPath,
  firstRunProjectPath,
  type PreparedRunKey,
  preparedRunKeyOf,
  restoreFirstRunProject,
  saveFirstRunProject,
  writeFilesTo,
} from './fixture-store.js'

export const STRYKER_BIN = decodeURIComponent(new URL('../../dist/main.mjs', import.meta.url).pathname)

const CLOSURE_ONLY_RUNNER_PLUGIN = new URL('./closure-only-runner/index.mjs', import.meta.url).href

const encodeJsonText = (value: S.Json): string =>
  Option.getOrThrowWith(
    S.encodeOption(S.fromJsonString(S.Json))(value),
    () => new Error('workspace fixture value must encode as JSON'),
  )

export const MODULE_REPORTING_RUNNER = "testRunner: 'vm',\n  coverageAnalysis: 'perTest',"

export const CLOSURE_ONLY_RUNNER = `testRunner: { plugin: ${
  encodeJsonText(CLOSURE_ONLY_RUNNER_PLUGIN)
} },\n  coverageAnalysis: 'off',`

export const configOf = (runner: string): string =>
  `export default {
  ${runner}
  testFiles: ['test/**/*.test.js'],
  mutate: ['src/**/*.js'],
  incremental: true,
  incrementalFile: 'reports/stryker-incremental.json',
  checkers: [],
  concurrency: 1,
  reporters: [],
  cleanTempDir: 'always',
}
`

const TEST = [
  "import { expect, test } from 'vitest'",
  "import { double } from '@fixture/lib'",
  "import { add } from '../src/math.js'",
  '',
  "test('adds a doubled number', () => {",
  '  expect(add(1, double(2))).toBe(5)',
  '})',
  '',
].join('\n')

export const UNRELATED_FILE = 'tools/unrelated.js'

export interface RunOutcome {
  readonly exitCode: number
  readonly reuse: Option.Option<RunEvent.ReuseReported>
}

export interface RunPair {
  readonly first: RunOutcome
  readonly second: RunOutcome
}

export interface ReuseCounts {
  readonly reused: number
  readonly ran: number
  readonly refusedFor: ReadonlyArray<string>
}

export type Services = FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner

const decodeStdout = S.decodeOption(RunEvent.RunEventWireText)

export const reuseOf = (stdout: string): Option.Option<RunEvent.ReuseReported> =>
  Option.flatMap(
    decodeStdout(stdout),
    Arr.findFirst((event): event is RunEvent.ReuseReported => S.is(RunEvent.ReuseReported)(event)),
  )

const spawnRunWithStderr = (
  root: string,
): Effect.Effect<RunOutcome & { readonly stderr: string }, never, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.scoped(
    Effect.gen(function*() {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const handle = yield* spawner.spawn(
        ChildProcess.make(globalThis.process.execPath, [STRYKER_BIN, 'run'], {
          cwd: root,
          stdin: 'ignore',
          stdout: 'pipe',
          stderr: 'pipe',
          env: { STRYKER_MODE: 'machine', NO_COLOR: '1', GITHUB_ACTIONS: '', ALLOW_LOCAL_MUTATION: '1' },
          extendEnv: true,
        }),
      )
      const stdout = yield* Effect.forkScoped(handle.stdout.pipe(Stream.decodeText, Stream.mkString))
      const stderr = yield* Effect.forkScoped(handle.stderr.pipe(Stream.decodeText, Stream.mkString))
      const exitCode = yield* handle.exitCode
      return {
        exitCode: Number(exitCode),
        reuse: reuseOf(yield* Fiber.join(stdout)),
        stderr: yield* Fiber.join(stderr),
      }
    }),
  ).pipe(Effect.orDie)

export const spawnRun = (root: string): Effect.Effect<RunOutcome, never, ChildProcessSpawner.ChildProcessSpawner> =>
  spawnRunWithStderr(root).pipe(
    Effect.map(({ exitCode, reuse }) => ({ exitCode, reuse })),
  )

export const countsOf = (reuse: Option.Option<RunEvent.ReuseReported>): ReuseCounts =>
  Option.match(reuse, {
    onNone: () => ({ reused: -1, ran: -1, refusedFor: ['no reuse event'] }),
    onSome: (event) => ({
      reused: event.reused,
      ran: event.ran,
      refusedFor: Object.entries(event.refused).filter(([, count]) => count !== 0).map(([reason]) => reason),
    }),
  })

const encodeManifest = S.encodeEffect(S.fromJsonString(S.Json))

const writeFile = (root: string, relative: string, content: string): Effect.Effect<void, never, Services> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const target = path.join(root, relative)
    yield* fs.makeDirectory(path.dirname(target), { recursive: true })
    yield* fs.writeFileString(target, content)
  }).pipe(Effect.orDie)

export const writeWorkspaceFile = (
  input: { readonly root: string; readonly relative: string; readonly content: string },
): Effect.Effect<void, never, Services> => writeFile(input.root, input.relative, input.content)

interface ProjectLayout {
  readonly test: string
  readonly libFiles: ReadonlyArray<readonly [string, string]>
}

const ESM_IMPORTER: ProjectLayout = { test: TEST, libFiles: [] }

const COMMONJS_TEST = [
  "import { createRequire } from 'node:module'",
  "import { expect, test } from 'vitest'",
  "import { add } from '../src/math.js'",
  '',
  'const require = createRequire(import.meta.url)',
  "const { double } = require('@fixture/lib')",
  '',
  "test('adds a doubled number', () => {",
  '  expect(add(1, double(2))).toBe(5)',
  '})',
  '',
].join('\n')

const COMMONJS_IMPORTER: ProjectLayout = {
  test: COMMONJS_TEST,
  libFiles: [['lib/dist/index.cjs', 'exports.double = (value) => value * 2\n']],
}

const TYPES_FIRST_EXPORTS: S.Json = { '.': { import: { types: './dist/index.d.ts', default: './dist/index.js' } } }

const FLAT_TYPES_FIRST_EXPORTS: S.Json = { '.': { types: './dist/index.d.ts', default: './dist/index.js' } }

const BARE_CONDITIONS_EXPORTS: S.Json = { types: './dist/index.d.ts', import: './dist/index.js' }

const DUAL_EXPORTS: S.Json = {
  '.': { types: './dist/index.d.ts', import: './dist/index.js', require: './dist/index.cjs' },
}

export interface WorkspaceVariant {
  readonly runner: string
  readonly config: string
  readonly exports: S.Json
  readonly layout: ProjectLayout
}

export const WORKSPACE_VARIANTS = {
  'module-flat': {
    runner: MODULE_REPORTING_RUNNER,
    config: configOf(MODULE_REPORTING_RUNNER),
    exports: { '.': './dist/index.js' },
    layout: ESM_IMPORTER,
  },
  'module-types-first': {
    runner: MODULE_REPORTING_RUNNER,
    config: configOf(MODULE_REPORTING_RUNNER),
    exports: TYPES_FIRST_EXPORTS,
    layout: ESM_IMPORTER,
  },
  'module-array': {
    runner: MODULE_REPORTING_RUNNER,
    config: configOf(MODULE_REPORTING_RUNNER),
    exports: { '.': ['./dist/index.js'] },
    layout: ESM_IMPORTER,
  },
  'module-top-array': {
    runner: MODULE_REPORTING_RUNNER,
    config: configOf(MODULE_REPORTING_RUNNER),
    exports: ['./dist/index.js'],
    layout: ESM_IMPORTER,
  },
  'module-null-subpath': {
    runner: MODULE_REPORTING_RUNNER,
    config: configOf(MODULE_REPORTING_RUNNER),
    exports: { '.': './dist/index.js', './internal/*': null },
    layout: ESM_IMPORTER,
  },
  'closure-flat-types': {
    runner: CLOSURE_ONLY_RUNNER,
    config: configOf(CLOSURE_ONLY_RUNNER),
    exports: FLAT_TYPES_FIRST_EXPORTS,
    layout: ESM_IMPORTER,
  },
  'closure-types-first': {
    runner: CLOSURE_ONLY_RUNNER,
    config: configOf(CLOSURE_ONLY_RUNNER),
    exports: TYPES_FIRST_EXPORTS,
    layout: ESM_IMPORTER,
  },
  'closure-bare': {
    runner: CLOSURE_ONLY_RUNNER,
    config: configOf(CLOSURE_ONLY_RUNNER),
    exports: BARE_CONDITIONS_EXPORTS,
    layout: ESM_IMPORTER,
  },
  'closure-dual-cjs': {
    runner: CLOSURE_ONLY_RUNNER,
    config: configOf(CLOSURE_ONLY_RUNNER),
    exports: DUAL_EXPORTS,
    layout: COMMONJS_IMPORTER,
  },
} as const satisfies Record<string, WorkspaceVariant>

export type WorkspaceVariantKey = keyof typeof WORKSPACE_VARIANTS

export const WORKSPACE_TEST_FILE = 'workspace-package-exports-reuse.integration.test.ts' as const

export type WorkspacePreparedName = PreparedRunKey<typeof WORKSPACE_TEST_FILE>

export const WORKSPACE_BAKED_KEYS = [
  'module-types-first',
  'closure-flat-types',
  'closure-bare',
] as const satisfies ReadonlyArray<WorkspaceVariantKey>

export type BakedWorkspaceKey = (typeof WORKSPACE_BAKED_KEYS)[number]

const writeWorkspaceVariant = (
  root: string,
  key: WorkspaceVariantKey,
): Effect.Effect<void, never, Services> =>
  Effect.gen(function*() {
    const variant = WORKSPACE_VARIANTS[key]
    const libManifest = yield* encodeManifest({ name: '@fixture/lib', type: 'module', exports: variant.exports })
    yield* writeFilesTo(root, [
      ['stryker.config.mjs', variant.config],
      ['test/math.test.js', variant.layout.test],
      ['lib/package.json', libManifest],
      ...variant.layout.libFiles,
    ])
  }).pipe(Effect.orDie)

export const makeWorkspaceProject = (
  key: WorkspaceVariantKey,
): Effect.Effect<string, never, Services | Scope.Scope> =>
  Effect.gen(function*() {
    const root = yield* copyTemplate('workspace-package-exports-reuse/base')
    yield* writeWorkspaceVariant(root, key)
    return root
  }).pipe(Effect.orDie)

export interface Edit {
  readonly file: string
  readonly content: string
}

export const UNRELATED_EDIT: Edit = { file: UNRELATED_FILE, content: 'export const unrelated = 2\n' }

export const RUNTIME_EDIT: Edit = {
  file: 'lib/dist/index.js',
  content: 'export const double = (value) => value + value\n',
}

export const REQUIRE_EDIT: Edit = { file: 'lib/dist/index.cjs', content: 'exports.double = (value) => value + value\n' }

const BakedRunMeta = S.Struct({
  exitCode: S.Finite,
  reuseJson: S.NullOr(S.String),
})

const firstRunName = (key: WorkspaceVariantKey): WorkspacePreparedName => preparedRunKeyOf(WORKSPACE_TEST_FILE, key)

export const readBakedWorkspaceFirst = (
  key: BakedWorkspaceKey,
): Effect.Effect<{ readonly root: string; readonly first: RunOutcome }, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const root = yield* restoreFirstRunProject(firstRunName(key))
    const metaText = yield* fs.readFileString(firstRunMetaPath(firstRunName(key))).pipe(Effect.orDie)
    const meta = yield* S.decodeEffect(S.fromJsonString(BakedRunMeta))(metaText).pipe(Effect.orDie)
    const reuse = meta.reuseJson === null
      ? Option.none<RunEvent.ReuseReported>()
      : S.decodeOption(S.fromJsonString(RunEvent.ReuseReported))(meta.reuseJson)
    return { root, first: { exitCode: meta.exitCode, reuse } }
  }).pipe(Effect.orDie)

export const bakeWorkspaceFirstRuns = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  yield* Effect.forEach(
    WORKSPACE_BAKED_KEYS,
    (key) =>
      Effect.gen(function*() {
        const name = firstRunName(key)
        const project = firstRunProjectPath(name)
        yield* copyTemplateInto('workspace-package-exports-reuse/base', project)
        yield* writeWorkspaceVariant(project, key)
        const first = yield* spawnRunWithStderr(project)
        if (first.exitCode !== 0) {
          return yield* Effect.die(
            new Error(
              `prepared workspace variant ${key} failed with exit code ${first.exitCode}: ${first.stderr}`,
            ),
          )
        }
        const reportPath = path.join(project, 'reports', 'stryker-incremental.json')
        if (!(yield* fs.exists(reportPath))) {
          return yield* Effect.die(
            new Error(`prepared workspace variant ${key} wrote no incremental report at ${reportPath}`),
          )
        }
        const meta = {
          exitCode: first.exitCode,
          reuseJson: Option.match(first.reuse, {
            onNone: () => null,
            onSome: (event) =>
              Option.getOrElse(S.encodeOption(S.fromJsonString(RunEvent.ReuseReported))(event), () => null),
          }),
        }
        const metaText = yield* S.encodeEffect(S.fromJsonString(BakedRunMeta))(meta)
        yield* fs.writeFileString(firstRunMetaPath(name), metaText)
        yield* saveFirstRunProject(name)
      }),
    { concurrency: 3, discard: true },
  )
}).pipe(Effect.orDie)
