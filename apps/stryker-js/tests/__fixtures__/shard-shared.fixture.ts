import { RunEvent, ShardPlan, ShardPlanDiffScoped } from '@systemfsoftware/stryker-js-cli-contract'
import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import type { PlatformError } from 'effect/PlatformError'
import type * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner'
import * as S from 'effect/Schema'

import { childFailureDetailOf, runBuiltCli } from './child-cli.js'
import {
  copyTemplateInto,
  firstRunProjectPath,
  PreparedRunError,
  preparedRunKeyOf,
  saveFirstRunProject,
} from './fixture-store.js'
import { gitOutput } from './git-repo.fixture.js'
import { decodePlan, encodePlan, singleShardPlanOf } from './shard-cli.fixture.js'

const SHARD_PLAN_HEAD_CURRENT = 'plan.json'
const SHARD_PLAN_HEAD_STALE_DIFF = 'plan-stale.json'
const SHARD_PLAN_HEAD_FULL_STALE = 'plan-full-stale.json'
const SHARD_PLAN_HEAD_OTHER_HEAD = '0'.repeat(40)

const prettyJsonOf = (value: S.Json): Effect.Effect<string, PreparedRunError> =>
  S.encodeEffect(S.fromJsonString(S.Json, { space: 2 }))(value).pipe(
    Effect.mapError((error) => PreparedRunError.make({ message: `failed to encode plan JSON: ${error.message}` })),
  )

const runChecked = (
  root: string,
  args: ReadonlyArray<string>,
  label: string,
  expectedExitCode = 0,
): Effect.Effect<void, PreparedRunError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.gen(function*() {
    const result = yield* runBuiltCli({ root, args })
    if (result.exitCode !== expectedExitCode) {
      return yield* PreparedRunError.make({
        message: `${label} exited ${result.exitCode}, expected ${expectedExitCode}: ${childFailureDetailOf(result)}`,
      })
    }
  })

const decodablePlanOf = (
  planText: string,
  message: string,
): Effect.Effect<ShardPlan, PreparedRunError> =>
  Effect.fromOption(decodePlan(planText), () => PreparedRunError.make({ message }))

export const SHARD_PLAN_HEAD_TEST_FILE = 'shard-plan-head.integration.test.ts' as const
export const SHARD_PLAN_HEAD_KEY = preparedRunKeyOf(SHARD_PLAN_HEAD_TEST_FILE, 'prepared')

const prepareShardPlanHeadAt = (
  root: string,
  head: string,
): Effect.Effect<
  void,
  PreparedRunError | PlatformError,
  FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    yield* runChecked(
      root,
      ['plan', '--target-seconds', '1', '--max-shards', '1', '--out', SHARD_PLAN_HEAD_CURRENT, '--since', head],
      'shard-plan-head plan',
    )
    const planText = yield* fs.readFileString(path.join(root, SHARD_PLAN_HEAD_CURRENT))
    const plan = yield* decodablePlanOf(planText, 'the planner did not write a decodable ShardPlan')
    const single = singleShardPlanOf(plan)
    const scheduled = single.shards.flatMap((shard) => shard.projects.flatMap((entry) => entry.mutants))
    const diffScoped = S.is(ShardPlanDiffScoped)(single.scope)
    if (!(diffScoped && scheduled.length > 0)) {
      return yield* PreparedRunError.make({
        message: `the plan from an uncommitted edit must be diff-scoped and schedule mutants (diff-scoped=${
          String(diffScoped)
        }, scheduled=${scheduled.length})`,
      })
    }
    const staleDiff: ShardPlan = {
      ...single,
      scope: { _tag: 'DiffScoped', base: head, head: SHARD_PLAN_HEAD_OTHER_HEAD, sources: '', files: [] },
    }
    const fullStale: ShardPlan = {
      ...single,
      scope: {
        _tag: 'FullScope',
        base: head,
        head: SHARD_PLAN_HEAD_OTHER_HEAD,
        sources: '',
        files: [],
        reason: '--since main',
      },
    }
    yield* fs.writeFileString(path.join(root, SHARD_PLAN_HEAD_STALE_DIFF), yield* encodePlan(staleDiff))
    yield* fs.writeFileString(path.join(root, SHARD_PLAN_HEAD_FULL_STALE), yield* encodePlan(fullStale))
    yield* fs.writeFileString(
      path.join(root, 'plan-v1.json'),
      yield* prettyJsonOf({ version: 1, targetSeconds: 1, shards: [], matrix: { include: [] } }),
    )
    yield* fs.writeFileString(
      path.join(root, 'plan-v2-no-scope.json'),
      yield* prettyJsonOf({ version: 2, targetSeconds: 1, shards: [], matrix: { include: [] } }),
    )
    yield* fs.writeFileString(
      path.join(root, 'plan-v2-no-head.json'),
      yield* prettyJsonOf({
        version: 2,
        scope: { _tag: 'DiffScoped', base: 'a'.repeat(40) },
        targetSeconds: 1,
        shards: [],
        matrix: { include: [] },
      }),
    )
  })

