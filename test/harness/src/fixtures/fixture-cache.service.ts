import { Array, Boolean, Config, Context, Effect, FileSystem, Layer, Match, Option, Path, Schema } from 'effect'
import * as Digest from 'effect/crypto/Digest'
import * as SecureRandom from 'effect/crypto/SecureRandom'
import { ChildProcess, ChildProcessSpawner } from 'effect/process'
import type * as Scope from 'effect/Scope'
import * as Stream from 'effect/Stream'

import {
  committableLockOf,
  type FileBytes,
  type FixtureInput,
  fixtureKeyBytes,
  isSampleAppDirectory,
  missingFixtures as missingFixturesWorkflow,
  MissingFixturesCommand,
  parseFixtureManifest,
  parseWorkspaceCatalogs,
  pruneStaleEntries as pruneStaleEntriesWorkflow,
  PruneStaleEntriesCommand,
  resolvedManifestText,
  type WorkspaceCatalogs,
} from '@systemfsoftware/stryker-oracle'
import { coverageInstrumentationKey, instrumentProduct } from '@systemfsoftware/stryker-process-coverage'
import type { RunWorkspace } from '../harness/run-workspace.js'
import { cloneFixtureWorkspace } from '../harness/workspace-clone.js'
import { fixturesDirectory, harnessPackageDirectory, repositoryRoot } from '../harness/workspace-paths.js'
import type { BakeOutcome, FixtureKeys } from './fixture-cache.schema.js'
import { FixtureKeys as FixtureKeysSchema } from './fixture-cache.schema.js'
import {
  BuildArtifactsMissingFailure,
  CompositionMissingFailure,
  CoverageInstrumentationFailure,
  ExitFailure,
  FixtureMissingFailure,
  type HarnessError,
} from './harness-failure.schema.js'

export type BakePlatform =
  | ChildProcessSpawner.ChildProcessSpawner
  | Digest.Digest
  | SecureRandom.SecureRandom
  | FileSystem.FileSystem
  | Path.Path

type StagePlatform = ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem | Path.Path

interface BakedFixture {
  readonly fixtureId: string
  readonly key: string
}
interface CommandOutcome {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

interface TreeEntry {
  readonly relativePath: string
  readonly kind: 'file' | 'directory'
}

interface WorkspacePackageInfo {
  readonly name: string
  readonly dir: string
  readonly manifest: Record<string, unknown>
}

interface BakeEnvironment {
  readonly repoRoot: string
  readonly resourcesDir: string
  readonly bakedCacheRoot: string
  readonly compositionCacheRoot: string
}

const STEP_DEPLOY = 'compose the built stryker package with pnpm deploy'
const STEP_STORE = 'read the pnpm store path'
const STEP_INSTALL = 'install a fixture with npm ci'
const STEP_LOCK = 'regenerate fixture locks'
const COMPOSITION_READY_FILE = '.ready'

const TREE_CONCURRENCY = 16
const KEY_CONCURRENCY = 4
const STAGE_CONCURRENCY = 4
const STDERR_TAIL_CHARS = 4000

type Argv = readonly [string, ...Array<string>]

const LOCK_ONLY_INSTALL: Argv = ['npm', 'install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund']
const NPM_CI: Argv = ['npm', 'ci', '--no-audit', '--no-fund', '--loglevel=error']
const LOCKFILE_NAME = 'package-lock.json'
const JSON_INDENT = 2
const WORKSPACE_CATALOGS_FILE = 'pnpm-workspace.yaml'
const MANIFEST_FILE_NAME = 'package.json'
const STRYKER_PACKAGE_NAME = '@systemfsoftware/stryker-package'
const STRYKER_CLI_NAME = '@systemfsoftware/stryker-js'

const JsonText = Schema.fromJsonString(Schema.Json)

const jsonTextOf = (json: Schema.Json): string => `${JSON.stringify(json, null, JSON_INDENT)}\n`

const runCommand = (argv: Argv, cwd?: string) =>
  Effect.scoped(Effect.gen(function*() {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const [command, ...args] = argv
    const handle = yield* spawner.spawn(ChildProcess.make(command, args, cwd === undefined ? {} : { cwd }))
    const [stdout, stderr, exitCode] = yield* Effect.all(
      [
        Stream.runCollect(Stream.decodeText(handle.stdout)),
        Stream.runCollect(Stream.decodeText(handle.stderr)),
        handle.exitCode,
      ] as const,
      { concurrency: 'unbounded' },
    )
    return { exitCode, stdout: stdout.join(''), stderr: stderr.join('') }
  }))

const requireZeroExit = (step: string, outcome: CommandOutcome) =>
  Boolean.match(outcome.exitCode === 0, {
    onTrue: () => Effect.succeed(outcome),
    onFalse: () =>
      Effect.fail(
        new ExitFailure({
          step,
          exitCode: outcome.exitCode,
          stderrTail: outcome.stderr.slice(-STDERR_TAIL_CHARS),
        }),
      ),
  })

const runChecked = (step: string, argv: Argv, cwd?: string) =>
  Effect.flatMap(runCommand(argv, cwd), (outcome) => requireZeroExit(step, outcome))

const isManifestPath = (relativePath: string): boolean => relativePath.split('/').pop() === MANIFEST_FILE_NAME

const listTree = (root: string) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const relativePaths = yield* fs.readDirectory(root, { recursive: true })
    const entries = yield* Effect.forEach(
      Array.filter(relativePaths, (relativePath) => !relativePath.split('/').includes('node_modules')),
      (relativePath) =>
        Effect.map(fs.stat(path.join(root, relativePath)), (info) =>
          Match.value(info.type).pipe(
            Match.when('File', () => Option.some<TreeEntry>({ relativePath, kind: 'file' })),
            Match.when('Directory', () => Option.some<TreeEntry>({ relativePath, kind: 'directory' })),
            Match.orElse(() => Option.none<TreeEntry>()),
          )),
      { concurrency: TREE_CONCURRENCY },
    )
    return Array.getSomes(entries).sort((left, right) => left.relativePath.localeCompare(right.relativePath))
  })

