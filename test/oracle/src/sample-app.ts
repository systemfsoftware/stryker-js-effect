import { Effect, FileSystem, Option, Path } from 'effect'

export const SAMPLE_APP_MANIFEST = 'package.json'

export const isSampleAppDirectory = (
  directory: string,
): Effect.Effect<boolean, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const info = yield* Effect.option(fs.stat(directory))
    if (!Option.exists(info, (entry) => entry.type === 'Directory')) {
      return false
    }
    return yield* Effect.orDie(fs.exists(path.join(directory, SAMPLE_APP_MANIFEST)))
  })
