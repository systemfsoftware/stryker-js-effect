import { Engine } from '@systemfsoftware/stryker-js'
import { RunEvent } from '@systemfsoftware/stryker-js-cli-contract'
import { type Options } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Arr from 'effect/Array'
import * as Cause from 'effect/Cause'
import * as Effect from 'effect/Effect'
import * as Exit from 'effect/Exit'
import * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Logger from 'effect/Logger'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import type { PlatformError } from 'effect/PlatformError'
import * as Queue from 'effect/Queue'
import * as S from 'effect/Schema'
import { parseDocument, stringify } from 'yaml'

import { childFailureDetailOf, runBuiltCli, withTemporaryConfig } from './child-cli.js'
import {
  firstRunMetaPath,
  firstRunProjectPath,
  PreparedRunError,
  type PreparedRunKey,
  preparedRunKeyOf,
  restoreFirstRunProject,
  saveFirstRunProject,
} from './fixture-store.js'

export const FROZEN_LOCKFILE_PROJECTS = [
  'packages/stryker-js',
  'packages/stryker-js-typescript-checker',
  'packages/stryker-js-vitest-runner',
  'packages/stryker-js-instrumenter',
  'packages/stryker-js-html-reporter',
] as const

export const ORACLE_PROJECTS = ['a', 'b'] as const

const ORACLE_TEMPLATE_FILES = [
  'package.json',
  'pnpm-workspace.yaml',
  'a/package.json',
  'b/package.json',
  'c/package.json',
]

export const SOURCE = 'export const add = (left: number, right: number): number => left + right\n'

const ROOT_MANIFEST = '{ "name": "lockfile-closure-root", "private": true, "packageManager": "pnpm@11.27.0" }\n'

const FALLBACK_LINE = /Run-inputs digest fell back to the whole lockfile .*: (\w+) \(/

type Json = S.Json

export type Workspace = Readonly<Record<string, string>>

export type SecondRun = 'keptVerdicts' | 'refusedForRunInputs' | 'other'

export interface RunOutcome {
  readonly completed: boolean
  readonly reuse: RunEvent.ReuseReported | undefined
  readonly fallbacks: ReadonlyArray<string>
  readonly failure: string
}

export interface FirstRun {
  readonly completed: boolean
  readonly fallbacks: ReadonlyArray<string>
}

export interface ProjectOutcome {
  readonly completed: boolean
  readonly second: SecondRun
  readonly fallbacks: ReadonlyArray<string>
}

export const secondRunOf = (reuse: RunEvent.ReuseReported | undefined): SecondRun =>
  reuse !== undefined && reuse.reused > 0 && reuse.ran === 0
    ? 'keptVerdicts'
    : reuse !== undefined && reuse.reused === 0 && reuse.refused.runInputsChanged === reuse.ran && reuse.ran > 0
    ? 'refusedForRunInputs'
    : 'other'

const fallbackReasonsOf = (logs: ReadonlyArray<string>): ReadonlyArray<string> =>
  logs.flatMap((text) => Option.toArray(Option.fromNullishOr(FALLBACK_LINE.exec(text)?.[1])))

const capturingLogger = (logs: Array<string>): Layer.Layer<never> =>
  Logger.layer([
    Logger.make((entry) => {
      logs.push([entry.message].flat().map(String).join(' '))
    }),
  ])

const FIXTURES = new URL('./lockfile-closure/', import.meta.url)
const LIVE_LOCKFILE = new URL('../../../../pnpm-lock.yaml', import.meta.url)
const MUTATION_WORKFLOW = new URL('../../../../.github/workflows/mutation.yml', import.meta.url)

export const fixtureTextOf = (relative: string): Effect.Effect<string, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const pathService = yield* Path.Path
    return yield* fs.readFileString(yield* pathService.fromFileUrl(new URL(relative, FIXTURES)))
  }).pipe(Effect.orDie)

export const liveLockfileText: Effect.Effect<string, never, FileSystem.FileSystem | Path.Path> = Effect.gen(
  function*() {
    const fs = yield* FileSystem.FileSystem
    const pathService = yield* Path.Path
    return yield* fs.readFileString(yield* pathService.fromFileUrl(LIVE_LOCKFILE))
  },
).pipe(Effect.orDie)

export const mutatedProjects: Effect.Effect<
  ReadonlyArray<string>,
  never,
  FileSystem.FileSystem | Path.Path
> = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const pathService = yield* Path.Path
  const workflow = parseDocument(yield* fs.readFileString(yield* pathService.fromFileUrl(MUTATION_WORKFLOW)))
  const projects = workflow.getIn(['env', 'PROJECTS'])
  return typeof projects === 'string'
    ? projects.split(',')
    : yield* Effect.die(new Error(`${MUTATION_WORKFLOW.pathname} declares no env.PROJECTS string`))
}).pipe(Effect.orDie)

export const projectManifestOf = (project: string): string =>
  `{ "name": "${project.replaceAll('/', '-')}", "private": true }\n`

const repositoryWorkspaceOf = (lockfile: string, projects: ReadonlyArray<string>): Workspace =>
  Object.fromEntries<string>([
    ['pnpm-lock.yaml', lockfile],
    ['package.json', ROOT_MANIFEST],
    ...projects.map((project): readonly [string, string] => [`${project}/package.json`, projectManifestOf(project)]),
  ])

const singleProjectWorkspaceOf = (lockfileName: string, lockfile: string): Workspace => ({
  [lockfileName]: lockfile,
  'package.json': ROOT_MANIFEST,
  'a/package.json': projectManifestOf('a'),
})

export const oracleWorkspaceOf = (
  variant: string,
): Effect.Effect<Workspace, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const template = yield* Effect.forEach(
      ORACLE_TEMPLATE_FILES,
      (file) => Effect.map(fixtureTextOf(`oracle/workspace/${file}`), (text) => [file, text] as const),
    )
    const lockfile = yield* fixtureTextOf(`oracle/locks/${variant}.pnpm-lock.yaml`)
    return Object.fromEntries<string>([...template, ['pnpm-lock.yaml', lockfile]])
  })

export const reversedKeysOf = (value: Json): Json =>
  Array.isArray(value)
    ? value.map(reversedKeysOf)
    : Option.match(Option.liftPredicate(value, (candidate) => S.is(S.Record(S.String, S.Json))(candidate)), {
      onSome: (record): Json =>
        Object.fromEntries(Object.entries(record).reverse().map(([key, entry]) => [key, reversedKeysOf(entry)])),
      onNone: () => value,
    })

export const reserializedInReverseOf = (
  text: string,
): Effect.Effect<string, never, never> =>
  S.decodeUnknownEffect(S.Json)(parseDocument(text).toJS()).pipe(
    Effect.map((parsed) => stringify(reversedKeysOf(parsed))),
    Effect.orDie,
  )

const writeWorkspace = (
  root: string,
  workspace: Workspace,
): Effect.Effect<void, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const pathService = yield* Path.Path
    yield* Effect.forEach(Object.entries(workspace), ([file, content]) => {
      const target = pathService.join(root, file)
      return fs.makeDirectory(pathService.dirname(target), { recursive: true }).pipe(
        Effect.andThen(fs.writeFileString(target, content)),
      )
    }, { discard: true })
  }).pipe(Effect.orDie)

const environmentFor = (directory: string): Engine.RunEnvironmentShape => ({
  runId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
  resolvedMode: { mode: 'machine', signal: 'flag', stdoutIsTTY: false },
  runStartedAt: 0,
  basePath: directory,
  builtinReporters: {},
  allowConsoleColors: false,
})

const optionsOf = (project: string): Options.PartialStrykerOptions => ({
  testRunner: 'command',
  commandRunner: { command: 'true' },
  coverageAnalysis: 'off',
  reporters: [],
  mutate: ['src/**/*.ts'],
  checkers: [],
  cleanTempDir: 'always',
  incremental: true,
  incrementalFile: `${project}/reports/main.json`,
})

const runAttemptOf = (
  project: string,
): Effect.Effect<
  {
    readonly exit: Exit.Exit<Engine.MutationTestDone, Engine.StageError>
    readonly reuse: RunEvent.ReuseReported | undefined
    readonly fallbacks: ReadonlyArray<string>
    readonly failure: string
  },
  never,
  never
