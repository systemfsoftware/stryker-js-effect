import { Effect, FileSystem, Option, Path } from 'effect'
import type { PlatformError } from 'effect/PlatformError'

export const SAMPLE_APP_MANIFEST = 'package.json'

export const isSampleAppDirectory = (
  directory: string,
): Effect.Effect<boolean, PlatformError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const info = yield* Effect.option(fs.stat(directory))
    if (!Option.exists(info, (entry) => entry.type === 'Directory')) {
      return false
    }
    return yield* fs.exists(path.join(directory, SAMPLE_APP_MANIFEST))
  })