const readTreeBytes = (root: string) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const entries = yield* listTree(root)
    return yield* Effect.forEach(
      Array.filter(entries, (entry) => entry.kind === 'file'),
      (entry) =>
        Effect.map(fs.readFile(path.join(root, entry.relativePath)), (bytes): FileBytes => ({
          relativePath: entry.relativePath,
          bytes,
        })),
      { concurrency: TREE_CONCURRENCY },
    )
  })

const loadWorkspaceCatalogs = (environment: BakeEnvironment) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const text = yield* fs.readFileString(path.join(environment.repoRoot, WORKSPACE_CATALOGS_FILE))
    return parseWorkspaceCatalogs(text)
  })

const resolveManifestBytes = (manifest: string, bytes: Uint8Array, catalogs: WorkspaceCatalogs) =>
  Effect.map(
    Effect.fromResult(resolvedManifestText(manifest, bytes, catalogs)),
    (text) => new TextEncoder().encode(text),
  )

const resolveTreeManifests = (label: string, files: ReadonlyArray<FileBytes>, catalogs: WorkspaceCatalogs) =>
  Effect.forEach(
    files,
    (file) =>
      Boolean.match(isManifestPath(file.relativePath), {
        onTrue: () =>
          Effect.map(
            resolveManifestBytes(`${label}/${file.relativePath}`, file.bytes, catalogs),
            (bytes): FileBytes => ({
              relativePath: file.relativePath,
              bytes,
            }),
          ),
        onFalse: () => Effect.succeed(file),
      }),
    { concurrency: 1 },
  )

const rewriteStagedManifests = (label: string, fixtureDir: string, catalogs: WorkspaceCatalogs) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const entries = yield* listTree(fixtureDir)
    yield* Effect.forEach(
      Array.filter(entries, (entry) => entry.kind === 'file' && isManifestPath(entry.relativePath)),
      (entry) =>
        Effect.gen(function*() {
          const manifestPath = path.join(fixtureDir, entry.relativePath)
          const bytes = yield* fs.readFile(manifestPath)
          const resolved = yield* resolveManifestBytes(`${label}/${entry.relativePath}`, bytes, catalogs)
          yield* fs.writeFile(manifestPath, resolved)
        }),
      { discard: true, concurrency: 1 },
    )
  })

const listFixtureIds = (environment: BakeEnvironment) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const entries = yield* fs.readDirectory(environment.resourcesDir)
    const kept = yield* Effect.forEach(
      entries,
      (entry) =>
        Effect.map(isSampleAppDirectory(path.join(environment.resourcesDir, entry)), (isFixture) =>
          Boolean.match(isFixture, {
            onTrue: () => [entry],
            onFalse: () => [],
          })),
      { concurrency: 1 },
    )
    return kept.flat().sort()
  })

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const dependencyNamesOf = (manifest: Record<string, unknown>): ReadonlyArray<string> =>
  Option.match(Option.fromNullishOr(manifest['dependencies']), {
    onNone: () => [],
    onSome: (dependencies) => (isRecord(dependencies) ? Object.keys(dependencies) : []),
  })

