import { describe, it } from '@systemfsoftware/vitest'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import type { PlatformError } from 'effect/PlatformError'
import type * as S from 'effect/Schema'

import { analyzeImportClosure, type ImportClosureAnalysis } from '../import-closure.cell.js'
import { nodePlatformLayer } from '../node-platform.js'
import type { SourceParser } from '../source-parser.service.js'

type ClosurePorts = FileSystem.FileSystem | Path.Path | SourceParser

type FixtureFiles = Readonly<Record<string, string>>

interface FixtureSpec {
  readonly files: FixtureFiles
  readonly links?: FixtureFiles
  readonly testFiles: readonly string[]
  readonly globalInputs?: readonly string[]
  readonly changed?: FixtureFiles
  readonly observedModules?: Readonly<Record<string, readonly string[]>>
}

interface Observation {
  readonly before: ImportClosureAnalysis
  readonly after: ImportClosureAnalysis
  readonly projectFiles: readonly string[]
}

const VITEST_STUB: FixtureFiles = {
  'node_modules/vitest/package.json': '{"name":"vitest","main":"index.js"}',
  'node_modules/vitest/index.js':
    'export const test = () => undefined\nexport const expect = () => undefined\nexport const beforeAll = () => undefined\nexport const vi = { mock: () => undefined, importActual: () => undefined }\n',
}

const writeFileAt = (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  root: string,
  file: string,
  content: string,
): Effect.Effect<void, PlatformError> => {
  const target = path.join(root, file)
  return fs.makeDirectory(path.dirname(target), { recursive: true }).pipe(
    Effect.andThen(fs.writeFileString(target, content)),
  )
}

const writeFixture = (spec: FixtureSpec): Effect.Effect<string, PlatformError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* fs.makeTempDirectory({ prefix: 'stryker-import-closure-' })
    yield* Effect.forEach(
      Object.entries({ ...VITEST_STUB, ...spec.files }),
      ([file, content]) => writeFileAt(fs, path, root, file, content),
      { discard: true },
    )
    yield* Effect.forEach(
      Object.entries(spec.links ?? {}),
      ([link, target]) => {
        const linkPath = path.join(root, link)
        return fs.makeDirectory(path.dirname(linkPath), { recursive: true }).pipe(
          Effect.andThen(fs.symlink(path.join(root, target), linkPath)),
        )
      },
      { discard: true },
    )
    return root
  })

const removeDirectory = (root: string): Effect.Effect<void, never, FileSystem.FileSystem> =>
  Effect.ignore(FileSystem.FileSystem.pipe(Effect.flatMap((fs) => fs.remove(root, { recursive: true }))))

const OBSERVED_SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/

const observedModulesOf = (
  path: Path.Path,
  root: string,
  observed: Readonly<Record<string, readonly string[]>> | undefined,
): { readonly observedModules?: Readonly<Record<string, readonly string[]>> } =>
  observed === undefined
    ? {}
    : {
      observedModules: Object.fromEntries(
        Object.entries(observed).map(([testFile, keys]) => [
          path.join(root, testFile),
          keys.map((key) => OBSERVED_SCHEME.test(key) ? key : path.join(root, key)),
        ]),
      ),
    }

interface ClosureInput {
  readonly rootDir: string
  readonly projectFiles: readonly string[]
  readonly testFiles: readonly string[]
  readonly globalInputs: readonly string[]
  readonly observedModules?: Readonly<Record<string, readonly string[]>>
}

const inputOf = (path: Path.Path, root: string, spec: FixtureSpec): ClosureInput => ({
  rootDir: root,
  projectFiles: Object.keys({ ...VITEST_STUB, ...spec.files }).filter((file) => !file.startsWith('node_modules/')),
  testFiles: spec.testFiles.map((file) => path.join(root, file)),
  globalInputs: (spec.globalInputs ?? []).map((file) => path.join(root, file)),
  ...observedModulesOf(path, root, spec.observedModules),
})

const observe = (
  root: string,
  spec: FixtureSpec,
): Effect.Effect<Observation, PlatformError, ClosurePorts> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const input = inputOf(path, root, spec)
    const before = yield* analyzeImportClosure(input)
    yield* Effect.forEach(
      Object.entries(spec.changed ?? {}),
      ([file, content]) => fs.writeFileString(path.join(root, file), content),
      { discard: true },
    )
    const after = yield* analyzeImportClosure(input)
    return { before, after, projectFiles: input.projectFiles }
  })

