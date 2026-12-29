import { RunEvent } from '@systemfsoftware/stryker-js-cli-contract'
import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import { Tool, Toolkit } from 'effect/ai'
import * as Digest from 'effect/crypto/Digest'
import * as SecureRandom from 'effect/crypto/SecureRandom'
import * as FileSystem from 'effect/FileSystem'
import * as Path from 'effect/Path'
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner'
import * as S from 'effect/Schema'
import * as Stdio from 'effect/Stdio'

import { FeedbackUnusable } from '../modules/feedback.js'
import { GitDiff } from '../modules/files.js'
import { SourceParser } from '../modules/files.js'
import { SurvivorRef } from '../modules/reporting.js'
import { EmptyDirectory } from '../modules/sandbox.js'
import { WorkerLauncher } from '../modules/workers.js'
import { NodeHost } from '../node-host.service.js'
import { MutantDetail, RerunMutantFailure, ShowMutantFailure } from './mcp-tools.schema.js'

const reportDependencies = [FileSystem.FileSystem, Path.Path]

const engineDependencies = [
  FileSystem.FileSystem,
  Path.Path,
  Stdio.Stdio,
  ChildProcessSpawner.ChildProcessSpawner,
  Digest.Digest,
  EmptyDirectory,
  GitDiff,
  NodeHost,
  SecureRandom.SecureRandom,
  SourceParser,
  WorkerLauncher,
]

export const ListSurvivors = Tool.make('list_survivors', {
  description:
    'List the surfaced survivors of the finished mutation report, capped exactly as the CLI caps them: at most one per line and seven per file.',
  success: S.Array(SurvivorRef),
  failure: FeedbackUnusable,
  dependencies: reportDependencies,
})

export const ShowMutant = Tool.make('show_mutant', {
  description:
    "Show one mutant's status, covering tests, killing test, reproducer command, and diff against the finished mutation report.",
  parameters: S.Struct({ id: Mutant.MutantId }),
  success: MutantDetail,
  failure: ShowMutantFailure,
  dependencies: reportDependencies,
})

export const RerunMutant = Tool.make('rerun_mutant', {
  description:
    'Re-run one mutant by id through the run pipeline, restricted to that mutant, and report its fresh status, covering tests, killing test, and reproducer.',
  parameters: S.Struct({ id: Mutant.MutantId }),
  success: MutantDetail,
  failure: RerunMutantFailure,
  dependencies: engineDependencies,
})

export const ReportUsefulness = Tool.make('report_usefulness', {
  description:
    'Record a useful or not-useful judgment for one surfaced survivor. The judgment is appended to reports/mutation/feedback.jsonl as a `feedback` stream line.',
  parameters: S.Struct({
    id: Mutant.MutantId,
    judgment: RunEvent.FeedbackJudgment,
    reason: S.String.pipe(S.NullOr, S.optional),
  }),
  success: RunEvent.FeedbackReported,
  failure: FeedbackUnusable,
  dependencies: reportDependencies,
})

export const mcpToolkit = Toolkit.make(ListSurvivors, ShowMutant, RerunMutant, ReportUsefulness)
