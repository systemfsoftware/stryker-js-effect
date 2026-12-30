import { Gherkin, Given, it, makeFeature, Then } from '@systemfsoftware/effect-gherkin-spec'
import * as Arr from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import type { SourceFile } from 'typescript/ast'
import { API, DiagnosticCategory, type Project, type Snapshot } from 'typescript/async'
import { type FileSystemCallbacks, serverFS } from 'typescript/fs'

const Feature = makeFeature({ it })

const normalizeFileName = (fileName: string) => fileName.replace(/\\/g, '/')

const VIRTUAL_DIRECTORY = normalizeFileName(decodeURIComponent(new URL('.', import.meta.url).pathname))
const TSCONFIG_FILE = VIRTUAL_DIRECTORY + 'snapshot-update-pin-tsconfig.json'
const FIRST_FILE = VIRTUAL_DIRECTORY + 'snapshot-update-pin-first.ts'
const SECOND_FILE = VIRTUAL_DIRECTORY + 'snapshot-update-pin-second.ts'

const TSCONFIG_SOURCE = JSON.stringify(
  {
    compilerOptions: { noEmit: true, strict: true, target: 'ES2022' },
    files: [FIRST_FILE, SECOND_FILE],
  },
  null,
  2,
) + '\n'

const FIRST_SOURCE = 'export const first: number = 1\n'
const SECOND_SOURCE = 'export const second: number = 2\n'
const FIRST_EDITED = 'export const first: number = 11\n'
const SECOND_EDITED = 'export const second: number = 22\n'
const FIRST_BROKEN = 'export const first: number = "one"\n'

const projectOf = (snapshot: Snapshot, tsconfigFile: string): Effect.Effect<Project> =>
  Effect.orDie(
    Effect.fromOption(
      Option.fromUndefinedOr(snapshot.getConfiguredProject(tsconfigFile)),
      () => 'tsgo opened no project',
    ),
  )

const sourceFileOf = (
  snapshot: Snapshot,
  tsconfigFile: string,
  fileName: string,
): Effect.Effect<SourceFile> =>
  Effect.orDie(
    Effect.gen(function*() {
      const project = yield* projectOf(snapshot, tsconfigFile)
      const file = yield* Effect.promise(() => project.program.getSourceFile(fileName))
      return yield* Effect.fromOption(Option.fromUndefinedOr(file), () => `tsgo served no source file for ${fileName}`)
    }),
  )

const textOf = (snapshot: Snapshot, tsconfigFile: string, fileName: string): Effect.Effect<string> =>
  Effect.map(sourceFileOf(snapshot, tsconfigFile, fileName), (file) => file.text)

const errorCountOf = (snapshot: Snapshot, tsconfigFile: string, fileName: string): Effect.Effect<number> =>
  Effect.orDie(
    Effect.gen(function*() {
      const project = yield* projectOf(snapshot, tsconfigFile)
      const diagnostics = yield* Effect.promise(() => project.program.getSemanticDiagnostics(fileName))
      return Arr.filter(diagnostics, (diagnostic) => diagnostic.category === DiagnosticCategory.Error).length
    }),
  )

const closeApi = (api: API): Effect.Effect<void> =>
  Effect.tryPromise(() => api.close()).pipe(Effect.timeoutOption('1 second'), Effect.ignore)

const fsOf = (files: Map<string, string>): FileSystemCallbacks => ({
  readFile: (fileName) => files.get(normalizeFileName(fileName)) ?? serverFS.useOS,
  fileExists: (fileName) => files.has(normalizeFileName(fileName)) || serverFS.useOS,
  directoryExists: serverFS.useOS,
  getAccessibleEntries: serverFS.useOS,
  realpath: serverFS.useOS,
  stat: serverFS.useOS,
  writeFile: serverFS.useOS,
  removeFile: serverFS.useOS,
})

const withApi = <A>(
  files: Map<string, string>,
  use: (api: API) => Effect.Effect<A>,
): Effect.Effect<A> =>
  Effect.scoped(
    Effect.acquireRelease(Effect.sync(() => new API({ fs: fsOf(files) })), closeApi).pipe(Effect.flatMap(use)),
  )