const discoverWorkspacePackages = (
  environment: BakeEnvironment,
): Effect.Effect<ReadonlyArray<WorkspacePackageInfo>, HarnessError, StagePlatform> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const packagesRoot = path.join(environment.repoRoot, 'packages')
    const parentRoots = [
      packagesRoot,
      path.join(packagesRoot, 'frameworks'),
      path.join(packagesRoot, 'ignorers'),
      path.join(packagesRoot, 'toolchain'),
    ]
    const candidateDirs = yield* Effect.forEach(
      parentRoots,
      (root) =>
        Effect.map(Effect.option(fs.readDirectory(root)), (entries) =>
          Option.match(entries, {
            onNone: () => [],
            onSome: (names) => names.map((name) => path.join(root, name)),
          })),
      { concurrency: 1 },
    )
    const allCandidates = candidateDirs.flat()
    const manifestCandidates = yield* Effect.forEach(
      allCandidates,
      (dir) =>
        Effect.gen(function*() {
          const info = yield* Effect.option(fs.stat(dir))
          if (!Option.exists(info, (entry) => entry.type === 'Directory')) {
            return []
          }
          const exists = yield* fs.exists(path.join(dir, MANIFEST_FILE_NAME))
          return Boolean.match(exists, {
            onTrue: () => [dir],
            onFalse: () => [],
          })
        }),
      { concurrency: TREE_CONCURRENCY },
    )
    const packages = yield* Effect.forEach(
      manifestCandidates.flat(),
      (dir) =>
        Effect.gen(function*() {
          const manifestPath = path.join(dir, MANIFEST_FILE_NAME)
          const bytes = yield* fs.readFile(manifestPath)
          const manifest = yield* Effect.fromResult(
            parseFixtureManifest(path.relative(environment.repoRoot, manifestPath), bytes),
          )
          const name = manifest['name']
          return typeof name === 'string' ? [{ name, dir, manifest }] : []
        }),
      { concurrency: 1 },
    )
    return packages.flat().sort((left, right) => left.name.localeCompare(right.name))
  })

const composeClosureOf = (
  packages: ReadonlyArray<WorkspacePackageInfo>,
  rootName: string,
): ReadonlyArray<WorkspacePackageInfo> => {
  const byName = new Map(packages.map((pkg) => [pkg.name, pkg]))
  const root = byName.get(rootName)
  if (root === undefined) {
    return []
  }
  const visited = new Map<string, WorkspacePackageInfo>()
  const pending: Array<WorkspacePackageInfo> = [root]
  while (pending.length > 0) {
    const next = pending.pop()
    if (next === undefined || visited.has(next.name)) {
      continue
    }
    visited.set(next.name, next)
    for (const dependency of dependencyNamesOf(next.manifest)) {
      const pkg = byName.get(dependency)
      if (pkg !== undefined && !visited.has(pkg.name)) {
        pending.push(pkg)
      }
    }
  }
  return [...visited.values()].sort((left, right) => left.name.localeCompare(right.name))
}

const encodeChunk = (text: string): Uint8Array => new TextEncoder().encode(text)

const joinChunks = (chunks: ReadonlyArray<Uint8Array>): Uint8Array => {
  const bytes = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0))
  chunks.reduce<number>((offset, chunk) => {
    bytes.set(chunk, offset)
    return offset + chunk.length
  }, 0)
  return bytes
}

const buildFilesOf = (pkg: WorkspacePackageInfo) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const manifest = yield* fs.readFile(path.join(pkg.dir, MANIFEST_FILE_NAME))
    const distDir = path.join(pkg.dir, 'dist')
    const distExists = yield* fs.exists(distDir)
    const distEntries = distExists
      ? yield* Effect.option(fs.readDirectory(distDir, { recursive: true }))
      : Option.none()
    const distFiles = yield* Effect.forEach(
      Option.getOrElse(distEntries, () => []),
      (relativePath) =>
        Effect.gen(function*() {
          const fullPath = path.join(distDir, relativePath)
          const info = yield* fs.stat(fullPath)
          if (info.type !== 'File') {
            return []
          }
          return [{ relativePath: `dist/${relativePath}`, bytes: yield* fs.readFile(fullPath) }]
        }),
      { concurrency: TREE_CONCURRENCY },
    )
    const files: Array<FileBytes> = [
      { relativePath: MANIFEST_FILE_NAME, bytes: manifest },
      ...distFiles.flat(),
    ]
    return files.sort((left, right) => left.relativePath.localeCompare(right.relativePath))
  })

