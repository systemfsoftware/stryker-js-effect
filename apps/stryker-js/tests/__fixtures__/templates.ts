import { RunEvent, ShardPlan, ShardPlanDiffScoped } from '@systemfsoftware/stryker-js-cli-contract'
import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Effect from 'effect/Effect'
import * as Fiber from 'effect/Fiber'
import * as FileSystem from 'effect/FileSystem'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import * as ChildProcess from 'effect/process/ChildProcess'
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner'
import * as S from 'effect/Schema'
import * as Stream from 'effect/Stream'

import {
  BUILT_CLI,
  filesKeyOf,
  FIXTURE_ROOT_TOKEN,
  PACKAGE_MODULES,
  PACKAGE_ROOT,
  type ProjectFiles,
  templateRootPath,
} from './fixture-store.js'

interface TemplateSpec {
  readonly files?: ProjectFiles
  readonly dirs?: ReadonlyArray<string>
  readonly links?: ReadonlyArray<readonly [string, string]>
}

const packageModulesEntryLinks = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const entries = yield* fs.readDirectory(PACKAGE_MODULES)
  return entries.map((entry): readonly [string, string] => [
    `node_modules/${entry}`,
    path.join(PACKAGE_MODULES, entry),
  ])
})

const writeTemplate = (
  name: string,
  spec: TemplateSpec | ((root: string) => Effect.Effect<TemplateSpec>),
): Effect.Effect<void, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = path.join(templateRootPath(), name)
    yield* fs.remove(root, { recursive: true, force: true })
    yield* fs.makeDirectory(root, { recursive: true })
    const resolved = typeof spec === 'function' ? yield* spec(root) : spec
    yield* Effect.forEach(resolved.dirs ?? [], (dir) => fs.makeDirectory(path.join(root, dir), { recursive: true }), {
      discard: true,
    })
    yield* Effect.forEach(resolved.files ?? [], ([file, content]) =>
      Effect.gen(function*() {
        const target = path.join(root, file)
        yield* fs.makeDirectory(path.dirname(target), { recursive: true })
        yield* fs.writeFileString(target, content)
      }), { discard: true })
    yield* Effect.forEach(resolved.links ?? [], ([link, target]) =>
      Effect.gen(function*() {
        const linkPath = path.join(root, link)
        yield* fs.makeDirectory(path.dirname(linkPath), { recursive: true })
        yield* fs.symlink(target, linkPath)
      }), { discard: true })
  }).pipe(Effect.orDie)

const runProcess = (
  command: string,
  args: ReadonlyArray<string>,
  options: {
    readonly cwd?: string
    readonly env?: Readonly<Record<string, string>>
  } = {},
): Effect.Effect<
  { readonly exitCode: number; readonly output: string },
  never,
  ChildProcessSpawner.ChildProcessSpawner
> =>
  Effect.scoped(
    Effect.gen(function*() {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const handle = yield* spawner.spawn(
        ChildProcess.make(command, args, {
          cwd: options.cwd,
          stdin: 'ignore',
          stdout: 'pipe',
          stderr: 'pipe',
          ...(options.env === undefined ? {} : { env: options.env, extendEnv: true }),
        }),
      )
      const stdout = yield* Effect.forkScoped(handle.stdout.pipe(Stream.decodeText, Stream.mkString))
      const stderr = yield* Effect.forkScoped(handle.stderr.pipe(Stream.decodeText, Stream.mkString))
      const exitCode = Number(yield* handle.exitCode)
      return { exitCode, output: `${yield* Fiber.join(stdout)}\n${yield* Fiber.join(stderr)}` }
    }),
  ).pipe(Effect.orDie)

const git = (cwd: string, args: ReadonlyArray<string>) =>
  Effect.flatMap(
    runProcess('git', ['-c', 'user.email=contract@test', '-c', 'user.name=contract', ...args], { cwd }),
    (outcome) =>
      outcome.exitCode === 0
        ? Effect.void
        : Effect.die(new Error(`git ${args.join(' ')} failed (${outcome.exitCode}): ${outcome.output}`)),
  )

const initGitRepo = (root: string) =>
  Effect.gen(function*() {
    yield* git(root, ['init', '-q'])
    yield* git(root, ['add', '-A'])
    yield* git(root, ['commit', '-q', '-m', 'init'])
  }).pipe(Effect.orDie)

const strykerRun = (
  root: string,
  args: ReadonlyArray<string>,
  env: Readonly<Record<string, string>> = {},
) =>
  runProcess(globalThis.process.execPath, [BUILT_CLI, ...args], {
    cwd: root,
    env: {
      STRYKER_MODE: 'machine',
      NO_COLOR: '1',
      GITHUB_ACTIONS: '',
      ALLOW_LOCAL_MUTATION: '1',
      ...env,
    },
  })

const requireZero = (label: string, outcome: { readonly exitCode: number; readonly output: string }) =>
  outcome.exitCode === 0
    ? Effect.void
    : Effect.die(new Error(`${label} failed (${outcome.exitCode}): ${outcome.output}`))

const CONFIG_MODULES = `export default {
  testRunner: 'command',
  commandRunner: { command: 'true' },
  mutate: ['src/**/*.js'],
  coverageAnalysis: 'off',
  concurrency: 1,
  reporters: [],
  cleanTempDir: 'always',
}
`

const SOURCE_MATH_TS = 'export const add = (left: number, right: number): number => left + right\n'

const TEST_MATH_TS = [
  "import { expect, test } from 'vitest'",
  "import { add } from '../src/math.ts'",
  '',
  "test('adds one and one', () => {",
  '  expect(add(1, 1)).toBe(2)',
  '})',
].join('\n')

const PLAN_PARTICIPANT = '{ "type": "commonjs" }\n'

