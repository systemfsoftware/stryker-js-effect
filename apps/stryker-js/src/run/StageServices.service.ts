import type * as Digest from 'effect/crypto/Digest'
import type * as SecureRandom from 'effect/crypto/SecureRandom'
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
import { ReporterService } from '../modules/reporting.js'
import { RunEvents, WorkerReports } from '../modules/reporting.js'
import { PhaseClock } from '../modules/reporting.js'
import { EmptyDirectory } from '../modules/sandbox.js'
import { IdGenerator } from '../modules/workers.js'
import { WorkerLauncher } from '../modules/workers.js'
import { NodeHost } from '../node-host.service.js'
import { RunEnvironment } from './RunEnvironment.service.js'

export type StageServices =
  | ChildProcessSpawner.ChildProcessSpawner
  | Digest.Digest
  | EmptyDirectory
  | FileSystem.FileSystem
  | GitDiff
  | IdGenerator
  | MutationReporting
  | NodeHost
  | Path.Path
  | PhaseClock
  | ProjectFiles
  | SourceParser
  | ReporterService
  | RunEnvironment
  | RunEvents
  | SecureRandom.SecureRandom
  | WorkerReports
  | Scope.Scope
  | Stdio.Stdio
  | WorkerLauncher

export type EnginePorts =
  | ChildProcessSpawner.ChildProcessSpawner
  | Digest.Digest
  | EmptyDirectory
  | FileSystem.FileSystem
  | GitDiff
  | NodeHost
  | Path.Path
  | SecureRandom.SecureRandom
  | SourceParser
  | Stdio.Stdio
  | WorkerLauncher
export type RunStageServices =
  | ProjectFiles
  | ReporterService
  | RunEnvironment
  | RunEvents
  | WorkerReports
  | IdGenerator
  | MutationReporting
  | PhaseClock
  | Scope.Scope

export type WiredRunLayer = Layer.Layer<RunStageServices | EnginePorts, never, never>