const compositionKeyOf = (
  environment: BakeEnvironment,
  closure: ReadonlyArray<WorkspacePackageInfo>,
): Effect.Effect<string, HarnessError, StagePlatform | Digest.Digest> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const digest = yield* Digest.Digest
    const lockPath = path.join(environment.repoRoot, 'pnpm-lock.yaml')
    const lock = yield* Effect.option(fs.readFile(lockPath))
    const workspaceYaml = yield* fs.readFile(path.join(environment.repoRoot, WORKSPACE_CATALOGS_FILE))
    const chunks: Array<Uint8Array> = [
      encodeChunk('lockfile\0'),
      Option.getOrElse(lock, () => new Uint8Array()),
      encodeChunk('\0workspace\0'),
      workspaceYaml,
      encodeChunk('\0coverage-instrumentation\0'),
      encodeChunk(coverageInstrumentationKey),
      encodeChunk('\0'),
    ]
    for (const pkg of closure) {
      chunks.push(encodeChunk(`package\0${pkg.name}\0`))
      const files = yield* buildFilesOf(pkg)
      for (const file of files) {
        chunks.push(encodeChunk(`file\0${file.relativePath}\0`), file.bytes, encodeChunk('\0'))
      }
    }
    return yield* digest.digestHex(Digest.sha256, joinChunks(chunks))
  })

const assertBuiltArtifacts = (closure: ReadonlyArray<WorkspacePackageInfo>) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const missing = yield* Effect.forEach(
      closure,
      (pkg) =>
        Effect.gen(function*() {
          if (pkg.name === STRYKER_PACKAGE_NAME) {
            return []
          }
          const distExists = yield* fs.exists(path.join(pkg.dir, 'dist'))
          if (!distExists) {
            return [pkg.name]
          }
          if (pkg.name === STRYKER_CLI_NAME) {
            const entryExists = yield* fs.exists(path.join(pkg.dir, 'dist', 'main.mjs'))
            if (!entryExists) {
              return [pkg.name]
            }
          }
          return []
        }),
      { concurrency: 1 },
    )
    const missingPackages = missing.flat()
    if (missingPackages.length > 0) {
      return yield* Effect.fail(new BuildArtifactsMissingFailure({ packages: missingPackages }))
    }
    return yield* Effect.void
  })

const ensureComposition = (
  environment: BakeEnvironment,
  compositionKey: string,
  closure: ReadonlyArray<WorkspacePackageInfo>,
): Effect.Effect<string, HarnessError, StagePlatform> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const compositionDir = path.join(environment.compositionCacheRoot, compositionKey)
    const cliEntry = path.join(compositionDir, 'node_modules', STRYKER_CLI_NAME, 'dist', 'main.mjs')
    const readyMarker = path.join(compositionDir, COMPOSITION_READY_FILE)
    const ready = yield* Effect.option(fs.readFileString(readyMarker))
    const readyMatches = Option.exists(ready, (text) => text === coverageInstrumentationKey)
    if (readyMatches && (yield* fs.exists(cliEntry))) {
      return compositionDir
    }
    yield* fs.remove(compositionDir, { recursive: true, force: true })
    yield* fs.makeDirectory(path.dirname(compositionDir), { recursive: true })
    const storeOutcome = yield* runChecked(STEP_STORE, ['pnpm', 'store', 'path'], environment.repoRoot)
    const storeLines = storeOutcome.stdout.trim().split('\n')
    const storeDir = storeLines.at(-1) ?? ''
    const deployArgv = (offline: boolean): Argv => [
      'pnpm',
      '--filter',
      STRYKER_PACKAGE_NAME,
      'deploy',
      '--prod',
      ...(offline ? ['--offline'] : []),
      '--store-dir',
      storeDir,
      '--config.node-linker=hoisted',
      compositionDir,
    ]
    const offlineOutcome = yield* runCommand(deployArgv(true), environment.repoRoot)
    let outcome = offlineOutcome
    if (offlineOutcome.exitCode !== 0) {
      yield* fs.remove(compositionDir, { recursive: true, force: true })
      yield* fs.makeDirectory(path.dirname(compositionDir), { recursive: true })
      outcome = yield* runCommand(deployArgv(false), environment.repoRoot)
    }
    yield* requireZeroExit(STEP_DEPLOY, outcome)
    if (!(yield* fs.exists(cliEntry))) {
      return yield* Effect.fail(new CompositionMissingFailure({ path: cliEntry }))
    }
    const productPackages = closure
      .filter((pkg) => pkg.name !== STRYKER_PACKAGE_NAME)
      .map((pkg) => ({
        bundleDirectory: path.join(compositionDir, 'node_modules', ...pkg.name.split('/')),
        workspaceDirectory: pkg.dir,
      }))
    yield* Effect.tryPromise({
      try: () => instrumentProduct({ packages: productPackages }),
      catch: (cause) =>
        new CoverageInstrumentationFailure({
          detail: cause instanceof Error ? cause.message : String(cause),
        }),
    })
    yield* fs.writeFileString(readyMarker, coverageInstrumentationKey)
    return compositionDir
  })