> =>
  Effect.gen(function*() {
    const logs: Array<string> = []
    const queue = yield* Queue.bounded<RunEvent.RunEvent, Cause.Done>(RunEvent.RunEvent.QUEUE_BOUND)
    const ports = Engine.nodePlatformLayer
    const runLayer = Layer.merge(
      Layer.provide(Engine.RunEnvironment.layerStage(environmentFor(project), queue), ports),
      ports,
    )
    const exit = yield* Engine.mutationTestCell
      .run({ cliOptions: optionsOf(project), targetMutatePatterns: undefined })
      .pipe(Effect.provide(Layer.merge(runLayer, capturingLogger(logs))), Effect.scoped, Effect.exit)
    const events = [
      ...(yield* Queue.end(queue).pipe(
        Effect.andThen(Queue.takeAll(queue)),
        Effect.orElseSucceed((): ReadonlyArray<RunEvent.RunEvent> => []),
      )),
    ]
    return {
      exit,
      reuse: events.find((event): event is RunEvent.ReuseReported => S.is(RunEvent.ReuseReported)(event)),
      fallbacks: fallbackReasonsOf(logs),
      failure: Exit.match(exit, {
        onFailure: Cause.pretty,
        onSuccess: () => '',
      }),
    }
  })

export const runOf = (project: string): Effect.Effect<RunOutcome, never, never> =>
  runAttemptOf(project).pipe(
    Effect.map((attempt) => ({
      completed: Exit.isSuccess(attempt.exit),
      reuse: attempt.reuse,
      fallbacks: attempt.fallbacks,
      failure: attempt.failure,
    })),
  )

const stagedRunsOf = <A>(
  workspace: Workspace,
  projects: ReadonlyArray<string>,
  runs: (root: string) => Effect.Effect<A, never, FileSystem.FileSystem | Path.Path>,
): Effect.Effect<A, never, FileSystem.FileSystem | Path.Path> =>
  Effect.scoped(
    Effect.gen(function*() {
      const fs = yield* FileSystem.FileSystem
      const root = yield* fs.makeTempDirectoryScoped({ prefix: 'lockfile-closure-' })
      yield* writeWorkspace(root, {
        ...workspace,
        ...Object.fromEntries(projects.map((project) => [`${project}/src/math.ts`, SOURCE])),
      })
      return yield* runs(root)
    }),
  ).pipe(Effect.orDie)

const firstRunsOf = (
  workspace: Workspace,
  projects: ReadonlyArray<string>,
): Effect.Effect<Readonly<Record<string, FirstRun>>, never, FileSystem.FileSystem | Path.Path> =>
  stagedRunsOf(workspace, projects, (root) =>
    Effect.gen(function*() {
      const pathService = yield* Path.Path
      const runs = yield* Effect.forEach(projects, (project) => runOf(pathService.join(root, project)))
      return Object.fromEntries(
        Arr.zipWith(projects, runs, (project, run) => [
          project,
          { completed: run.completed, fallbacks: Arr.dedupe(run.fallbacks) },
        ]),
      )
    }))

const twoDocumentLockfile = (managerVersion: string): string =>
  "---\nlockfileVersion: '9.0'\nimporters:\n  .: {}\n  a: {}\n" +
  `---\nlockfileVersion: '9.0'\nimporters:\n  .:\n    packageManagerDependencies:\n      pnpm: ${managerVersion}\n`

export const PACKAGE_LOCK_BEFORE = '{ "name": "root", "lockfileVersion": 3, "requires": true, "packages": {} }\n'
export const PNPM_UNPARSEABLE_BEFORE = 'importers: [\n'
export const PNPM_IMPORTER_MISSING_BEFORE = "lockfileVersion: '9.0'\nimporters:\n  .: {}\n"
export const pnpmTwoDocumentBefore = twoDocumentLockfile('12.0.0')
export const pnpmTwoDocumentAfter = twoDocumentLockfile('12.0.1')

export const LOCKFILE_GROUPS = {
  'frozen-real': { projects: FROZEN_LOCKFILE_PROJECTS },
  'base-ab': { projects: ORACLE_PROJECTS },
  'base-abc': { projects: ['a', 'b', 'c'] as const },
  'package-lock': { projects: ['a'] as const },
  'pnpm-unparseable': { projects: ['a'] as const },
  'importer-missing': { projects: ['a'] as const },
  'pnpm-two-doc': { projects: ['a'] as const },
} as const

export type LockfileBakedGroup = keyof typeof LOCKFILE_GROUPS

export const LOCKFILE_TEST_FILE = 'lockfile-closure-digest.integration.test.ts' as const

export const LOCKFILE_SHARED_GROUPS = ['base-ab', 'frozen-real'] as const satisfies ReadonlyArray<LockfileBakedGroup>

export type SharedLockfileGroup = (typeof LOCKFILE_SHARED_GROUPS)[number]