const PLAN_CONFIG = `export default {
  testRunner: 'vm',
  testFiles: ['test/**/*.mjs'],
  mutate: ['src/**/*.js'],
  coverageAnalysis: 'perTest',
  incremental: true,
  incrementalFile: 'reports/stryker-incremental.json',
  incrementalSources: ['reports/stryker-incremental-*.json'],
  checkers: [],
  concurrency: 1,
  reporters: [],
  cleanTempDir: 'always',
}
`

const PLAN_ALPHA_SOURCE = [
  'function add(left, right) {',
  '  return left + right;',
  '}',
  '',
  'function label() {',
  "  return 'alpha';",
  '}',
  '',
  'module.exports = { add, label };',
  '',
].join('\n')

const PLAN_BETA_SOURCE = [
  'function double(value) {',
  '  return value * 2;',
  '}',
  '',
  'module.exports = { double };',
  '',
].join('\n')

const PLAN_ALPHA_TEST = [
  "import { expect, test } from 'vitest'",
  "import alpha from '../src/alpha.js'",
  '',
  "test('adds two numbers', () => {",
  '  expect(alpha.add(1, 2)).toBe(3)',
  '})',
  '',
  "test('labels the alpha module', () => {",
  "  expect(alpha.label()).toBe('alpha')",
  '})',
  '',
].join('\n')

const PLAN_BETA_TEST = [
  "import { expect, test } from 'vitest'",
  "import beta from '../src/beta.js'",
  '',
  "test('doubles a number', () => {",
  '  expect(beta.double(2)).toBe(4)',
  '})',
  '',
].join('\n')

const shardCliConfig = (breakThreshold: number): string =>
  `export default {
  testRunner: 'command',
  commandRunner: { command: 'true' },
  mutate: ['src/**/*.js'],
  coverageAnalysis: 'off',
  concurrency: 1,
  reporters: [],
  thresholds: { high: 80, low: 60, break: ${breakThreshold} },
}
`

const SHARD_SOURCE = 'export const add = (a, b) => a + b\nexport const sub = (a, b) => a - b\n'

const encodePlan = (plan: ShardPlan): Effect.Effect<string> =>
  Effect.orDie(S.encodeEffect(S.fromJsonString(ShardPlan, { space: 2 }))(plan))

const decodePlan = (text: string) => S.decodeOption(S.fromJsonString(ShardPlan))(text)

const singleShardPlanOf = (plan: ShardPlan): ShardPlan => {
  const projectLabels = Array.from(
    new Set(plan.shards.flatMap((shard) => shard.projects.map((entry) => entry.project))),
  )
  const mutantsOf = (project: string) =>
    plan.shards.flatMap((shard) =>
      shard.projects.filter((entry) => entry.project === project).flatMap((entry) => entry.mutants)
    )
  return {
    version: 2,
    scope: plan.scope,
    targetSeconds: 1,
    shards: [{
      index: 1,
      count: 1,
      predictedSeconds: 1,
      projects: projectLabels.map((project) => ({ project, mutants: mutantsOf(project) })),
    }],
    matrix: { include: [{ shard: '1/1', predictedSeconds: 1 }] },
  }
}

const SHARD_PLAN_HEAD_CONSUMER = '{ "name": "shard-head-consumer", "type": "module", "private": true }\n'
const SHARD_PLAN_HEAD_DIRTY_SOURCE = [
  'export const add = (a, b) => {',
  '  const sum = a + b',
  '  return sum + 0',
  '}',
  'export const sub = (a, b) => {',
  '  const difference = a - b',
  '  return difference - 0',
  '}',
  '',
].join('\n')
const SHARD_PLAN_HEAD_OTHER_HEAD = '0'.repeat(40)
const SHARD_PLAN_HEAD_CURRENT = 'plan.json'
const SHARD_PLAN_HEAD_STALE_DIFF = 'plan-stale.json'
const SHARD_PLAN_HEAD_FULL_STALE = 'plan-full-stale.json'
const SHARD_PLAN_HEAD_VERSION_ONE = JSON.stringify(
  { version: 1, targetSeconds: 1, shards: [], matrix: { include: [] } },
  null,
  2,
)
const SHARD_PLAN_HEAD_NO_SCOPE = JSON.stringify(
  { version: 2, targetSeconds: 1, shards: [], matrix: { include: [] } },
  null,
  2,
)
const SHARD_PLAN_HEAD_NO_HEAD = JSON.stringify(
  {
    version: 2,
    scope: { _tag: 'DiffScoped', base: 'a'.repeat(40) },
    targetSeconds: 1,
    shards: [],
    matrix: { include: [] },
  },
  null,
  2,
)