const publishFixture = (stagingDir: string, fixture: BakedFixture, entryDir: string) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const stale = yield* fs.exists(entryDir)
    yield* Boolean.match(stale, {
      onTrue: () => Effect.asVoid(fs.remove(entryDir, { recursive: true, force: true })),
      onFalse: () => Effect.void,
    })
    yield* fs.rename(path.join(stagingDir, fixture.fixtureId), entryDir)
  })

const linkComposition = (fixtureDir: string, compositionDir: string) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const nodeModules = path.join(fixtureDir, 'node_modules')
    const strykerDir = path.join(nodeModules, '.stryker')
    const strykerNodeModules = path.join(strykerDir, 'node_modules')
    yield* fs.remove(strykerDir, { recursive: true, force: true })
    yield* fs.makeDirectory(strykerNodeModules, { recursive: true })
    const compositionNodeModules = path.join(compositionDir, 'node_modules')
    const compositionEntries = yield* fs.readDirectory(compositionNodeModules)
    yield* Effect.forEach(
      compositionEntries,
      (entry) => {
        if (entry === '@systemfsoftware') {
          return fs.copy(
            path.join(compositionNodeModules, entry),
            path.join(strykerNodeModules, entry),
          )
        }
        if (entry.startsWith('.')) {
          return Effect.void
        }
        return fs.symlink(
          path.join(compositionNodeModules, entry),
          path.join(strykerNodeModules, entry),
        )
      },
      { concurrency: 'unbounded', discard: true },
    )
    const scopeDir = path.join(nodeModules, '@systemfsoftware')
    yield* fs.makeDirectory(scopeDir, { recursive: true })
    const cliLink = path.join(scopeDir, 'stryker-js')
    yield* fs.remove(cliLink, { recursive: true, force: true })
    yield* fs.symlink('../.stryker/node_modules/@systemfsoftware/stryker-js', cliLink)
    const binDir = path.join(nodeModules, '.bin')
    yield* fs.makeDirectory(binDir, { recursive: true })
    const binLink = path.join(binDir, 'stryker')
    yield* fs.remove(binLink, { recursive: true, force: true })
    yield* fs.symlink('../.stryker/node_modules/@systemfsoftware/stryker-js/dist/main.mjs', binLink)
  })

const provisionFixture = (
  environment: BakeEnvironment,
  compositionDir: string,
  root: string,
  fixture: BakedFixture,
  catalogs: WorkspaceCatalogs,
) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const secureRandom = yield* SecureRandom.SecureRandom
    const stagingDir = `${root}.staging-${yield* secureRandom.uuidV4()}`
    const stagedFixture = path.join(stagingDir, fixture.fixtureId)
    const entryDir = path.join(root, entryNameOf(fixture))
    yield* Effect.gen(function*() {
      yield* fs.makeDirectory(stagingDir, { recursive: true })
      yield* fs.copy(path.join(environment.resourcesDir, fixture.fixtureId), stagedFixture)
      yield* fs.remove(path.join(stagedFixture, 'node_modules'), { recursive: true, force: true })
      yield* rewriteStagedManifests(fixture.fixtureId, stagedFixture, catalogs)
      yield* runChecked(STEP_INSTALL, NPM_CI, stagedFixture)
      yield* linkComposition(stagedFixture, compositionDir)
      yield* publishFixture(stagingDir, fixture, entryDir)
    }).pipe(Effect.ensuring(fs.remove(stagingDir, { recursive: true, force: true }).pipe(Effect.orDie)))
    return fixture
  })

const LEASE_PREFIX = '.lease-'
const LEASE_PENDING_PREFIX = '.lease-write-'
const LEASE_TTL_MS = 6 * 60 * 60 * 1000

