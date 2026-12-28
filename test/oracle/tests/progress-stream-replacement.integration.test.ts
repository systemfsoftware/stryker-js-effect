import { NodeFileSystem, NodePath } from '@effect/platform-node'
import { Gherkin, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Engine, RunEvent } from '@systemfsoftware/stryker-js'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Path from 'effect/Path'
import * as Ref from 'effect/Ref'
import * as Stdio from 'effect/Stdio'
import * as Stream from 'effect/Stream'

const Feature = makeFeature({ it })

const hostPathService = Effect.runSync(Effect.provide(Path.Path, NodePath.layer))
const windowsSeparatorPathLayer = Layer.succeed(Path.Path)(
  Path.make({ ...hostPathService, sep: '\\' }),
)

const recordingFileSystemLayer = (
  openedFlags: Ref.Ref<ReadonlyArray<string | undefined>>,
): Layer.Layer<FileSystem.FileSystem> =>
  Layer.effect(
    FileSystem.FileSystem,
    Effect.map(
      FileSystem.FileSystem,
      (fs) =>
        FileSystem.FileSystem.of({
          ...fs,
          open: (path, options) =>
            Ref.update(openedFlags, (seen) => [...seen, options?.flag ?? 'r']).pipe(
              Effect.andThen(fs.open(path, options)),
            ),
        }),
    ),
  ).pipe(Layer.provide(NodeFileSystem.layer))

Feature('Progress stream replacement')
  .withLayer(Layer.empty)
  .live('the progress stream drains through the real file system')
  .body(({ scenario }) => {
    scenario(
      'A second drain replaces a longer progress stream from byte zero',
      Gherkin.Do.pipe(
        When('two runs write the same stream file')('text', () =>
          Effect.scoped(Effect.gen(function*() {
            const fs = yield* FileSystem.FileSystem
            const path = yield* Path.Path
            const directory = yield* fs.makeTempDirectoryScoped()
            const file = path.join(directory, 'stream.jsonl')
            const drain = yield* RunEvent.RunEventDrain
            yield* drain.setProgressStreamFile(file)
            const first = '{"_tag":"stream","schemaVersion":"10.0","runId":"first"}\ntail\n'
            yield* drain.drainFramed(Stream.succeed(first), false)
            const created = yield* fs.readFileString(file)
            yield* drain.drainFramed(Stream.succeed('second\n'), false)
            return { created: created === first, replaced: yield* fs.readFileString(file) }
          })).pipe(
            Effect.provide(RunEvent.RunEventDrain.layerFile.pipe(Layer.provideMerge(Engine.nodePlatformLayer))),
            Effect.orDie,
          )),
        Then('only the second run remains')((s, expect) =>
          expect(s.text).toEqual({ created: true, replaced: 'second\n' })
        ),
      ),
    )

    scenario(
      'A second drain replaces a longer progress stream from byte zero through the Windows open path',
      Gherkin.Do.pipe(
        When('two runs write the same stream file under a Windows path separator')(
          'text',
          () =>
            Effect.gen(function*() {
              const openedFlags = yield* Ref.make<ReadonlyArray<string | undefined>>([])
              const platform = Layer.mergeAll(
                recordingFileSystemLayer(openedFlags),
                Stdio.layerTest({}),
                windowsSeparatorPathLayer,
              )
              return yield* Effect.scoped(Effect.gen(function*() {
                const fs = yield* FileSystem.FileSystem
                const path = yield* Path.Path
                const directory = yield* fs.makeTempDirectoryScoped()
                const file = path.join(directory, 'stream.jsonl')
                const drain = yield* RunEvent.RunEventDrain
                yield* drain.setProgressStreamFile(file)
                const first = '{"_tag":"stream","schemaVersion":"10.0","runId":"first"}\ntail\n'
                yield* drain.drainFramed(Stream.succeed(first), false)
                const created = yield* fs.readFileString(file)
                yield* drain.drainFramed(Stream.succeed('second\n'), false)
                return {
                  created: created === first,
                  replaced: yield* fs.readFileString(file),
                  openedFlags: yield* Ref.get(openedFlags),
                }
              })).pipe(
                Effect.provide(RunEvent.RunEventDrain.layerFile.pipe(Layer.provideMerge(platform))),
                Effect.orDie,
              )
            }),
        ),
        Then('only the second run remains and Windows opens an existing file with r+ and a new file with wx+')((
          s,
          expect,
        ) =>
          expect(s.text).toEqual({
            created: true,
            replaced: 'second\n',
            openedFlags: ['r+', 'wx+', 'r+'],
          })
        ),
      ),
    )
  })
