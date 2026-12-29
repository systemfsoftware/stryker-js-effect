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
    // Worker Unix sockets live under TMPDIR and Linux caps a socket path at 108 bytes.
    const runRoot = path.join(
      tmpdir(),
      `sji-${(yield* random.uuidV4()).replaceAll('-', '').slice(0, 8)}`,
    )
    const workspaceDirectory = path.join(runRoot, fixtureId)
    const homeDirectory = path.join(runRoot, 'h')
    const tmpDirectory = path.join(runRoot, 't')
    const coverageDirectory = path.join(runRoot, 'c')
    const acquire = Effect.gen(function*() {
      yield* fs.makeDirectory(runRoot, { recursive: true })
      yield* fs.makeDirectory(homeDirectory)
      yield* fs.makeDirectory(tmpDirectory)
      yield* fs.makeDirectory(coverageDirectory)
      yield* fs.copy(entryDir, workspaceDirectory)
      return makeRunWorkspace(workspaceDirectory, homeDirectory, tmpDirectory, coverageDirectory)
    })
    return yield* Effect.acquireRelease(acquire, (workspace) =>
      fs.remove(path.dirname(workspace.directory), { recursive: true, force: true }).pipe(Effect.ignore))
  })