const beforeWorkspaceOf = (
  group: LockfileBakedGroup,
): Effect.Effect<Workspace, never, FileSystem.FileSystem | Path.Path> => {
  switch (group) {
    case 'frozen-real':
      return Effect.map(
        fixtureTextOf('real/pnpm-lock.56426ca94.yaml'),
        (lockfile) => repositoryWorkspaceOf(lockfile, FROZEN_LOCKFILE_PROJECTS),
      )
    case 'base-ab':
    case 'base-abc':
      return oracleWorkspaceOf('base')
    case 'package-lock':
      return Effect.succeed(singleProjectWorkspaceOf('package-lock.json', PACKAGE_LOCK_BEFORE))
    case 'pnpm-unparseable':
      return Effect.succeed(singleProjectWorkspaceOf('pnpm-lock.yaml', PNPM_UNPARSEABLE_BEFORE))
    case 'importer-missing':
      return Effect.succeed(singleProjectWorkspaceOf('pnpm-lock.yaml', PNPM_IMPORTER_MISSING_BEFORE))
    case 'pnpm-two-doc':
      return Effect.succeed(singleProjectWorkspaceOf('pnpm-lock.yaml', pnpmTwoDocumentBefore))
  }
}

const BakedProjectsMeta = S.Struct({
  projects: S.Record(S.String, S.Struct({ fallbacks: S.Array(S.String) })),
})

interface BakedFirstRun {
  readonly fallbacks: ReadonlyArray<string>
}

const firstRunName = (group: LockfileBakedGroup): PreparedRunKey<typeof LOCKFILE_TEST_FILE> =>
  preparedRunKeyOf(LOCKFILE_TEST_FILE, group)

export const readBakedLockfileFirst = (
  group: SharedLockfileGroup,
): Effect.Effect<
  { readonly root: string; readonly first: Readonly<Record<string, BakedFirstRun>> },
  never,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const name = firstRunName(group)
    const root = yield* restoreFirstRunProject(name)
    const metaText = yield* fs.readFileString(firstRunMetaPath(name)).pipe(Effect.orDie)
    const meta = yield* S.decodeEffect(S.fromJsonString(BakedProjectsMeta))(metaText).pipe(Effect.orDie)
    return { root, first: meta.projects }
  }).pipe(Effect.orDie)

const secondRunOutcomesOfBaked = (
  group: SharedLockfileGroup,
  after: Workspace,
  projects: ReadonlyArray<string>,
): Effect.Effect<Readonly<Record<string, ProjectOutcome>>, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const pathService = yield* Path.Path
    const baked = yield* readBakedLockfileFirst(group)
    const root = baked.root
    yield* writeWorkspace(root, after)
    const second = yield* Effect.forEach(projects, (project) => runOf(pathService.join(root, project)))
    const outcomes = Object.fromEntries(
      Arr.zipWith(projects, second, (project, later) => {
        const earlier = baked.first[project]
        return [
          project,
          {
            completed: later.completed,
            second: secondRunOf(later.reuse),
            fallbacks: Arr.dedupe([...(earlier?.fallbacks ?? []), ...later.fallbacks]),
          },
        ]
      }),
    )
    yield* fs.remove(root, { recursive: true, force: true }).pipe(Effect.ignore)
    return outcomes
  })

const liveSecondRunStep = (
  root: string,
  group: LockfileBakedGroup,
  before: Workspace,
  after: Workspace,
  projects: ReadonlyArray<string>,
): Effect.Effect<Readonly<Record<string, ProjectOutcome>>, PreparedRunError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const pathService = yield* Path.Path
    yield* writeWorkspace(root, {
      ...before,
      ...Object.fromEntries(projects.map((project) => [`${project}/src/math.ts`, SOURCE])),
    })
    const first = yield* Effect.forEach(projects, (project) => runOf(pathService.join(root, project)))
    yield* Effect.forEach(
      Arr.zip(projects, first),
      ([project, run]) =>
        run.completed
          ? Effect.void
          : Effect.fail(
            PreparedRunError.make({
              message: `lockfile variant ${group} project ${project} failed its first run: ${run.failure}`,
            }),
          ),
      { discard: true },
    )
    yield* writeWorkspace(root, after)
    const second = yield* Effect.forEach(projects, (project) => runOf(pathService.join(root, project)))
    return Object.fromEntries(
      Arr.zipWith(projects, second, (project, later) => {
        const earlier = first[projects.indexOf(project)]
        return [
          project,
          {
            completed: later.completed,
            second: secondRunOf(later.reuse),
            fallbacks: Arr.dedupe([...(earlier?.fallbacks ?? []), ...later.fallbacks]),
          },
        ]
      }),
    )
  })

