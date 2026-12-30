import { SpanTaxonomy } from '@systemfsoftware/stryker-js-cli-contract'
import * as Effect from 'effect/Effect'
import type * as FileSystem from 'effect/FileSystem'
import type * as Path from 'effect/Path'
import type { PlatformError } from 'effect/PlatformError'

export interface AtomicWritePorts {
  readonly fs: FileSystem.FileSystem
  readonly path: Path.Path
}

export const writeFileAtomic = Effect.fn(SpanTaxonomy.Spans.mutationReportingWriteAtomic.name)(function*(
  ports: AtomicWritePorts,
  file: string,
  content: string,
): Effect.fn.Return<void, PlatformError> {
  const directory = ports.path.dirname(file)
  yield* ports.fs.makeDirectory(directory, { recursive: true })
  yield* Effect.scoped(Effect.gen(function*() {
    const temp = yield* ports.fs.makeTempFileScoped({
      directory,
      prefix: `${ports.path.basename(file)}.`,
      suffix: '.tmp',
    })
    yield* ports.fs.writeFileString(temp, content)
    yield* ports.fs.rename(temp, file)
  }))
})