const shardPlanHeadTemplate = (targetName: string) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = path.join(templateRootPath(), targetName)
    yield* writeTemplate(targetName, {
      files: [
        ['package.json', SHARD_PLAN_HEAD_CONSUMER],
        ['stryker.config.mjs', shardCliConfig(100)],
        ['src/math.js', SHARD_SOURCE],
      ],
    })
    yield* initGitRepo(root)
    const head = yield* Effect.flatMap(runProcess('git', ['rev-parse', 'HEAD'], { cwd: root }), (outcome) => {
      if (outcome.exitCode !== 0) return Effect.die(new Error(`git rev-parse failed: ${outcome.output}`))
      return Effect.succeed(outcome.output.trim())
    })
    yield* fs.writeFileString(path.join(root, 'src/math.js'), SHARD_PLAN_HEAD_DIRTY_SOURCE)
    const planned = yield* strykerRun(root, [
      'plan',
      '--target-seconds',
      '1',
      '--max-shards',
      '1',
      '--out',
      SHARD_PLAN_HEAD_CURRENT,
      '--since',
      head,
    ])
    yield* requireZero('shard-plan-head plan', planned)
    const planText = yield* fs.readFileString(path.join(root, SHARD_PLAN_HEAD_CURRENT))
    const plan = Option.getOrThrowWith(decodePlan(planText), () =>
      new Error('the planner did not write a decodable ShardPlan'))
    const single = singleShardPlanOf(plan)
    const scheduled = single.shards.flatMap((shard) =>
      shard.projects.flatMap((entry) => entry.mutants)
    )
    const scope = single.scope
    const expectedEmpty = S.is(ShardPlanDiffScoped)(scope) && scheduled.length === 0
    if (!expectedEmpty) {
      return yield* Effect.die(
        new Error(`the plan scoped from an uncommitted edit scheduled ${scheduled.length} mutants`),
      )
    }
    yield* fs.writeFileString(
      path.join(root, SHARD_PLAN_HEAD_STALE_DIFF),
      yield* encodePlan({
        ...single,
        scope: { _tag: 'DiffScoped', base: head, head: SHARD_PLAN_HEAD_OTHER_HEAD, sources: '', files: [] },
      }),
    )
    yield* fs.writeFileString(
      path.join(root, SHARD_PLAN_HEAD_FULL_STALE),
      yield* encodePlan({
        ...single,
        scope: {
          _tag: 'FullScope',
          base: head,
          head: SHARD_PLAN_HEAD_OTHER_HEAD,
          sources: '',
          files: [],
          reason: '--since main',
        },
      }),
    )
    yield* fs.writeFileString(path.join(root, 'plan-v1.json'), SHARD_PLAN_HEAD_VERSION_ONE)
    yield* fs.writeFileString(path.join(root, 'plan-v2-no-scope.json'), SHARD_PLAN_HEAD_NO_SCOPE)
    yield* fs.writeFileString(path.join(root, 'plan-v2-no-head.json'), SHARD_PLAN_HEAD_NO_HEAD)
    yield* writeTemplate(`${targetName}-elsewhere`, {
      files: [
        ['package.json', SHARD_PLAN_HEAD_CONSUMER],
        ['stryker.config.mjs', shardCliConfig(100)],
        ['src/math.js', SHARD_SOURCE],
        [SHARD_PLAN_HEAD_CURRENT, yield* fs.readFileString(path.join(root, SHARD_PLAN_HEAD_CURRENT))],
        [SHARD_PLAN_HEAD_STALE_DIFF, yield* fs.readFileString(path.join(root, SHARD_PLAN_HEAD_STALE_DIFF))],
      ],
    })
  }).pipe(Effect.orDie)

const shardRunVerdictTemplate = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const name = 'shard-run-verdict/prepared'
  const root = path.join(templateRootPath(), name)
  const projects = ['proj-a', 'proj-b'] as const
  yield* writeTemplate(name, {
    files: projects.flatMap((project): ProjectFiles[number][] => [
      [`${project}/package.json`, '{ "name": "shard-run-consumer", "type": "module", "private": true }\n'],
      [`${project}/stryker.config.mjs`, shardCliConfig(100)],
      [`${project}/src/math.js`, SHARD_SOURCE],
    ]),
  })
  const planned = yield* strykerRun(root, [
    'plan',
    '--target-seconds',
    '1',
    '--projects',
    projects.join(','),
    '--out',
    'plan.json',
  ])
  yield* requireZero('shard-run-verdict plan', planned)
  const planText = yield* fs.readFileString(path.join(root, 'plan.json'))
  const plan = Option.getOrThrowWith(
    decodePlan(planText),
    () => new Error('the planner did not write a decodable ShardPlan'),
  )
  yield* fs.writeFileString(path.join(root, 'plan-single.json'), yield* encodePlan(singleShardPlanOf(plan)))
}).pipe(Effect.orDie)

const shardMergeTemplate = (name: string, config: string, expectedExitCode: number) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = path.join(templateRootPath(), name)
    yield* writeTemplate(name, {
      files: [
        ['package.json', '{ "name": "shard-merge-consumer", "type": "module", "private": true }\n'],
        ['src/add.js', 'export const add = (a, b) => a + b\n'],
        ['src/log.js', "export const log = (a) => console.log('adding', a)\n"],
        ['src/order.js', 'export const less = (a, b) => (a < b ? 1 : 0)\n'],
        ['stryker.config.mjs', config],
      ],
    })
    const ran = yield* strykerRun(root, ['run'])
    if (ran.exitCode !== expectedExitCode) {
      return yield* Effect.die(
        new Error(`shard merge unsharded run exited ${ran.exitCode}, expected ${expectedExitCode}: ${ran.output}`),
      )
    }
    const stream = yield* fs.readFileString(path.join(root, 'reports', 'mutation-stream.jsonl')).pipe(Effect.orDie)
    const decodeTested = S.decodeUnknownOption(S.fromJsonString(RunEvent.RunMutantTested))
    const tested = stream.split('\n').flatMap((line) => {
      const decoded = decodeTested(line.trim())
      return Option.isSome(decoded) ? [decoded.value] : []
    })
    const uniqueOf = (items: ReadonlyArray<string>): ReadonlyArray<string> =>
      items.filter((item, index) => items.indexOf(item) === index)
    const ids = [...uniqueOf(tested.map((entry) => entry.id))].sort()
    const half = Math.ceil(ids.length / 2)
    const subsumed = tested.flatMap((entry) =>
      entry.subsumption !== null && S.is(Mutant.Subsumed)(entry.subsumption)
        ? [entry.id, entry.subsumption.dominators[0]]
        : []
    )
    const first = uniqueOf([...subsumed, ...ids.slice(0, half)])
    const second = ids.filter((id) => !first.includes(id))
    const plan: ShardPlan = {
      version: 2,
      scope: { _tag: 'Unscoped' },
      targetSeconds: 1,
      shards: [
        { index: 1, count: 2, predictedSeconds: 1, projects: [{ project: '.', mutants: [...first] }] },
        { index: 2, count: 2, predictedSeconds: 1, projects: [{ project: '.', mutants: [...second] }] },
      ],
      matrix: {
        include: [{ shard: '1/2', predictedSeconds: 1 }, { shard: '2/2', predictedSeconds: 1 }],
      },
    }
    yield* fs.writeFileString(path.join(root, 'plan.json'), yield* encodePlan(plan))
  }).pipe(Effect.orDie)