interface EvidenceObservation {
  readonly before: ImportClosureAnalysis
  readonly afterObserved: ImportClosureAnalysis
  readonly afterUnreached: ImportClosureAnalysis
}

const observeEvidence = (
  root: string,
  spec: FixtureSpec,
): Effect.Effect<EvidenceObservation, PlatformError, ClosurePorts> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const input = inputOf(path, root, spec)
    const before = yield* analyzeImportClosure(input)
    yield* fs.writeFileString(path.join(root, 'src/plugin.ts'), 'export const plugin = 2\n')
    const afterObserved = yield* analyzeImportClosure(input)
    yield* fs.writeFileString(path.join(root, 'src/other.ts'), 'export const other = 1\n')
    const afterUnreached = yield* analyzeImportClosure(input)
    return { before, afterObserved, afterUnreached }
  })

const closureOf = (analysis: ImportClosureAnalysis, testFile: string) =>
  Option.fromUndefinedOr(analysis.closures.find((closure) => closure.testFile === testFile))

const filesOf = (analysis: ImportClosureAnalysis, testFile: string): readonly string[] =>
  Option.getOrElse(Option.map(closureOf(analysis, testFile), (closure) => [...closure.files].sort()), () => [])

const openOf = (analysis: ImportClosureAnalysis, testFile: string): boolean =>
  Option.getOrElse(Option.map(closureOf(analysis, testFile), (closure) => closure.open), () => true)

const digestOf = (analysis: ImportClosureAnalysis, testFile: string): string =>
  Option.getOrElse(Option.map(closureOf(analysis, testFile), (closure) => closure.digest), () => '')

const digestMoved = (observation: Observation, testFile: string): boolean =>
  digestOf(observation.before, testFile) !== digestOf(observation.after, testFile)

const DEEP_CHAIN: FixtureSpec = {
  files: {
    'src/deep.ts': 'export const deep = 1\n',
    'src/helper.ts': "import { deep } from './deep.js'\nexport const helper = deep + 1\n",
    'src/unused.ts': 'export const unused = 0\n',
    'test/answer.test.ts':
      "import { expect, test } from 'vitest'\nimport { helper } from '../src/helper.js'\ntest('adds one', () => expect(helper).toBe(2))\n",
  },
  testFiles: ['test/answer.test.ts'],
  changed: { 'src/deep.ts': 'export const deep = 2\n' },
}

const UNREACHED: FixtureSpec = {
  files: {
    'src/used.ts': 'export const used = 1\n',
    'src/unused.ts': 'export const unused = 0\n',
    'test/answer.test.ts':
      "import { test } from 'vitest'\nimport { used } from '../src/used.js'\ntest('used', () => { used })\n",
  },
  testFiles: ['test/answer.test.ts'],
  changed: { 'src/unused.ts': 'export const unused = 1\n' },
}

const CYCLE: FixtureSpec = {
  files: {
    'src/a.ts': "import { b } from './b.js'\nexport const a = (): number => (b() > 0 ? 1 : 0)\n",
    'src/b.ts': "import { a } from './a.js'\nexport const b = (): number => a()\n",
    'test/cycle.test.ts':
      "import { test } from 'vitest'\nimport { a } from '../src/a.js'\ntest('cycle', () => { a })\n",
  },
  testFiles: ['test/cycle.test.ts'],
}

const NON_LITERAL: FixtureSpec = {
  files: {
    'src/static.ts': 'export const stat = 1\n',
    'src/lazy.ts': 'export const lazy = 1\n',
    'src/unused.ts': 'export const unused = 0\n',
    'test/dynamic.test.ts':
      "import { test } from 'vitest'\nimport { stat } from '../src/static.js'\nconst name = '../src/lazy.js'\nexport const load = () => import(name)\ntest('stat', () => { stat })\n",
  },
  testFiles: ['test/dynamic.test.ts'],
  changed: { 'src/unused.ts': 'export const unused = 1\n' },
}

const DYNAMIC_EVIDENCE: FixtureSpec = {
  files: {
    'src/plugin.ts': 'export const plugin = 1\n',
    'src/other.ts': 'export const other = 0\n',
    'test/plugin.test.ts':
      "import { test } from 'vitest'\nconst name = '../src/plugin.js'\nexport const load = () => import(name)\ntest('plugin', () => { load })\n",
  },
  testFiles: ['test/plugin.test.ts'],
}

const WITH_EVIDENCE: FixtureSpec = {
  ...DYNAMIC_EVIDENCE,
  observedModules: { 'test/plugin.test.ts': ['src/plugin.ts'] },
}

