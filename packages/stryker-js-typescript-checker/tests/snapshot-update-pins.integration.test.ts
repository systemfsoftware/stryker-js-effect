import { NodeFileSystem, NodePath } from '@effect/platform-node'
import { Gherkin, Given, it, makeFeature, Then } from '@systemfsoftware/effect-gherkin-spec'
import * as Arr from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import type * as Scope from 'effect/Scope'
import type { SourceFile } from 'typescript/ast'
import { API, DiagnosticCategory, type Project, type Snapshot } from 'typescript/async'

const Feature = makeFeature({ it })

const FILE_AND_PATH = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)

const TSCONFIG_FILE = 'tsconfig.json'
const FIRST_FILE = 'first.ts'
const SECOND_FILE = 'second.ts'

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

interface ProjectFiles {
  readonly directory: string
  readonly tsconfigFile: string
  readonly firstFile: string
  readonly secondFile: string
  readonly writeFile: (fileName: string, content: string) => Effect.Effect<void, never, never>
}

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

const withApi = <A>(
  directory: string,
  use: (api: API) => Effect.Effect<A>,
): Effect.Effect<A, never, Scope.Scope> =>
  Effect.acquireRelease(Effect.sync(() => new API({ cwd: directory })), closeApi).pipe(Effect.flatMap(use))

const withProject = <A>(
  use: (project: ProjectFiles) => Effect.Effect<A, never, Scope.Scope>,
): Effect.Effect<A, never, Scope.Scope> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const directory = yield* fs.makeTempDirectory({ prefix: 'stryker-snapshot-update-' })
    const tsconfigFile = path.join(directory, TSCONFIG_FILE)
    const firstFile = path.join(directory, FIRST_FILE)
    const secondFile = path.join(directory, SECOND_FILE)
    const initialFiles = [
      [tsconfigFile, TSCONFIG_SOURCE],
      [firstFile, FIRST_SOURCE],
      [secondFile, SECOND_SOURCE],
    ] as const
    yield* Effect.forEach(
      initialFiles,
      ([fileName, content]) => fs.writeFileString(fileName, content),
      { discard: true },
    )
    const project: ProjectFiles = {
      directory,
      tsconfigFile,
      firstFile,
      secondFile,
      writeFile: (fileName, content) => fs.writeFileString(path.join(directory, fileName), content).pipe(Effect.orDie),
    }
    return yield* use(project).pipe(
      Effect.ensuring(fs.remove(directory, { recursive: true, force: true }).pipe(Effect.ignore)),
    )
  }).pipe(Effect.orDie, Effect.provide(FILE_AND_PATH))

Feature('Pinning the tsgo snapshot-update contract the checker rounds rest on', { timeout: 120_000 })
  .withLayer(FILE_AND_PATH)
  .live('real tsgo API servers spawned over real files in a temporary directory')
  .body(({ scenario }) => {
    scenario(
      'One snapshot update carries the new text of every changed file',
      Gherkin.Do.pipe(
        Given('a project of two files whose texts both change before a single snapshot update')(
          'observed',
          () =>
            withProject((project) =>
              withApi(project.directory, (api) =>
                Effect.gen(function*() {
                  const opened = yield* Effect.promise(() =>
                    api.createSnapshot({ openProjects: [project.tsconfigFile] })
                  )
                  const beforeFirst = yield* textOf(opened, project.tsconfigFile, project.firstFile)
                  const beforeSecond = yield* textOf(opened, project.tsconfigFile, project.secondFile)
                  yield* project.writeFile(FIRST_FILE, FIRST_EDITED)
                  yield* project.writeFile(SECOND_FILE, SECOND_EDITED)
                  const updated = yield* Effect.promise(() =>
                    opened.update({
                      openProjects: [project.tsconfigFile],
                      fileNotifications: { changed: [project.firstFile, project.secondFile] },
                    })
                  )
                  const afterFirst = yield* textOf(updated, project.tsconfigFile, project.firstFile)
                  const afterSecond = yield* textOf(updated, project.tsconfigFile, project.secondFile)
                  return { beforeFirst, beforeSecond, afterFirst, afterSecond }
                }))
            ),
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
          () =>
            withProject((project) =>
              withApi(project.directory, (api) =>
                Effect.gen(function*() {
                  const opened = yield* Effect.promise(() =>
                    api.createSnapshot({ openProjects: [project.tsconfigFile] })
                  )
                  const validErrors = yield* errorCountOf(opened, project.tsconfigFile, project.firstFile)
                  yield* project.writeFile(FIRST_FILE, FIRST_BROKEN)
                  const broken = yield* Effect.promise(() =>
                    opened.update({
                      openProjects: [project.tsconfigFile],
                      fileNotifications: { changed: [project.firstFile] },
                    })
                  )
                  const brokenErrors = yield* errorCountOf(broken, project.tsconfigFile, project.firstFile)
                  yield* project.writeFile(FIRST_FILE, FIRST_SOURCE)
                  const restored = yield* Effect.promise(() =>
                    broken.update({
                      openProjects: [project.tsconfigFile],
                      fileNotifications: { changed: [project.firstFile] },
                    })
                  )
                  const restoredErrors = yield* errorCountOf(restored, project.tsconfigFile, project.firstFile)
                  return { validErrors, brokenErrors, restoredErrors }
                }))
            ),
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
