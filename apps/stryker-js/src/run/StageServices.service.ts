import * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Path from 'effect/Path'
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner'
import * as Scope from 'effect/Scope'
import * as Stdio from 'effect/Stdio'

import { GitDiff } from '../modules/files.js'
import { ProjectFiles } from '../modules/files.js'
import { SourceParser } from '../modules/files.js'
import { MutationReporting } from '../modules/reporting.js'
import { Reporter } from '../modules/reporting.js'
import { RunEvents, WorkerReports } from '../modules/reporting.js'
import { PhaseClock } from '../modules/reporting.js'
import { EmptyDirectory } from '../modules/sandbox.js'
import { IdGenerator } from '../modules/workers.js'
import { WorkerLauncher } from '../modules/workers.js'
import { RunEnvironment } from './RunEnvironment.service.js'

export type StageServices =
  | ChildProcessSpawner.ChildProcessSpawner
  | EmptyDirectory
  | FileSystem.FileSystem
  | GitDiff
  | IdGenerator
  | MutationReporting
  | Path.Path
  | PhaseClock
  | ProjectFiles
  | SourceParser
  | Reporter
  | RunEnvironment
  | RunEvents
  | WorkerReports
  | Scope.Scope
  | Stdio.Stdio
  | WorkerLauncher

export type EnginePorts =
  | ChildProcessSpawner.ChildProcessSpawner
  | EmptyDirectory
  | FileSystem.FileSystem
  | GitDiff
  | Path.Path
  | SourceParser
  | Stdio.Stdio
  | WorkerLauncher
export type RunStageServices =
  | ProjectFiles
  | Reporter
  | RunEnvironment
  | RunEvents
  | WorkerReports
  | IdGenerator
  | MutationReporting
  | PhaseClock
  | Scope.Scope

export type WiredRunLayer = Layer.Layer<RunStageServices | EnginePorts, never, never>