const WITH_DATA_EVIDENCE: FixtureSpec = {
  ...DYNAMIC_EVIDENCE,
  observedModules: { 'test/plugin.test.ts': ['data:text/javascript,export default 1'] },
}

const WITH_MISSING_EVIDENCE: FixtureSpec = {
  ...DYNAMIC_EVIDENCE,
  observedModules: { 'test/plugin.test.ts': ['src/gone.ts'] },
}

const LITERALS: FixtureSpec = {
  files: {
    'src/lazy.ts': 'export const lazy = 1\n',
    'src/legacy.cjs': 'module.exports = { legacy: 1 }\n',
    'src/folder/index.ts': 'export const folder = 1\n',
    'test/literal.test.ts':
      "import { test } from 'vitest'\nimport { folder } from '../src/folder'\nconst lazy = import('../src/lazy.js')\nconst legacy = require('../src/legacy.cjs')\ntest('literal', () => { folder; lazy; legacy })\n",
  },
  testFiles: ['test/literal.test.ts'],
}

const MOCKED: FixtureSpec = {
  files: {
    'src/clock.ts': 'export const now = (): number => 0\n',
    'test/mock.test.ts':
      "import { vi } from 'vitest'\nvi.mock('../src/clock.js')\nvi.importActual('../src/clock.js')\n",
  },
  testFiles: ['test/mock.test.ts'],
}

const GLOBAL_INPUT: FixtureSpec = {
  files: {
    'vitest.setup.ts': "import { beforeAll } from 'vitest'\nbeforeAll(() => 0)\n",
    'src/shared.ts': 'export const shared = 1\n',
    'test/one.test.ts':
      "import { test } from 'vitest'\nimport { shared } from '../src/shared.js'\ntest('one', () => { shared })\n",
    'test/two.test.ts':
      "import { test } from 'vitest'\nimport { shared } from '../src/shared.js'\ntest('two', () => { shared })\n",
  },
  testFiles: ['test/one.test.ts', 'test/two.test.ts'],
  globalInputs: ['vitest.setup.ts'],
  changed: { 'vitest.setup.ts': "import { beforeAll } from 'vitest'\nbeforeAll(() => 1)\n" },
}

const WORKSPACE_LINK: FixtureSpec = {
  files: {
    'node_modules/dep/package.json': '{"name":"dep","main":"index.js"}',
    'node_modules/dep/index.js': 'export const dep = 1\n',
    'pkgs/lib/package.json':
      '{"name":"@fixture/lib","exports":{".":{"@systemfsoftware/source":"./src/index.ts","default":"./dist/index.js"}}}',
    'pkgs/lib/src/index.ts': 'export const lib = 1\n',
    'pkgs/legacy/package.json': '{"name":"@fixture/legacy","main":"./src/index.ts"}',
    'pkgs/legacy/src/index.ts': 'export const legacy = 1\n',
    'src/app.ts':
      "import { dep } from 'dep'\nimport { lib } from '@fixture/lib'\nimport { legacy } from '@fixture/legacy'\nexport const app = dep + lib + legacy\n",
    'test/link.test.ts':
      "import { test } from 'vitest'\nimport { app } from '../src/app.js'\ntest('app', () => { app })\n",
  },
  links: { 'node_modules/@fixture/lib': 'pkgs/lib', 'node_modules/@fixture/legacy': 'pkgs/legacy' },
  testFiles: ['test/link.test.ts'],
}

const vitestStubAt = (prefix: string): FixtureFiles =>
  Object.fromEntries(Object.entries(VITEST_STUB).map(([file, content]) => [`${prefix}/${file}`, content]))

const SUBPATH_IMPORTS: FixtureSpec = {
  files: {
    'package.json': JSON.stringify({
      name: '@fixture/selfhosted',
      type: 'module',
      imports: {
        '#server/healthcheck': {
          '@systemfsoftware/source': './src/server/healthcheck.ts',
          default: './dist/server/healthcheck.js',
        },
      },
    }),
    'src/server/healthcheck.ts':
      "import { existsSync } from 'fs'\nimport { loopback } from '../loopback.js'\nexport const healthcheck = () => existsSync('.') && loopback()\n",
    'src/loopback.ts':
      "import { createServer } from 'node:http'\nexport const loopback = () => createServer() !== null\n",
    'src/unrelated.schema.ts': 'export const unrelated = 1\n',
    'test/healthcheck.test.ts':
      "import { test } from 'vitest'\nimport { healthcheck } from '#server/healthcheck'\ntest('healthcheck', () => { healthcheck })\n",
  },
  testFiles: ['test/healthcheck.test.ts'],
  changed: { 'src/unrelated.schema.ts': 'export const unrelated = 2\n' },
}