const PLAN_SINCE_FULL_MUTATE = ['src/**/*.ts'] as const
const PLAN_SINCE_LINE_MUTATE = ['src/target.ts:3-3'] as const
const PLAN_SINCE_PROJECT_MUTATE = ['src/**/*.js'] as const
const PLAN_SINCE_TARGET_SOURCE = [
  'export const target = (value: number): number => {',
  '  const doubled = value * 2',
  '  return doubled + 1',
  '}',
  '',
].join('\n')
const PLAN_SINCE_OTHER_SOURCE = [
  'export const other = (value: number): number => {',
  '  const tripled = value * 3',
  '  return tripled - 1',
  '}',
  '',
].join('\n')
const PLAN_SINCE_README = '# readme\n'
const PLAN_SINCE_MANIFEST = '{ "name": "plan-since-consumer", "type": "module", "private": true }\n'
const PLAN_SINCE_JS_SOURCE = [
  'export const alpha = (value) => {',
  '  const result = value + 1',
  '  return result + value',
  '}',
  '',
].join('\n')

const planSinceConfigSource = (mutate: ReadonlyArray<string>, since?: string): string =>
  `export default {
  testRunner: 'command',
  commandRunner: { command: 'true' },
  mutate: ${JSON.stringify(mutate)},
${since === undefined ? '' : `  since: ${JSON.stringify(since)},\n`}  coverageAnalysis: 'off',
  checkers: [],
  reporters: [],
  cleanTempDir: 'always',
}
`

const planSinceWorkspaceFilesOf = (mutate: ReadonlyArray<string>, since?: string): ProjectFiles => [
  ['package.json', PLAN_SINCE_MANIFEST],
  ['stryker.config.mjs', planSinceConfigSource(mutate, since)],
  ['src/target.ts', PLAN_SINCE_TARGET_SOURCE],
  ['src/other.ts', PLAN_SINCE_OTHER_SOURCE],
  ['docs/readme.md', PLAN_SINCE_README],
]

const planSinceProjectFilesOf = (
  projects: ReadonlyArray<string>,
  mutate: ReadonlyArray<string>,
  configSince?: string,
): ProjectFiles =>
  projects.flatMap((project): ProjectFiles[number][] => [
    [`${project}/package.json`, PLAN_SINCE_MANIFEST],
    [`${project}/stryker.config.mjs`, planSinceConfigSource(mutate, configSince)],
    [`${project}/src/${project}.js`, PLAN_SINCE_JS_SOURCE],
  ])

const planSinceTemplates = Effect.gen(function*() {
  const specs: ReadonlyArray<readonly [string, ProjectFiles, boolean]> = [
    ['ws', planSinceWorkspaceFilesOf(PLAN_SINCE_FULL_MUTATE), false],
    ['ws', planSinceWorkspaceFilesOf(PLAN_SINCE_LINE_MUTATE), false],
    ['ws', planSinceWorkspaceFilesOf(PLAN_SINCE_FULL_MUTATE, 'HEAD~2'), false],
    ['ws', planSinceWorkspaceFilesOf(PLAN_SINCE_FULL_MUTATE, 'HEAD~1'), false],
    ['ws', planSinceWorkspaceFilesOf(PLAN_SINCE_FULL_MUTATE, 'scope-base'), false],
    ['ws', planSinceProjectFilesOf(['proj-a', 'proj-b'], PLAN_SINCE_PROJECT_MUTATE), false],
    ['ws', planSinceProjectFilesOf(['proj-a'], ['src/proj-a.js:2-2']), false],
    ['ws', planSinceProjectFilesOf(['proj-a'], PLAN_SINCE_PROJECT_MUTATE, 'HEAD~1'), false],
    ['git', planSinceWorkspaceFilesOf(PLAN_SINCE_FULL_MUTATE), true],
    ['git', planSinceWorkspaceFilesOf(PLAN_SINCE_FULL_MUTATE, 'HEAD~2'), true],
    ['git', planSinceWorkspaceFilesOf(PLAN_SINCE_FULL_MUTATE, 'HEAD~1'), true],
    ['git', planSinceWorkspaceFilesOf(PLAN_SINCE_FULL_MUTATE, 'scope-base'), true],
    ['git', planSinceProjectFilesOf(['proj-a', 'proj-b'], PLAN_SINCE_PROJECT_MUTATE), true],
  ]
  yield* Effect.forEach(specs, ([kind, files, withGit]) =>
    Effect.gen(function*() {
      const name = `plan-since/${kind}-${filesKeyOf(files)}`
      yield* writeTemplate(name, { files })
      if (withGit) yield* initGitRepo(`${templateRootPath()}/${name}`)
    }), { discard: true })
}).pipe(Effect.orDie)

const differentScopeTemplate = Effect.gen(function*() {
  const name = 'git-diff/repo'
  yield* writeTemplate(name, {
    files: [
      ['src/kept.ts', 'const a = 1\nconst b = 2\nconst c = 3\n'],
      ['src/gone.ts', 'const removed = 1\n'],
    ],
  })
  const root = `${templateRootPath()}/${name}`
  yield* git(root, ['init', '-q'])
  yield* git(root, ['add', '-A'])
  yield* git(root, ['commit', '-q', '-m', 'init'])
  const path = yield* Path.Path
  const fs = yield* FileSystem.FileSystem
  yield* fs.writeFileString(
    path.join(root, 'src/kept.ts'),
    'const a = 1\nconst b = 2\nconst c = 3\nconst d = 4\nconst e = 5\n',
  )
  yield* fs.writeFileString(path.join(root, 'src/new.ts'), 'const fresh = 1\n')
  yield* git(root, ['rm', '-q', 'src/gone.ts'])
}).pipe(Effect.orDie)