const leaseEntry = (directory: string) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const secureRandom = yield* SecureRandom.SecureRandom
    const id = yield* secureRandom.uuidV4()
    const file = path.join(directory, `${LEASE_PREFIX}${id}`)
    const pending = path.join(directory, `${LEASE_PENDING_PREFIX}${id}`)
    yield* fs.writeFileString(pending, String(Date.now()))
    yield* fs.rename(pending, file)
    return file
  })

const releaseLease = (file: string) =>
  Effect.flatMap(FileSystem.FileSystem, (fs) => fs.remove(file, { force: true }).pipe(Effect.orDie))

const leaseFresh = (contents: string, now: number): boolean => {
  const writtenAt = Number.parseInt(contents.trim(), 10)
  return Number.isFinite(writtenAt) && now - writtenAt < LEASE_TTL_MS
}

const isHeld = (directory: string) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const names = yield* fs.readDirectory(directory)
    const now = Date.now()
    const held = yield* Effect.forEach(
      Array.filter(names, (name) => name.startsWith(LEASE_PREFIX)),
      (name) =>
        Effect.map(
          Effect.option(fs.readFileString(path.join(directory, name))),
          (contents) => Option.exists(contents, (text) => leaseFresh(text, now)),
        ),
      { concurrency: 'unbounded' },
    )
    return held.includes(true)
  })

const pruneStaleEntries = (environment: BakeEnvironment, keep: string) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const entries = yield* fs.readDirectory(environment.bakedCacheRoot)
    const leased = yield* Effect.forEach(
      Array.filter(entries, (name) => name !== keep),
      (name) =>
        Effect.map(isHeld(path.join(environment.bakedCacheRoot, name)), (held) =>
          Boolean.match(held, {
            onTrue: (): ReadonlyArray<string> => [name],
            onFalse: (): ReadonlyArray<string> => [],
          })),
      { concurrency: 'unbounded' },
    )
    const plan = yield* Effect.fromResult(
      pruneStaleEntriesWorkflow(PruneStaleEntriesCommand.make({ entries, keep, leased: leased.flat() })),
    )
    yield* Effect.forEach(
      plan,
      (entry) => fs.remove(path.join(environment.bakedCacheRoot, entry.name), { recursive: true, force: true }),
      { discard: true, concurrency: 'unbounded' },
    )
  })

const isJsonObject = (value: unknown): value is Record<string, unknown> => isRecord(value)

const isJsonArray = (value: unknown): value is ReadonlyArray<unknown> => Array.isArray(value)

const canonicalJson = (value: unknown): unknown =>
  Match.value(value).pipe(
    Match.when(isJsonArray, (items) => items.map(canonicalJson)),
    Match.when(isJsonObject, (record) =>
      Object.fromEntries(
        Object.entries(record)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, entry]) => [key, canonicalJson(entry)]),
      )),
    Match.orElse((value) => value),
  )

const canonicalBytes = (relativePath: string, bytes: Uint8Array): Uint8Array =>
  Boolean.match(isManifestPath(relativePath), {
    onTrue: () => new TextEncoder().encode(JSON.stringify(canonicalJson(JSON.parse(new TextDecoder().decode(bytes))))),
    onFalse: () => bytes,
  })

const canonicalFile = (file: FileBytes): FileBytes => ({
  relativePath: file.relativePath,
  bytes: canonicalBytes(file.relativePath, file.bytes),
})

const fixtureInputsOf = (
  environment: BakeEnvironment,
  fixtureIds: ReadonlyArray<string>,
  catalogs: WorkspaceCatalogs,
): Effect.Effect<ReadonlyArray<FixtureInput>, HarnessError, StagePlatform> =>
  Effect.forEach(
    fixtureIds,
    (fixtureId) =>
      Effect.gen(function*() {
        const path = yield* Path.Path
        const files = yield* readTreeBytes(path.join(environment.resourcesDir, fixtureId))
        const resolved = yield* resolveTreeManifests(fixtureId, files, catalogs)
        return { fixtureId, files: resolved.map(canonicalFile) }
      }),
    { concurrency: KEY_CONCURRENCY },
  )

const fixtureKeyOf = (
  input: FixtureInput,
  nodeMajor: string,
  compositionKey: string,
): Effect.Effect<string, never, Digest.Digest> =>
  Effect.gen(function*() {
    const digest = yield* Digest.Digest
    const material = joinChunks([
      fixtureKeyBytes(input),
      encodeChunk(`\0node-major\0${nodeMajor}\0composition\0${compositionKey}`),
    ])
    return yield* digest.digestHex(Digest.sha256, material)
  })

const entryNameOf = (fixture: BakedFixture): string => `${fixture.fixtureId}.${fixture.key}`

