import { tmpdir } from 'node:os'

import * as SecureRandom from 'effect/crypto/SecureRandom'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Path from 'effect/Path'
import type * as Scope from 'effect/Scope'

import type { HarnessError } from '../fixtures/harness-failure.schema.js'
import { makeRunWorkspace, type RunWorkspace } from './run-workspace.js'

export const cloneFixtureWorkspace = (
  entryDir: string,
  fixtureId: string,
): Effect.Effect<
  RunWorkspace,
  HarnessError,
  FileSystem.FileSystem | Path.Path | SecureRandom.SecureRandom | Scope.Scope
> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const random = yield* SecureRandom.SecureRandom
    const runRoot = path.join(tmpdir(), 'stryker-integration-runs', yield* random.uuidV4())
    const workspaceDirectory = path.join(runRoot, fixtureId)
    const acquire = Effect.gen(function*() {
      yield* fs.makeDirectory(path.dirname(workspaceDirectory), { recursive: true })
      yield* fs.copy(entryDir, workspaceDirectory)
      return makeRunWorkspace(workspaceDirectory)
    })
    return yield* Effect.acquireRelease(acquire, (workspace) =>
      fs.remove(path.dirname(workspace.directory), { recursive: true, force: true }).pipe(Effect.ignore))
  })