const UNMAPPED_SUBPATH_IMPORT: FixtureSpec = {
  files: {
    'package.json': JSON.stringify({
      name: '@fixture/selfhosted',
      type: 'module',
      imports: { '#other': './src/other.ts' },
    }),
    'src/other.ts': 'export const other = 1\n',
    'test/missing.test.ts':
      "import { test } from 'vitest'\nimport { missing } from '#server/missing'\ntest('missing', () => { missing })\n",
  },
  testFiles: ['test/missing.test.ts'],
}

const IMPORTED_BUILTIN: FixtureSpec = {
  files: {
    'package.json': JSON.stringify({ name: '@fixture/selfhosted', type: 'module', imports: { '#http': 'node:http' } }),
    'src/server.ts': "import { createServer } from '#http'\nexport const server = () => createServer()\n",
    'src/unrelated.schema.ts': 'export const unrelated = 1\n',
    'test/server.test.ts':
      "import { test } from 'vitest'\nimport { server } from '../src/server.js'\ntest('server', () => { server })\n",
  },
  testFiles: ['test/server.test.ts'],
  changed: { 'src/unrelated.schema.ts': 'export const unrelated = 2\n' },
}

const IMPORTED_WORKSPACE_PACKAGE: FixtureSpec = {
  files: {
    'package.json': JSON.stringify({
      name: '@fixture/selfhosted',
      type: 'module',
      imports: { '#lib': '@fixture/lib' },
    }),
    'pkgs/lib/package.json':
      '{"name":"@fixture/lib","exports":{".":{"@systemfsoftware/source":"./src/index.ts","default":"./dist/index.js"}}}',
    'pkgs/lib/src/index.ts': "import { util } from './util.js'\nexport const lib = util\n",
    'pkgs/lib/src/util.ts': 'export const util = 1\n',
    'src/app.ts': "import { lib } from '#lib'\nexport const app = lib\n",
    'src/unrelated.schema.ts': 'export const unrelated = 1\n',
    'test/app.test.ts':
      "import { test } from 'vitest'\nimport { app } from '../src/app.js'\ntest('app', () => { app })\n",
  },
  links: { 'node_modules/@fixture/lib': 'pkgs/lib' },
  testFiles: ['test/app.test.ts'],
  changed: { 'src/unrelated.schema.ts': 'export const unrelated = 2\n' },
}

const UNREADABLE_IMPORTS_ENTRIES: FixtureSpec = {
  files: {
    'pkgs/lib/package.json': JSON.stringify({
      name: '@fixture/lib',
      exports: { '.': { '@systemfsoftware/source': './src/index.ts', default: './dist/index.js' } },
      imports: {
        '#nested': { node: { import: './src/nested.ts' } },
        '#nothing': null,
        '#fallbacks': ['./src/first.ts', './src/second.ts'],
      },
    }),
    'pkgs/lib/src/index.ts': 'export const lib = 1\n',
    'src/app.ts': "import { lib } from '@fixture/lib'\nexport const app = lib\n",
    'src/unrelated.schema.ts': 'export const unrelated = 1\n',
    'test/app.test.ts':
      "import { test } from 'vitest'\nimport { app } from '../src/app.js'\ntest('app', () => { app })\n",
  },
  links: { 'node_modules/@fixture/lib': 'pkgs/lib' },
  testFiles: ['test/app.test.ts'],
  changed: { 'src/unrelated.schema.ts': 'export const unrelated = 2\n' },
}

const SIBLING_LINK: FixtureSpec = {
  files: {
    ...vitestStubAt('app'),
    'app/src/app.ts': "import { sibling } from '@fixture/sibling'\nexport const app = sibling\n",
    'app/test/sibling.test.ts':
      "import { test } from 'vitest'\nimport { app } from '../src/app.js'\ntest('app', () => { app })\n",
    'sibling/package.json':
      '{"name":"@fixture/sibling","exports":{".":{"@systemfsoftware/source":"./src/index.ts","default":"./dist/index.js"}}}',
    'sibling/src/index.ts': "import { own } from 'sibling-only'\nexport const sibling = own\n",
    'sibling/node_modules/sibling-only/package.json': '{"name":"sibling-only","main":"index.js"}',
    'sibling/node_modules/sibling-only/index.js': 'export const own = 1\n',
  },
  links: { 'app/node_modules/@fixture/sibling': 'sibling' },
  testFiles: ['test/sibling.test.ts'],
}