const missingFixtures = (root: string, fixtures: ReadonlyArray<BakedFixture>) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const present = yield* fs.readDirectory(root)
    const missing = yield* Effect.fromResult(
      missingFixturesWorkflow(MissingFixturesCommand.make({ fixtures, present })),
    )
    return missing.map((fixture): BakedFixture => ({ fixtureId: fixture.fixtureId, key: fixture.key }))
  })

const provisionMissing = (
  environment: BakeEnvironment,
  compositionDir: string,
  root: string,
  missing: ReadonlyArray<BakedFixture>,
  catalogs: WorkspaceCatalogs,
) =>
  Effect.forEach(
    missing,
    (fixture) => provisionFixture(environment, compositionDir, root, fixture, catalogs),
    { concurrency: STAGE_CONCURRENCY, discard: true },
  )

const lockFixtures = (environment: BakeEnvironment) =>
  Effect.scoped(Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const secureRandom = yield* SecureRandom.SecureRandom
    const scratch = path.join(environment.bakedCacheRoot, '.locks', yield* secureRandom.uuidV4())
    yield* fs.makeDirectory(scratch, { recursive: true })
    yield* Effect.gen(function*() {
      const fixtureIds = yield* listFixtureIds(environment)
      const catalogs = yield* loadWorkspaceCatalogs(environment)
      yield* Effect.forEach(
        fixtureIds,
        (fixtureId) =>
          Effect.gen(function*() {
            const destination = path.join(scratch, fixtureId)
            yield* fs.copy(path.join(environment.resourcesDir, fixtureId), destination)
            yield* fs.remove(path.join(destination, 'node_modules'), { recursive: true, force: true })
            yield* rewriteStagedManifests(fixtureId, destination, catalogs)
            yield* runChecked(STEP_LOCK, LOCK_ONLY_INSTALL, destination)
            const lock = yield* fs.readFileString(path.join(destination, LOCKFILE_NAME))
            const committable = committableLockOf(yield* Effect.orDie(Schema.decodeEffect(JsonText)(lock)))
            yield* fs.writeFileString(
              path.join(environment.resourcesDir, fixtureId, LOCKFILE_NAME),
              jsonTextOf(committable),
            )
            yield* Effect.log(`locked ${fixtureId}`)
          }),
        { discard: true, concurrency: STAGE_CONCURRENCY },
      )
    }).pipe(Effect.ensuring(fs.remove(scratch, { recursive: true, force: true }).pipe(Effect.orDie)))
  }))

const bake = (environment: BakeEnvironment): Effect.Effect<BakeOutcome, HarnessError, BakePlatform> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const packages = yield* discoverWorkspacePackages(environment)
    const closure = composeClosureOf(packages, STRYKER_PACKAGE_NAME)
    if (closure.length === 0) {
      return yield* Effect.fail(
        new CompositionMissingFailure({
          path: path.join(environment.repoRoot, 'packages', 'stryker-package', 'package.json'),
        }),
      )
    }
    yield* assertBuiltArtifacts(closure)
    const compositionKey = yield* compositionKeyOf(environment, closure)
    const compositionDir = yield* ensureComposition(environment, compositionKey, closure)
    const fixtureIds = yield* listFixtureIds(environment)
    const catalogs = yield* loadWorkspaceCatalogs(environment)
    const fixtureInputs = yield* fixtureInputsOf(environment, fixtureIds, catalogs)
    const nodeMajor = process.versions.node.split('.')[0] ?? process.versions.node
    const fixtures = yield* Effect.forEach(
      fixtureInputs,
      (input) =>
        Effect.map(fixtureKeyOf(input, nodeMajor, compositionKey), (key): BakedFixture => ({
          fixtureId: input.fixtureId,
          key,
        })),
      { concurrency: KEY_CONCURRENCY },
    )
    const root = path.join(environment.bakedCacheRoot, compositionKey)
    yield* fs.makeDirectory(root, { recursive: true })
    const lease = yield* leaseEntry(root)
    const missing = yield* missingFixtures(root, fixtures)
    if (missing.length > 0) {
      yield* provisionMissing(environment, compositionDir, root, missing, catalogs)
    }
    const keys: FixtureKeys = Object.fromEntries(fixtures.map((fixture) => [fixture.fixtureId, fixture.key]))
    return {
      root,
      keys,
      lease,
      compositionDir,
    }
  })