const projectFilesOf = (): Map<string, string> =>
  new Map([
    [TSCONFIG_FILE, TSCONFIG_SOURCE],
    [FIRST_FILE, FIRST_SOURCE],
    [SECOND_FILE, SECOND_SOURCE],
  ])

Feature('Pinning the tsgo snapshot-update contract the checker rounds rest on', { timeout: 120_000 })
  .withLayer(Layer.empty)
  .live('real tsgo API servers spawned over an in-memory callback filesystem')
  .body(({ scenario }) => {
    scenario(
      'One snapshot update carries the new text of every changed file',
      Gherkin.Do.pipe(
        Given('a project of two files whose texts both change before a single snapshot update')(
          'observed',
          () => {
            const files = projectFilesOf()
            return withApi(files, (api) =>
              Effect.gen(function*() {
                const opened = yield* Effect.promise(() => api.createSnapshot({ openProjects: [TSCONFIG_FILE] }))
                const beforeFirst = yield* textOf(opened, TSCONFIG_FILE, FIRST_FILE)
                const beforeSecond = yield* textOf(opened, TSCONFIG_FILE, SECOND_FILE)
                files.set(FIRST_FILE, FIRST_EDITED)
                files.set(SECOND_FILE, SECOND_EDITED)
                const updated = yield* Effect.promise(() =>
                  opened.update({
                    openProjects: [TSCONFIG_FILE],
                    fileNotifications: { changed: [FIRST_FILE, SECOND_FILE] },
                  })
                )
                const afterFirst = yield* textOf(updated, TSCONFIG_FILE, FIRST_FILE)
                const afterSecond = yield* textOf(updated, TSCONFIG_FILE, SECOND_FILE)
                return { beforeFirst, beforeSecond, afterFirst, afterSecond }
              }))
          },
        ),
        Then('the second snapshot serves the edited text of both files, not the first file alone')((s, expect) =>
          expect(s.observed).toEqual({
            beforeFirst: FIRST_SOURCE,
            beforeSecond: SECOND_SOURCE,
            afterFirst: FIRST_EDITED,
            afterSecond: SECOND_EDITED,
          })
        ),
      ),
    )

    scenario(
      'A file an update rewrites is re-checked, and its diagnostics follow its text',
      Gherkin.Do.pipe(
        Given('a project whose first file starts valid and is then rewritten broken and valid again')(
          'observed',
          () => {
            const files = projectFilesOf()
            return withApi(files, (api) =>
              Effect.gen(function*() {
                const opened = yield* Effect.promise(() => api.createSnapshot({ openProjects: [TSCONFIG_FILE] }))
                const validErrors = yield* errorCountOf(opened, TSCONFIG_FILE, FIRST_FILE)
                files.set(FIRST_FILE, FIRST_BROKEN)
                const broken = yield* Effect.promise(() =>
                  opened.update({
                    openProjects: [TSCONFIG_FILE],
                    fileNotifications: { changed: [FIRST_FILE] },
                  })
                )
                const brokenErrors = yield* errorCountOf(broken, TSCONFIG_FILE, FIRST_FILE)
                files.set(FIRST_FILE, FIRST_SOURCE)
                const restored = yield* Effect.promise(() =>
                  broken.update({
                    openProjects: [TSCONFIG_FILE],
                    fileNotifications: { changed: [FIRST_FILE] },
                  })
                )
                const restoredErrors = yield* errorCountOf(restored, TSCONFIG_FILE, FIRST_FILE)
                return { validErrors, brokenErrors, restoredErrors }
              }))
          },
        ),
        Then('the file has no error, then an error after the change, then none again after changing back')(
          (s, expect) =>
            expect({
              valid: s.observed.validErrors === 0,
              broken: s.observed.brokenErrors > 0,
              restored: s.observed.restoredErrors === 0,
            }).toEqual({ valid: true, broken: true, restored: true }),
        ),
      ),
    )
  })