const observeSibling = (
  root: string,
): Effect.Effect<ImportClosureAnalysis, PlatformError, ClosurePorts> =>
  Path.Path.pipe(
    Effect.flatMap((path) =>
      analyzeImportClosure({
        rootDir: path.join(root, 'app'),
        projectFiles: ['src/app.ts', 'test/sibling.test.ts'],
        testFiles: [path.join(root, 'app', 'test/sibling.test.ts')],
      })
    ),
  )

const EXTERNAL_GLOBAL_INPUT: FixtureSpec = {
  files: {
    'node_modules/@fixture/guard/package.json': '{"name":"@fixture/guard","type":"module"}',
    'node_modules/@fixture/guard/guard.mjs': "import '@fixture/absent'\nexport const guard = 1\n",
    'src/shared.ts': 'export const shared = 1\n',
    'src/unreached.ts': 'export const unreached = 0\n',
    'test/one.test.ts':
      "import { test } from 'vitest'\nimport { shared } from '../src/shared.js'\ntest('one', () => { shared })\n",
  },
  testFiles: ['test/one.test.ts'],
  globalInputs: ['node_modules/@fixture/guard/guard.mjs'],
  changed: { 'src/unreached.ts': 'export const unreached = 1\n' },
}

const INSTALLED_SETUP_CHANGE: FixtureSpec = {
  ...EXTERNAL_GLOBAL_INPUT,
  changed: { 'node_modules/@fixture/guard/guard.mjs': "import '@fixture/absent'\nexport const guard = 2\n" },
}

const REACHED_CHANGE_UNDER_EXTERNAL_GLOBAL_INPUT: FixtureSpec = {
  ...EXTERNAL_GLOBAL_INPUT,
  changed: { 'src/shared.ts': 'export const shared = 2\n' },
}

const LINKED_ACROSS_ROOTS: FixtureSpec = {
  files: {
    ...vitestStubAt('app'),
    'app/src/app.ts': "import { lib } from '@fixture/lib'\nexport const app = lib + 1\n",
    'app/src/unreached.ts': 'export const unreached = 0\n',
    'app/test/one.test.ts':
      "import { test } from 'vitest'\nimport { app } from '../src/app.js'\ntest('app', () => { app })\n",
    'app-lib/package.json':
      '{"name":"@fixture/lib","exports":{".":{"@systemfsoftware/source":"./src/index.ts","default":"./index.mjs"}}}',
    'app-lib/src/index.ts': 'export const lib = 1\n',
  },
  links: { 'app/node_modules/@fixture/lib': 'app-lib' },
  testFiles: ['app/test/one.test.ts'],
}

interface LinkedObservation {
  readonly before: ImportClosureAnalysis
  readonly afterLinked: ImportClosureAnalysis
  readonly afterUnreached: ImportClosureAnalysis
  readonly linkedIndex: string
}

const observeLinked = (
  root: string,
  spec: FixtureSpec,
): Effect.Effect<LinkedObservation, PlatformError, ClosurePorts> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const projectRoot = path.join(root, 'app')
    const projectFiles = Object.keys({ ...vitestStubAt('app'), ...spec.files })
      .filter((file) => file.startsWith('app/') && !file.startsWith('app/node_modules/'))
      .map((file) => path.join(root, file))
    const input = {
      rootDir: projectRoot,
      projectFiles,
      testFiles: spec.testFiles.map((file) => path.join(root, file)),
    }
    const before = yield* analyzeImportClosure(input)
    yield* fs.writeFileString(path.join(root, 'app-lib', 'src', 'index.ts'), 'export const lib = 2\n')
    const afterLinked = yield* analyzeImportClosure(input)
    yield* fs.writeFileString(path.join(root, 'app', 'src', 'unreached.ts'), 'export const unreached = 1\n')
    const afterUnreached = yield* analyzeImportClosure(input)
    return { before, afterLinked, afterUnreached, linkedIndex: path.join(root, 'app-lib', 'src', 'index.ts') }
  })

const MANIFEST = '{"name":"@fixture/app","version":"1.0.0","type":"module"}'

const manifestReadingSpecWith = (changedManifest: string): FixtureSpec => ({
  files: {
    'package.json': MANIFEST,
    'src/version.ts':
      "import manifest from '../package.json' with { type: 'json' }\nexport const version = manifest.version\n",
    'test/version.test.ts':
      "import { test } from 'vitest'\nimport { version } from '../src/version.js'\ntest('version', () => { version })\n",
  },
  testFiles: ['test/version.test.ts'],
  changed: { 'package.json': changedManifest },
})