const bakeEnvironment = Effect.gen(function*() {
  const path = yield* Path.Path
  const cacheRoot = path.join(harnessPackageDirectory, 'node_modules', '.cache', 'stryker-integration')
  const environment: BakeEnvironment = {
    repoRoot: repositoryRoot,
    resourcesDir: fixturesDirectory,
    bakedCacheRoot: path.join(cacheRoot, 'baked'),
    compositionCacheRoot: path.join(cacheRoot, 'composition'),
  }
  return environment
})

const entryOf = (fixtureUrl: URL) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const hostFixtureDir = yield* path.fromFileUrl(fixtureUrl).pipe(Effect.orDie)
    const fixtureId = path.basename(hostFixtureDir)
    const stat = yield* Effect.option(fs.stat(hostFixtureDir))
    yield* Boolean.match(Option.exists(stat, (info) => info.type === 'Directory'), {
      onTrue: () => Effect.void,
      onFalse: () => Effect.fail(new FixtureMissingFailure({ directory: hostFixtureDir })),
    })
    const bakedRoot = yield* resolveBakedRoot
    const keys = yield* resolveFixtureKeys
    const key = yield* Option.match(Option.fromNullishOr(keys[fixtureId]), {
      onNone: () => Effect.fail(new FixtureMissingFailure({ directory: `${bakedRoot}/${fixtureId}` })),
      onSome: (present) => Effect.succeed(present),
    })
    const directory = path.join(bakedRoot, entryNameOf({ fixtureId, key }))
    if (!(yield* fs.exists(directory))) {
      return yield* Effect.fail(new FixtureMissingFailure({ directory }))
    }
    return directory
  })

export interface BakedFixtureCacheShape {
  readonly root: Effect.Effect<string, Config.ConfigError>
  readonly compositionDir: Effect.Effect<string, Config.ConfigError>
  readonly entryOf: (
    fixtureUrl: URL,
  ) => Effect.Effect<string, HarnessError, FileSystem.FileSystem | Path.Path>
  readonly warm: (
    fixtureUrl: URL,
  ) => Effect.Effect<
    RunWorkspace,
    HarnessError,
    FileSystem.FileSystem | Path.Path | SecureRandom.SecureRandom | Scope.Scope
  >
}

export class BakedFixtureCache extends Context.Service<BakedFixtureCache, BakedFixtureCacheShape>()(
  '@systemfsoftware/stryker-integration/Fixtures/BakedFixtureCache',
) {
  static readonly BAKED_ROOT_ENV = 'STRYKER_INTEGRATION_BAKED_ROOT'
  static readonly BAKED_KEYS_ENV = 'STRYKER_INTEGRATION_BAKED_KEYS'
  static readonly COMPOSITION_DIR_ENV = 'STRYKER_INTEGRATION_COMPOSITION_DIR'

  static readonly bakeProgram: Effect.Effect<BakeOutcome, HarnessError, BakePlatform> = Effect.flatMap(
    bakeEnvironment,
    bake,
  )

  static readonly lockProgram = Effect.flatMap(bakeEnvironment, lockFixtures)

  static readonly teardownProgram = (outcome: BakeOutcome): Effect.Effect<void, HarnessError, BakePlatform> =>
    Effect.flatMap(bakeEnvironment, (environment) =>
      Effect.gen(function*() {
        const path = yield* Path.Path
        const fs = yield* FileSystem.FileSystem
        yield* releaseLease(outcome.lease)
        yield* fs.makeDirectory(environment.bakedCacheRoot, { recursive: true })
        yield* pruneStaleEntries(environment, path.basename(outcome.root))
      }))

  static readonly layer = Layer.effect(
    BakedFixtureCache,
    Effect.gen(function*() {
      const root = yield* Effect.cached(resolveBakedRoot)
      const compositionDir = yield* Effect.cached(resolveCompositionDir)
      return {
        root,
        compositionDir,
        entryOf,
        warm: (fixtureUrl: URL) =>
          Effect.gen(function*() {
            const path = yield* Path.Path
            const hostFixtureDir = yield* path.fromFileUrl(fixtureUrl).pipe(Effect.orDie)
            const entryDir = yield* entryOf(fixtureUrl)
            return yield* cloneFixtureWorkspace(entryDir, path.basename(hostFixtureDir))
          }),
      }
    }),
  )
}

const resolveBakedRoot = Config.String(BakedFixtureCache.BAKED_ROOT_ENV)

const resolveCompositionDir = Config.String(BakedFixtureCache.COMPOSITION_DIR_ENV)

const resolveFixtureKeys = Config.schema(
  Schema.fromJsonString(FixtureKeysSchema),
  BakedFixtureCache.BAKED_KEYS_ENV,
)