const diffScopeTemplate = Effect.gen(function*() {
  const name = 'diff-scope/repo'
  yield* writeTemplate(name, {
    files: [
      ['package.json', '{ "name": "diff-scope-consumer", "type": "module", "private": true }\n'],
      ['.gitignore', 'reports/\n'],
      [
        'stryker.config.mjs',
        `export default {
  testRunner: 'command',
  commandRunner: { command: 'true' },
  mutate: ['src/**/*.ts'],
  coverageAnalysis: 'off',
  checkers: [],
  reporters: ['json'],
  jsonReporter: { fileName: 'reports/mutation.json' },
  thresholds: { high: 100, low: 80, break: 0 },
  cleanTempDir: 'always',
}
`,
      ],
      ['src/target.ts', PLAN_SINCE_TARGET_SOURCE],
      ['src/other.ts', PLAN_SINCE_OTHER_SOURCE],
    ],
  })
  yield* initGitRepo(`${templateRootPath()}/${name}`)
}).pipe(Effect.orDie)

const writeStaticTemplates = Effect.gen(function*() {
  yield* writeTemplate('base/empty', {})
  yield* writeTemplate('base/modules-link', { links: [['node_modules', PACKAGE_MODULES]] })
  yield* writeTemplate('base/package-link', {
    links: [['node_modules/@systemfsoftware/stryker-js', PACKAGE_ROOT]],
  })
  const entryLinks = yield* packageModulesEntryLinks
  yield* writeTemplate('base/modules-entries-link', { links: entryLinks })

  yield* writeTemplate('audit/project', {
    files: [
      ['package.json', '{ "name": "audit-consumer", "type": "module", "private": true }\n'],
      [
        'stryker.config.mjs',
        `export default {
  testRunner: 'command',
  commandRunner: { command: 'true' },
  mutate: ['src/**/*.js'],
  coverageAnalysis: 'off',
  concurrency: 1,
  reporters: ['clear-text'],
}
`,
      ],
      ['src/sign.js', 'export const isPositive = (n) => n > 0\n'],
    ],
    dirs: ['matrix', 'src', 'node_modules/@systemfsoftware'],
    links: [['node_modules/@systemfsoftware/stryker-js', PACKAGE_ROOT]],
  })

  const breakSource = `export const add = (a, b) => a + b
export const isPositive = (n) => n > 0
`
  for (const [suffix, threshold] of [['100', '100'], ['null', 'null']] as const) {
    yield* writeTemplate(`break-threshold/${suffix}`, {
      files: [
        ['package.json', '{ "name": "break-threshold-consumer", "type": "module", "private": true }\n'],
        ['src/add.js', breakSource],
        [
          'stryker.config.mjs',
          `export default {
  testRunner: 'command',
  commandRunner: { command: 'true' },
  mutate: ['src/**/*.js'],
  coverageAnalysis: 'off',
  concurrency: 1,
  reporters: ['clear-text'],
  thresholds: { high: 80, low: 60, break: ${threshold} },
}
`,
        ],
      ],
      links: [['node_modules/@systemfsoftware/stryker-js', PACKAGE_ROOT]],
    })
  }

  const cleanTest = (expected: number) =>
    [
      "import { expect, test } from 'vitest'",
      "import { add } from '../src/math.ts'",
      '',
      "test('adds one and one', () => {",
      `  expect(add(1, 1)).toBe(${expected})`,
      '})',
    ].join('\n')
  yield* writeTemplate('clean-temp-dir/passes', {
    files: [
      ['src/math.ts', SOURCE_MATH_TS],
      ['test/math.test.mjs', cleanTest(2)],
    ],
    links: [['node_modules', PACKAGE_MODULES]],
  })
  yield* writeTemplate('clean-temp-dir/fails', {
    files: [
      ['src/math.ts', SOURCE_MATH_TS],
      ['test/math.test.mjs', cleanTest(3)],
    ],
    links: [['node_modules', PACKAGE_MODULES]],
  })

  const drainPlugin = new URL('./refusing-reporter/index.mjs', import.meta.url).href
  const drainHead = `export const add = (a, b) => a + b
export const isPositive = (n) => n > 0
`
  for (
    const [suffix, reporters] of [
      ['json', ['json']],
      ['json-refusing', ['json', 'refusing']],
    ] as const
  ) {
    yield* writeTemplate(`drain/${suffix}`, {
      files: [
        ['package.json', '{ "name": "drain-failure-consumer", "type": "module", "private": true }\n'],
        ['src/add.js', drainHead],
        [
          'stryker.config.mjs',
          `export default {
  testRunner: 'command',
  commandRunner: { command: 'true' },
  mutate: ['src/**/*.js'],
  coverageAnalysis: 'off',
  concurrency: 1,
  plugins: [${JSON.stringify(drainPlugin)}],
  reporters: ${JSON.stringify(reporters)},
  thresholds: { high: 80, low: 60, break: 100 },
}
`,
        ],
      ],
      links: [['node_modules/@systemfsoftware/stryker-js', PACKAGE_ROOT]],
    })
  }

  yield* writeTemplate('dry-run-failure/project', {
    files: [
      ['src/math.ts', SOURCE_MATH_TS],
      [
        'test/math.test.mjs',
        [
          "import { expect, test } from 'vitest'",
          "import { add } from '../src/math.ts'",
          '',
          "test('accepts a correct sum', () => {",
          '  expect(add(1, 1)).toBe(2)',
          '})',
          '',
          "test('rejects a wrong sum of one and one', () => {",
          '  expect(add(1, 1)).toBe(3)',
          '})',
          '',
          "test('rejects a wrong sum of two and two', () => {",
          '  expect(add(2, 2)).toBe(5)',
          '})',
        ].join('\n'),
      ],
    ],
    links: [['node_modules', PACKAGE_MODULES]],
  })

  yield* writeTemplate('empty-file-selection/project', {
    files: [
      ['src/math.ts', SOURCE_MATH_TS],
      [
        'test/math.test.mjs',
        [
          "import { expect, test } from 'vitest'",
          '',
          "test('adds one and one', () => {",
          '  expect(1 + 1).toBe(2)',
          '})',
        ].join('\n'),
      ],
    ],
    links: [['node_modules', PACKAGE_MODULES]],
  })

  yield* writeTemplate('feedback/project', {
    files: [
      ['package.json', '{ "name": "feedback-consumer", "type": "module" }\n'],
      ['src/sum.js', 'export const sum = (a, b) => a + b\n'],
      [
        'stryker.config.mjs',
        `export default {
  testRunner: 'command',
  commandRunner: { command: 'true' },
  mutate: ['src/sum.js'],
  coverageAnalysis: 'off',
  concurrency: 1,
  checkers: [],
  reporters: ['json'],
  cleanTempDir: 'always',
}
`,
      ],
    ],
  })

  yield* writeTemplate('gate/project', {
    files: [
      ['package.json', '{ "name": "gate-consumer", "type": "module", "private": true }\n'],
      [
        'stryker.config.mjs',
        `export default {
  testRunner: 'command',
  commandRunner: { command: 'true' },
  mutate: ['src/**/*.js'],
  coverageAnalysis: 'off',
  concurrency: 1,
  reporters: ['clear-text'],
}
`,
      ],
      ['src/sum.js', 'export const sum = (a, b) => a + b\n'],
    ],
    dirs: ['src', 'node_modules/@systemfsoftware'],
    links: [['node_modules/@systemfsoftware/stryker-js', PACKAGE_ROOT]],
  })

  yield* writeTemplate('ignore-patterns/project', {
    files: [
      ['package.json', '{ "name": "ignore-consumer", "type": "module", "private": true }\n'],
      [
        'stryker.config.mjs',
        `export default {
  testRunner: 'command',
  commandRunner: { command: 'true' },
  coverageAnalysis: 'off',
  mutate: ['src/**/*.ts'],
  checkers: [],
  reporters: ['html', 'json', 'sarif'],
  concurrency: 1,
  cleanTempDir: 'always',
  incremental: true,
  ignorePatterns: [],
  tempDirName: '.stryker-scratch',
  incrementalFile: 'out/incremental.json',
  progressStreamFile: 'out/stream.jsonl',
  htmlReporter: { fileName: 'out/report.html' },
  jsonReporter: { fileName: 'out/report.json' },
}
`,
      ],
      ['src/math.ts', SOURCE_MATH_TS],
    ],
    links: [['node_modules/@systemfsoftware/stryker-js', PACKAGE_ROOT]],
  })

  const serverTargetSource = [
    'export const target = (value: number): number => {',
    '  const doubled = value * 2',
    '  return doubled + 1',
    '}',
    '',
  ].join('\n')
  const serverConfig = `export default {
  testRunner: 'command',
  commandRunner: { command: 'true' },
  mutate: ['src/target.ts'],
  coverageAnalysis: 'off',
  concurrency: 1,
  checkers: [],
  reporters: ['json'],
  cleanTempDir: 'always',
}
`
  yield* writeTemplate('mcp-server/project', {
    files: [
      ['package.json', '{ "name": "mcp-consumer", "type": "module" }\n'],
      ['stryker.config.mjs', serverConfig],
      ['src/target.ts', serverTargetSource],
    ],
  })
  yield* writeTemplate('mutation-server/project', {
    files: [
      ['package.json', '{ "name": "msp-consumer", "type": "module" }\n'],
      [
        'stryker.config.mjs',
        `export default {
  testRunner: 'command',
  commandRunner: { command: 'true' },
  mutate: ['src/mäth.js'],
  coverageAnalysis: 'off',
  concurrency: 1,
  checkers: [],
  reporters: [],
  cleanTempDir: 'always',
}
`,
      ],
      [
        'src/mäth.js',
        [
          'export const add = (left, right) => left + right',
          '',
          "export const label = 'héllo'",
          '',
        ].join('\n'),
      ],
    ],
  })

  const mathSource = 'export const incrementBy = (value: number, step: number): number => value + step\n' +
    '\nexport const toggleValue = (value: boolean): boolean => !value\n'
  yield* writeTemplate('mutant-location-parity/project', {
    files: [
      ['package.json', '{ "type": "commonjs" }\n'],
      ['src/lib/math.ts', mathSource],
      ['src/widget.fixture', '<script>function add(a, b) { return a + b; }</script>\n'],
      [
        'test/sample.test.mjs',
        [
          "import { expect, test } from 'vitest'",
          "import { incrementBy, toggleValue } from '../src/lib/math.ts'",
          '',
          "test('the workspace test suite exercises the mutated module', () => {",
          '  expect({ sum: incrementBy(1, 2), flipped: toggleValue(true) }).toEqual({ sum: 3, flipped: false })',
          '})',
        ].join('\n'),
      ],
    ],
    links: [['node_modules', PACKAGE_MODULES]],
  })

  const planProject = (config: string, withTest: boolean): TemplateSpec => ({
    files: [
      ['package.json', PLAN_PARTICIPANT],
      ['stryker.config.mjs', config],
      ['src/alpha.js', PLAN_ALPHA_SOURCE],
      ['src/beta.js', PLAN_BETA_SOURCE],
      ...(withTest
        ? [
          ['test/alpha.test.mjs', PLAN_ALPHA_TEST] as const,
          ['test/beta.test.mjs', PLAN_BETA_TEST] as const,
        ]
        : []),
    ],
    links: [['node_modules', PACKAGE_MODULES]],
  })
  const planCostsConfig = `export default {
  testRunner: 'vm',
  testFiles: ['test/**/*.mjs'],
  mutate: ['src/**/*.js'],
  reporters: [],
  checkers: [],
  concurrency: 1,
  cleanTempDir: 'always',
}
`
  yield* writeTemplate('plan-costs/project', planProject(planCostsConfig, true))

  const multiProjectFiles = (config: string): ProjectFiles =>
    ['proj-a', 'proj-b'].flatMap((name): ProjectFiles[number][] => [
      [`${name}/package.json`, `{ "name": "${name}", "type": "commonjs", "private": true }\n`],
      [`${name}/stryker.config.mjs`, config],
      [`${name}/src/alpha.js`, PLAN_ALPHA_SOURCE],
      [`${name}/src/beta.js`, PLAN_BETA_SOURCE],
      [`${name}/test/alpha.test.mjs`, PLAN_ALPHA_TEST],
      [`${name}/test/beta.test.mjs`, PLAN_BETA_TEST],
    ])
  yield* writeTemplate('plan-shard-reuse/project', {
    files: [
      ['package.json', PLAN_PARTICIPANT],
      ...multiProjectFiles(PLAN_CONFIG),
    ],
    links: [['node_modules', PACKAGE_MODULES]],
  })
  yield* writeTemplate('plan-stream-location/project', {
    files: [
      ['package.json', PLAN_PARTICIPANT],
      ...multiProjectFiles(PLAN_CONFIG),
    ],
    links: [['node_modules', PACKAGE_MODULES]],
  })

  yield* writeTemplate('plan/project', {
    files: ['proj-a', 'proj-b'].flatMap((name): ProjectFiles[number][] => [
      [`${name}/package.json`, '{ "name": "plan-consumer", "type": "module", "private": true }\n'],
      [
        `${name}/stryker.config.mjs`,
        `export default {
  testRunner: 'command',
  commandRunner: { command: 'true' },
  mutate: ['src/**/*.js'],
  coverageAnalysis: 'off',
  checkers: [],
  reporters: [],
  cleanTempDir: 'always',
}
`,
      ],
      [`${name}/src/math.js`, SHARD_SOURCE],
    ]),
  })

  const mutableSources = [
    '(a, b) => a + b',
    '(a, b) => a > b ? a : b',
    '(a, b) => a && b',
    '(a, b) => `${a}-${b}`',
  ]
  const sourceOf = (index: number): string =>
    mutableSources.map((expression, fn) => `export const fn${index}_${fn} = ${expression}\n`).join('')
  yield* writeTemplate('plan-without-sandbox/project', {
    files: [
      ['package.json', '{ "name": "plan-without-sandbox-consumer", "type": "module", "private": true }\n'],
      [
        'stryker.config.mjs',
        `export default {
  testRunner: 'command',
  commandRunner: { command: 'true' },
  mutate: ['src/**/*.js'],
  coverageAnalysis: 'off',
  concurrency: 1,
  reporters: [],
  cleanTempDir: false,
}
`,
      ],
      ...Array.from({ length: 40 }, (_, index): readonly [string, string] => [
        `src/mod${index}.js`,
        sourceOf(index),
      ]),
    ],
  })

  yield* writeTemplate('plugin-mutator-provider/project', {
    files: [
      ['package.json', '{ "type": "commonjs" }\n'],
      ['src/labels.ts', "export const side = (): string => 'left'\n"],
    ],
  })

  yield* writeTemplate('refuse-local-mutation/project', {
    files: [
      ['package.json', '{ "name": "refuse-local-consumer", "type": "module", "private": true }\n'],
      ['src/add.js', 'export const add = (a, b) => a + b\n'],
      [
        'stryker.config.mjs',
        `export default {
  testRunner: 'command',
  commandRunner: { command: 'true' },
  mutate: ['src/**/*.js'],
  coverageAnalysis: 'off',
  concurrency: 1,
  reporters: [],
}
`,
      ],
    ],
  })

  yield* writeTemplate('rerun-by-id/project', {
    files: [
      ['package.json', '{ "name": "rerun-consumer", "type": "module", "private": true }\n'],
      ['.gitignore', 'reports/\n'],
      [
        'stryker.config.mjs',
        `export default {
  testRunner: 'command',
  commandRunner: { command: 'true' },
  mutate: ['src/**/*.js'],
  coverageAnalysis: 'off',
  concurrency: 1,
  checkers: [],
  reporters: ['json'],
  cleanTempDir: 'always',
}
`,
      ],
      ['src/sum.js', 'export const sum = (a, b) => a + b\n'],
    ],
    links: [['node_modules/@systemfsoftware/stryker-js', PACKAGE_ROOT]],
  })

  yield* writeTemplate('sandbox-acquisition-telemetry/project', {
    files: [
      ['src/math.ts', SOURCE_MATH_TS],
      ['test/math.test.mjs', TEST_MATH_TS],
      ['node_modules/left-pad/package.json', '{ "name": "left-pad" }\n'],
    ],
    links: [['node_modules', PACKAGE_MODULES]],
  })

  yield* writeTemplate('sandbox-cleanup-race/project', {
    files: [
      ['src/math.ts', SOURCE_MATH_TS],
      [
        'test/math.test.mjs',
        [
          "import { expect, test } from 'vitest'",
          "import { add } from '../src/math.ts'",
          '',
          "test('adds one and one', () => {",
          '  expect(add(1, 1)).toBe(2)',
          '})',
        ].join('\n'),
      ],
    ],
    links: [['node_modules', PACKAGE_MODULES]],
  })

  const tsconfigSource = [
    '// the root config',
    '{',
    '  "compilerOptions": { "strict": true },',
    '  "include": ["src/**/*.ts", "../shared/**/*.ts"],',
    '  "extends": "./tsconfig.base.json",',
    '  "references": [{ "path": "./packages/a", "prepend": false }, { "path": "../outside-lib" }],',
    '  "exclude": ["dist"],',
    '}',
    '',
  ].join('\n')
  const tsconfigBase = '{ "files": ["../shared/types.d.ts", "src/env.d.ts"] }\n'
  const packageTsconfig = '{ "include": ["src", "../../../vendor/**"] }\n'
  const outsideFiles: ProjectFiles = [
    ['outside-lib/tsconfig.json', '{}\n'],
    ['shared/types.d.ts', 'export {}\n'],
  ]
  const tsconfigTreeFiles: ProjectFiles = [
    ['project/src/math.ts', SOURCE_MATH_TS],
    ['project/test/math.test.mjs', [...TEST_MATH_TS.split('\n'), ''].join('\n')],
    ['project/tsconfig.json', tsconfigSource],
    ['project/tsconfig.base.json', tsconfigBase],
    ['project/packages/a/tsconfig.json', packageTsconfig],
  ]
  yield* writeTemplate('sandbox-tsconfig/tree', {
    files: [...outsideFiles, ...tsconfigTreeFiles],
    links: [['node_modules', PACKAGE_MODULES]],
  })
  yield* writeTemplate('sandbox-tsconfig/unparsable', {
    files: [
      ...outsideFiles,
      ...tsconfigTreeFiles.map(([file, content]): readonly [string, string] =>
        file === 'project/tsconfig.json' ? [file, '{ "include": ["../shared/**"\n'] : [file, content]
      ),
    ],
    links: [['node_modules', PACKAGE_MODULES]],
  })

  const compileChecker = new URL('./program-digesting-checker/index.mjs', import.meta.url).href
  const compileSubjectSource = [
    "import { shifted } from './chain.ts'",
    '',
    'export const doubled = (value: number): number => value * 2',
    'export const combined = (value: number): number => doubled(value) + shifted()',
    '',
  ].join('\n')
  const compileChainSource = [
    "import type { Offset } from '../types/transitive.d.ts'",
    '',
    'export const shifted = (): number => (1 as Offset) + 1',
    '',
  ].join('\n')
  const compileTestSource = [
    "import { expect, test } from 'vitest'",
    "import { combined } from '../src/lib/subject.ts'",
    '',
    "test('loads the subject module without exercising it', () => {",
    "  expect(typeof combined).toBe('function')",
    '})',
    '',
  ].join('\n')
  const compileUnrelatedSource = [
    "import { expect, test } from 'vitest'",
    '',
    "test('adds two numbers', () => {",
    '  expect(1 + 1).toBe(2)',
    '})',
    '',
  ].join('\n')
  yield* writeTemplate('compile-error-reuse/base', {
    files: [
      ['package.json', '{ "type": "commonjs" }\n'],
      ['vitest.config.ts', 'export default { test: { testTimeout: 600_000, hookTimeout: 600_000 } }\n'],
      ['tsconfig.json', JSON.stringify({ compilerOptions: { target: 'ES2022' }, include: ['src'] }, null, 2) + '\n'],
      ['src/lib/subject.ts', compileSubjectSource],
      ['src/lib/chain.ts', compileChainSource],
      ['src/types/transitive.d.ts', 'export type Offset = number\n'],
      ['test/sample.test.mjs', compileTestSource],
      ['test/unrelated.test.mjs', compileUnrelatedSource],
      [
        'stryker.config.mjs',
        `export default {
  testRunner: 'vm',
  plugins: [],
  reporters: [],
  checkers: [{ plugin: ${JSON.stringify(compileChecker)} }],
  testFiles: ['test/**/*.mjs'],
  mutate: ['src/lib/subject.ts'],
  coverageAnalysis: 'perTest',
  cleanTempDir: 'always',
  incremental: true,
  incrementalFile: \`${FIXTURE_ROOT_TOKEN}/reports/main.json\`,
}
`,
      ],
    ],
    links: [['node_modules', `${PACKAGE_ROOT}/node_modules`]],
  })

  yield* writeTemplate('progress-stream-file/base', {
    files: [
      ['package.json', '{ "name": "stream-consumer", "type": "module" }\n'],
      ['src/math.ts', SOURCE_MATH_TS],
    ],
  })

  yield* writeTemplate('readmit-subsumed/base', {
    files: [['package.json', '{ "type": "commonjs" }\n']],
    links: [['node_modules', `${PACKAGE_ROOT}/node_modules`]],
  })

  yield* writeTemplate('manifest-target/base', {
    links: [['node_modules/@fx/lib', '../../pkgs/lib']],
  })

  yield* writeTemplate('workspace-package-exports-reuse/base', {
    files: [
      ['package.json', '{ "name": "exports-reuse-app", "type": "module", "private": true }\n'],
      ['src/math.js', 'export const add = (left, right) => left + right\n'],
      ['tools/unrelated.js', 'export const unrelated = 1\n'],
      ['lib/dist/index.js', 'export const double = (value) => value * 2\n'],
      ['lib/dist/index.d.ts', 'export declare const double: (value: number) => number\n'],
    ],
    links: [...entryLinks, ['node_modules/@fixture/lib', '../../lib']],
  })
}).pipe(Effect.orDie)

const planSinceByName = (kind: 'ws' | 'git', files: ProjectFiles): string => `plan-since/${kind}-${filesKeyOf(files)}`

export const planSinceTemplateOf = {
  workspace: (files: ProjectFiles): string => planSinceByName('ws', files),
  git: (files: ProjectFiles): string => planSinceByName('git', files),
}

export const buildTemplates = Effect.gen(function*() {
  yield* writeStaticTemplates
  yield* shardPlanHeadTemplate('shard-plan-head/prepared')
  yield* shardRunVerdictTemplate
  yield* shardMergeTemplate('shard-merge/default', CONFIG_MODULES, 0)
  yield* shardMergeTemplate(
    'shard-merge/breaking',
    `export default {
  testRunner: 'command',
  commandRunner: { command: 'true' },
  mutate: ['src/**/*.js'],
  coverageAnalysis: 'off',
  concurrency: 1,
  reporters: [],
  thresholds: { high: 100, low: 100, break: 100 },
}
`,
    1,
  )
  yield* planSinceTemplates
  yield* differentScopeTemplate
  yield* diffScopeTemplate
}).pipe(Effect.orDie)