const VERSION_BUMP = manifestReadingSpecWith('{"name":"@fixture/app","version":"1.0.1","type":"module"}')

const MANIFEST_FIELD_CHANGE = manifestReadingSpecWith('{"name":"@fixture/app","version":"1.0.0","type":"commonjs"}')

interface RowOutcome {
  readonly actual: S.Json
  readonly expected: S.Json
}

interface Row {
  readonly name: string
  readonly verify: () => Effect.Effect<RowOutcome, never, never>
}

const withFixture = <A>(
  spec: FixtureSpec,
  use: (root: string) => Effect.Effect<A, PlatformError, ClosurePorts>,
): Effect.Effect<A, never, never> =>
  Effect.gen(function*() {
    const root = yield* writeFixture(spec)
    return yield* use(root).pipe(Effect.ensuring(removeDirectory(root)))
  }).pipe(Effect.orDie, Effect.provide(nodePlatformLayer))

const observedRow = (
  name: string,
  spec: FixtureSpec,
  actualOf: (observation: Observation) => S.Json,
  expected: S.Json,
): Row => ({
  name,
  verify: () =>
    withFixture(spec, (root) =>
      Effect.map(
        observe(root, spec),
        (observation) => ({ actual: actualOf(observation), expected }),
      )),
})

const rows: readonly Row[] = [
  observedRow(
    'A change two imports deep moves the digest of the test file that reaches it',
    DEEP_CHAIN,
    (observation) => ({
      files: filesOf(observation.before, 'test/answer.test.ts'),
      open: openOf(observation.before, 'test/answer.test.ts'),
      digestMoved: digestMoved(observation, 'test/answer.test.ts'),
    }),
    { files: ['src/deep.ts', 'src/helper.ts', 'test/answer.test.ts'], open: false, digestMoved: true },
  ),
  observedRow(
    'A change to a file no closure reaches leaves the digest of a closed closure still',
    UNREACHED,
    (observation) => ({
      files: filesOf(observation.before, 'test/answer.test.ts'),
      open: openOf(observation.before, 'test/answer.test.ts'),
      digestMoved: digestMoved(observation, 'test/answer.test.ts'),
    }),
    { files: ['src/used.ts', 'test/answer.test.ts'], open: false, digestMoved: false },
  ),
  observedRow(
    'A cycle between two modules terminates with each member listed once',
    CYCLE,
    (observation) => ({
      files: filesOf(observation.before, 'test/cycle.test.ts'),
      open: openOf(observation.before, 'test/cycle.test.ts'),
    }),
    { files: ['src/a.ts', 'src/b.ts', 'test/cycle.test.ts'], open: false },
  ),
  observedRow(
    'A dynamic import of a computed specifier opens the closure',
    NON_LITERAL,
    (observation) => ({
      open: openOf(observation.before, 'test/dynamic.test.ts'),
      digestMoved: digestMoved(observation, 'test/dynamic.test.ts'),
    }),
    { open: true, digestMoved: true },
  ),
  observedRow(
    'A literal dynamic import, a require and a directory index are all followed',
    LITERALS,
    (observation) => ({
      files: filesOf(observation.before, 'test/literal.test.ts'),
      open: openOf(observation.before, 'test/literal.test.ts'),
    }),
    {
      files: ['src/folder/index.ts', 'src/lazy.ts', 'src/legacy.cjs', 'test/literal.test.ts'],
      open: false,
    },
  ),
  observedRow(
    'A vitest mock specifier reaches the mocked module',
    MOCKED,
    (observation) => ({
      files: filesOf(observation.before, 'test/mock.test.ts'),
      open: openOf(observation.before, 'test/mock.test.ts'),
    }),
    { files: ['src/clock.ts', 'test/mock.test.ts'], open: false },
  ),
  observedRow(
    'A runner-reported global input joins every closure and moves every digest',
    GLOBAL_INPUT,
    (observation) =>
      ['test/one.test.ts', 'test/two.test.ts'].map((testFile) => ({
        testFile,
        inClosure: filesOf(observation.before, testFile).includes('vitest.setup.ts'),
        open: openOf(observation.before, testFile),
        digestMoved: digestMoved(observation, testFile),
      })),
    [
      { testFile: 'test/one.test.ts', inClosure: true, open: false, digestMoved: true },
      { testFile: 'test/two.test.ts', inClosure: true, open: false, digestMoved: true },
    ],
  ),
  observedRow(
    'A dependency inside node_modules is external while a workspace link is followed',
    WORKSPACE_LINK,
    (observation) => {
      const files = filesOf(observation.before, 'test/link.test.ts')
      return {
        sourceConditionLink: files.includes('pkgs/lib/src/index.ts'),
        mainFieldLink: files.includes('pkgs/legacy/src/index.ts'),
        outsideNodeModules: files.every((file) => !file.startsWith('node_modules/')),
        open: openOf(observation.before, 'test/link.test.ts'),
      }
    },
    { sourceConditionLink: true, mainFieldLink: true, outsideNodeModules: true, open: false },
  ),
  observedRow(
    'A subpath import and node builtins close the closure, so an unrelated change leaves its digest still',
    SUBPATH_IMPORTS,
    (observation) => ({
      files: filesOf(observation.before, 'test/healthcheck.test.ts'),
      open: openOf(observation.before, 'test/healthcheck.test.ts'),
      digestMoved: digestMoved(observation, 'test/healthcheck.test.ts'),
    }),
    {
      files: ['src/loopback.ts', 'src/server/healthcheck.ts', 'test/healthcheck.test.ts'],
      open: false,
      digestMoved: false,
    },
  ),
  observedRow(
    'A subpath import the nearest package.json does not map keeps the closure open',
    UNMAPPED_SUBPATH_IMPORT,
    (observation) => ({ open: openOf(observation.before, 'test/missing.test.ts') }),
    { open: true },
  ),
  observedRow(
    'A subpath import mapped to a node builtin closes the closure',
    IMPORTED_BUILTIN,
    (observation) => ({
      files: filesOf(observation.before, 'test/server.test.ts'),
      open: openOf(observation.before, 'test/server.test.ts'),
      digestMoved: digestMoved(observation, 'test/server.test.ts'),
    }),
    { files: ['src/server.ts', 'test/server.test.ts'], open: false, digestMoved: false },
  ),
  observedRow(
    'A subpath import mapped to a workspace package follows that package into its sources',
    IMPORTED_WORKSPACE_PACKAGE,
    (observation) => ({
      files: filesOf(observation.before, 'test/app.test.ts'),
      open: openOf(observation.before, 'test/app.test.ts'),
      digestMoved: digestMoved(observation, 'test/app.test.ts'),
    }),
    {
      files: ['pkgs/lib/src/index.ts', 'pkgs/lib/src/util.ts', 'src/app.ts', 'test/app.test.ts'],
      open: false,
      digestMoved: false,
    },
  ),
  observedRow(
    'Imports entries the resolver cannot read leave the rest of that package.json in force',
    UNREADABLE_IMPORTS_ENTRIES,
    (observation) => ({
      files: filesOf(observation.before, 'test/app.test.ts'),
      open: openOf(observation.before, 'test/app.test.ts'),
      digestMoved: digestMoved(observation, 'test/app.test.ts'),
    }),
    {
      files: ['pkgs/lib/src/index.ts', 'src/app.ts', 'test/app.test.ts'],
      open: false,
      digestMoved: false,
    },
  ),
  {
    name: 'A linked package outside the project resolves its imports from its own node_modules',
    verify: () =>
      withFixture(SIBLING_LINK, (root) =>
        Effect.map(observeSibling(root), (analysis) => ({
          actual: {
            siblingListed: filesOf(analysis, 'test/sibling.test.ts').some((file) =>
              file.endsWith('sibling/src/index.ts')
            ),
            open: openOf(analysis, 'test/sibling.test.ts'),
          },
          expected: { siblingListed: true, open: false },
        }))),
  },
  observedRow(
    'A release that only bumps the package version leaves the digest of a closure reading the manifest still',
    VERSION_BUMP,
    (observation) => ({
      manifestInClosure: filesOf(observation.before, 'test/version.test.ts').includes('package.json'),
      digestMoved: digestMoved(observation, 'test/version.test.ts'),
    }),
    { manifestInClosure: true, digestMoved: false },
  ),
  observedRow(
    'Any other manifest change still moves the digest of a closure reading the manifest',
    MANIFEST_FIELD_CHANGE,
    (observation) => ({
      manifestInClosure: filesOf(observation.before, 'test/version.test.ts').includes('package.json'),
      digestMoved: digestMoved(observation, 'test/version.test.ts'),
    }),
    { manifestInClosure: true, digestMoved: true },
  ),
  observedRow(
    'A runner-reported global input installed in node_modules joins every closure as a hashed leaf',
    EXTERNAL_GLOBAL_INPUT,
    (observation) => ({
      files: filesOf(observation.before, 'test/one.test.ts'),
      open: openOf(observation.before, 'test/one.test.ts'),
      digestMoved: digestMoved(observation, 'test/one.test.ts'),
    }),
    {
      files: ['node_modules/@fixture/guard/guard.mjs', 'src/shared.ts', 'test/one.test.ts'],
      open: false,
      digestMoved: false,
    },
  ),
  observedRow(
    'A change to an installed setup file moves the digest of every closure it feeds',
    INSTALLED_SETUP_CHANGE,
    (observation) => ({
      open: openOf(observation.before, 'test/one.test.ts'),
      digestMoved: digestMoved(observation, 'test/one.test.ts'),
    }),
    { open: false, digestMoved: true },
  ),
  observedRow(
    'A change to a file the closure reaches still moves its digest under an installed setup file',
    REACHED_CHANGE_UNDER_EXTERNAL_GLOBAL_INPUT,
    (observation) => ({
      open: openOf(observation.before, 'test/one.test.ts'),
      digestMoved: digestMoved(observation, 'test/one.test.ts'),
    }),
    { open: false, digestMoved: true },
  ),
  {
    name: 'A workspace package linked outside the project root is followed through its real sources',
    verify: () =>
      withFixture(LINKED_ACROSS_ROOTS, (root) =>
        Effect.map(observeLinked(root, LINKED_ACROSS_ROOTS), (observation) => {
          const before = filesOf(observation.before, 'test/one.test.ts')
          const digestOfBefore = digestOf(observation.before, 'test/one.test.ts')
          return {
            actual: {
              projectFileInClosure: before.includes('src/app.ts'),
              linkedInClosure: before.includes(observation.linkedIndex),
              unreachedInClosure: before.includes('src/unreached.ts'),
              open: openOf(observation.before, 'test/one.test.ts'),
              linkedChangeMoved: digestOfBefore !== digestOf(observation.afterLinked, 'test/one.test.ts'),
              unreachedChangeMoved: digestOf(observation.afterLinked, 'test/one.test.ts') !==
                digestOf(observation.afterUnreached, 'test/one.test.ts'),
            },
            expected: {
              projectFileInClosure: true,
              linkedInClosure: true,
              unreachedInClosure: false,
              open: false,
              linkedChangeMoved: true,
              unreachedChangeMoved: false,
            },
          }
        })),
  },
  observedRow(
    'A computed dynamic import with no observed modules opens the closure',
    DYNAMIC_EVIDENCE,
    (observation) => ({ open: openOf(observation.before, 'test/plugin.test.ts') }),
    { open: true },
  ),
  {
    name: 'Observed modules from the dry run close the closure around the file they name',
    verify: () =>
      withFixture(WITH_EVIDENCE, (root) =>
        Effect.map(observeEvidence(root, WITH_EVIDENCE), (observation) => ({
          actual: {
            files: filesOf(observation.before, 'test/plugin.test.ts'),
            open: openOf(observation.before, 'test/plugin.test.ts'),
            observedChangeMoved: digestOf(observation.before, 'test/plugin.test.ts') !==
              digestOf(observation.afterObserved, 'test/plugin.test.ts'),
            unreachedChangeMoved: digestOf(observation.afterObserved, 'test/plugin.test.ts') !==
              digestOf(observation.afterUnreached, 'test/plugin.test.ts'),
          },
          expected: {
            files: ['src/plugin.ts', 'test/plugin.test.ts'],
            open: false,
            observedChangeMoved: true,
            unreachedChangeMoved: false,
          },
        }))),
  },
  observedRow(
    'An observed key that is not a file path keeps the closure open',
    WITH_DATA_EVIDENCE,
    (observation) => ({ open: openOf(observation.before, 'test/plugin.test.ts') }),
    { open: true },
  ),
  observedRow(
    'An observed key naming a file no longer on disk keeps the closure open',
    WITH_MISSING_EVIDENCE,
    (observation) => ({ open: openOf(observation.before, 'test/plugin.test.ts') }),
    { open: true },
  ),
]

describe('mapping a test file to the import closure it can reach', () => {
  it.each(rows)('$name', function*(row, { expect }) {
    const { actual, expected } = yield* row.verify()
    yield* expect(actual).toEqual(expected)
  })
})