export const bakeShardPlanHead = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const root = firstRunProjectPath(SHARD_PLAN_HEAD_KEY)
  yield* fs.remove(root, { recursive: true, force: true })
  yield* copyTemplateInto('shard-plan-head/prepared', root)
  const head = yield* Effect.scoped(gitOutput(root, ['rev-parse', 'HEAD']))
  yield* prepareShardPlanHeadAt(root, head)
  yield* saveFirstRunProject(SHARD_PLAN_HEAD_KEY)
})

export const SHARD_RUN_VERDICT_TEST_FILE = 'shard-run-verdict.integration.test.ts' as const
export const SHARD_RUN_VERDICT_KEY = preparedRunKeyOf(SHARD_RUN_VERDICT_TEST_FILE, 'prepared')

const prepareShardRunVerdictAt = (
  root: string,
): Effect.Effect<
  void,
  PreparedRunError | PlatformError,
  FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    yield* runChecked(
      root,
      ['plan', '--target-seconds', '1', '--projects', 'first,second', '--out', 'plan.json'],
      'shard-run-verdict plan',
    )
    const planText = yield* fs.readFileString(path.join(root, 'plan.json'))
    const plan = yield* decodablePlanOf(planText, 'the planner did not write a decodable ShardPlan')
    yield* fs.writeFileString(path.join(root, 'plan-single.json'), yield* encodePlan(singleShardPlanOf(plan)))
  })

export const bakeShardRunVerdict = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const root = firstRunProjectPath(SHARD_RUN_VERDICT_KEY)
  yield* fs.remove(root, { recursive: true, force: true })
  yield* copyTemplateInto('shard-run-verdict/prepared', root)
  yield* prepareShardRunVerdictAt(root)
  yield* saveFirstRunProject(SHARD_RUN_VERDICT_KEY)
})

export const SHARD_MERGE_TEST_FILE = 'shard-merge.integration.test.ts' as const
export const SHARD_MERGE_DEFAULT_KEY = preparedRunKeyOf(SHARD_MERGE_TEST_FILE, 'default')

const decodeTested = S.decodeUnknownOption(S.fromJsonString(RunEvent.RunMutantTested))

const prepareShardMergeAt = (
  project: string,
  template: 'default' | 'breaking',
  expectedExitCode: number,
): Effect.Effect<
  void,
  PreparedRunError | PlatformError,
  FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    yield* copyTemplateInto(`shard-merge/${template}`, project)
    yield* runChecked(project, ['run'], `shard merge ${template} unsharded run`, expectedExitCode)
    const stream = yield* fs.readFileString(path.join(project, 'reports', 'mutation-stream.jsonl'))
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
    yield* fs.writeFileString(path.join(project, 'plan.json'), yield* encodePlan(plan))
  })

export const prepareBreakingShardMergeProject = (
  project: string,
): Effect.Effect<
  void,
  PreparedRunError | PlatformError,
  FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> => prepareShardMergeAt(project, 'breaking', 1)

export const bakeShardMergeDefault = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const root = firstRunProjectPath(SHARD_MERGE_DEFAULT_KEY)
  yield* fs.remove(root, { recursive: true, force: true })
  yield* prepareShardMergeAt(root, 'default', 0)
  yield* saveFirstRunProject(SHARD_MERGE_DEFAULT_KEY)
})