const liveSecondRunOutcomes = (
  group: LockfileBakedGroup,
  after: Workspace,
  projects: ReadonlyArray<string>,
): Effect.Effect<
  Readonly<Record<string, ProjectOutcome>>,
  PreparedRunError | PlatformError,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const before = yield* beforeWorkspaceOf(group)
    const root = yield* fs.realPath(yield* fs.makeTempDirectory({ prefix: 'stryker-lockfile-live-' }))
    return yield* liveSecondRunStep(root, group, before, after, projects).pipe(
      Effect.ensuring(fs.remove(root, { recursive: true, force: true }).pipe(Effect.ignore)),
    )
  })

export const lockfileRepositoryWorkspace = (
  input: { readonly lockfile: string; readonly projects: ReadonlyArray<string> },
): Workspace => repositoryWorkspaceOf(input.lockfile, input.projects)

export const lockfileSingleProjectWorkspace = (
  input: { readonly lockfileName: string; readonly lockfile: string },
): Workspace => singleProjectWorkspaceOf(input.lockfileName, input.lockfile)

export const lockfileSecondRunOutcomes = (
  input: {
    readonly group: LockfileBakedGroup
    readonly after: Workspace
    readonly projects: ReadonlyArray<string>
  },
): Effect.Effect<
  Readonly<Record<string, ProjectOutcome>>,
  PreparedRunError | PlatformError,
  FileSystem.FileSystem | Path.Path
> =>
  (LOCKFILE_SHARED_GROUPS as ReadonlyArray<LockfileBakedGroup>).includes(input.group)
    ? secondRunOutcomesOfBaked(input.group as SharedLockfileGroup, input.after, input.projects)
    : liveSecondRunOutcomes(input.group, input.after, input.projects)

export const lockfileFirstRuns = (
  input: { readonly workspace: Workspace; readonly projects: ReadonlyArray<string> },
): Effect.Effect<Readonly<Record<string, FirstRun>>, never, FileSystem.FileSystem | Path.Path> =>
  firstRunsOf(input.workspace, input.projects)

export const bakeLockfileFirstRuns = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  yield* Effect.forEach(
    LOCKFILE_SHARED_GROUPS as ReadonlyArray<LockfileBakedGroup>,
    (group) =>
      Effect.gen(function*() {
        const { projects } = LOCKFILE_GROUPS[group]
        const name = firstRunName(group)
        const root = firstRunProjectPath(name)
        yield* fs.remove(root, { recursive: true, force: true })
        const before = yield* beforeWorkspaceOf(group)
        yield* writeWorkspace(root, {
          ...before,
          ...Object.fromEntries(projects.map((project) => [`${project}/src/math.ts`, SOURCE])),
        })
        const first = yield* Effect.forEach(projects, (project) => {
          const projectRoot = path.join(root, project)
          return Effect.gen(function*() {
            const result = yield* withTemporaryConfig(
              projectRoot,
              optionsOf(projectRoot),
              (configFile) => runBuiltCli({ root: projectRoot, args: ['run', configFile] }),
            )
            if (result.exitCode !== 0) {
              return yield* Effect.die(
                new Error(
                  `prepared lockfile variant ${group} project ${project} failed with exit code ${result.exitCode}: ${
                    childFailureDetailOf(result)
                  }`,
                ),
              )
            }
            const reportPath = path.join(projectRoot, 'reports', 'main.json')
            if (!(yield* fs.exists(reportPath))) {
              return yield* Effect.die(
                new Error(
                  `prepared lockfile variant ${group} project ${project} wrote no incremental report at ${reportPath}`,
                ),
              )
            }
            return {
              fallbacks: Arr.dedupe(fallbackReasonsOf([...result.stderr.split('\n'), ...result.stdout.split('\n')])),
            }
          })
        })
        const outcomes = Object.fromEntries(
          Arr.zipWith(projects, first, (project, run) => [project, { fallbacks: run.fallbacks }]),
        )
        const metaText = yield* S.encodeEffect(S.fromJsonString(BakedProjectsMeta))({ projects: outcomes })
        yield* fs.writeFileString(firstRunMetaPath(name), metaText)
        yield* saveFirstRunProject(name)
      }),
    { concurrency: 1, discard: true },
  )
}).pipe(Effect.orDie)
