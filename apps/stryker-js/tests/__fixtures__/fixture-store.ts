import { inject } from '@systemfsoftware/vitest'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import { dual } from 'effect/Function'
import * as Hash from 'effect/Hash'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import type { PlatformError } from 'effect/PlatformError'
import * as S from 'effect/Schema'

declare module 'vitest' {
  interface ProvidedContext {
    readonly fixtureRoot: string
  }
}

export class PreparedRunError extends S.TaggedError<PreparedRunError, { readonly brand: unique symbol }>()(
  'PreparedRunError',
  { message: S.String },
) {
}

export const PACKAGE_ROOT = decodeURIComponent(new URL('../../', import.meta.url).pathname).replace(/\/$/, '')

export const PACKAGE_MODULES = decodeURIComponent(new URL('../../node_modules', import.meta.url).pathname)

export const BUILT_CLI = decodeURIComponent(new URL('../../dist/main.mjs', import.meta.url).pathname)

export const RELEASED_CLI = decodeURIComponent(
  new URL('../../node_modules/@systemfsoftware/stryker-js/dist/main.mjs', import.meta.url).pathname,
)

export const FIXTURE_ROOT_TOKEN = '__STRYKER_FIXTURE_ROOT__'

const pathService = Effect.runSync(Effect.provide(Path.Path, Path.layer))

let fixtureRootOverride: string | undefined

export const setFixtureRoot = (root: string): void => {
  fixtureRootOverride = root
}

export type ProjectFiles = ReadonlyArray<readonly [string, string]>

export const filesKeyOf = (files: ProjectFiles): string => (Hash.hash(files) >>> 0).toString(16).padStart(8, '0')

export const fixtureRootPath = (): string => {
  if (fixtureRootOverride !== undefined) return fixtureRootOverride
  const root = inject('fixtureRoot')
  if (root.length === 0) {
    throw new Error('fixtureRoot is unset; start the suite through the vitest global setup')
  }
  return root
}

export const templateRootPath = (): string => pathService.join(fixtureRootPath(), 'templates')

export const templatePath = (name: string): string => pathService.join(templateRootPath(), name)

export const firstRunRootPath = (): string => pathService.join(fixtureRootPath(), 'first-runs')

declare const PreparedRunKeyBrand: unique symbol

export type PreparedRunKey<File extends string = string> = string & {
  readonly [PreparedRunKeyBrand]: File
}

export const preparedRunKeyOf: {
  <Variant extends string>(variant: Variant): <File extends string>(file: File) => PreparedRunKey<File>
  <File extends string, Variant extends string>(file: File, variant: Variant): PreparedRunKey<File>
} = dual(
  2,
  <File extends string, Variant extends string>(file: File, variant: Variant): PreparedRunKey<File> =>
    `${file}--${variant}` as PreparedRunKey<File>,
)

export const firstRunProjectPath = <File extends string>(name: PreparedRunKey<File>): string =>
  pathService.join(firstRunRootPath(), name, 'project')

const firstRunSavedPath = <File extends string>(name: PreparedRunKey<File>): string =>
  pathService.join(firstRunRootPath(), name, 'saved')

export const firstRunMetaPath = <File extends string>(name: PreparedRunKey<File>): string =>
  pathService.join(firstRunRootPath(), name, 'meta.json')

interface CopyRewrite {
  readonly from: string
  readonly to: string
}

const rewriteText = (text: string, templateDir: string, root: string): string =>
  text.replaceAll(templateDir, root).replaceAll(FIXTURE_ROOT_TOKEN, root)

const copyFileWithRewrite = (
  source: string,
  target: string,
  rewrite: CopyRewrite | undefined,
): Effect.Effect<void, never, FileSystem.FileSystem> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    if (rewrite === undefined || rewrite.from === rewrite.to) {
      yield* fs.copyFile(source, target)
      return
    }
    const text = yield* fs.readFileString(source).pipe(Effect.option)
    yield* Option.match(text, {
      onNone: () => fs.copyFile(source, target),
      onSome: (content) => {
        const replaced = rewriteText(content, rewrite.from, rewrite.to)
        return replaced === content ? fs.copyFile(source, target) : fs.writeFileString(target, replaced)
      },
    })
  }).pipe(Effect.orDie)

const copyDirectoryImpl = (
  from: string,
  to: string,
  rewrite?: CopyRewrite,
): Effect.Effect<void, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    yield* fs.makeDirectory(to, { recursive: true })
    const entries = yield* fs.readDirectory(from)
    yield* Effect.forEach(
      entries,
      (entry) =>
        Effect.gen(function*() {
          const source = path.join(from, entry)
          const target = path.join(to, entry)
          const info = yield* fs.lstat(source).pipe(Effect.orDie)
          if (info.type === 'SymbolicLink') {
            const linkTarget = yield* fs.readLink(source).pipe(Effect.orDie)
            yield* fs.symlink(linkTarget, target).pipe(Effect.orDie)
          } else if (info.type === 'Directory') {
            yield* copyDirectoryImpl(source, target, entry === '.git' ? undefined : rewrite)
          } else {
            yield* copyFileWithRewrite(source, target, rewrite)
          }
        }),
      { discard: true },
    )
  }).pipe(Effect.orDie)

export const copyDirectory = Effect.fnUntraced(function*(
  from: string,
  to: string,
  rewrite?: CopyRewrite,
) {
  yield* copyDirectoryImpl(from, to, rewrite)
})

export const copyTemplate = Effect.fnUntraced(function*(
  name: string,
  prefix = `stryker-${name.replaceAll('/', '-')}-`,
) {
  return yield* Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const workRoot = path.join(fixtureRootPath(), 'work')
    yield* fs.makeDirectory(workRoot, { recursive: true })
    const root = yield* fs.realPath(yield* fs.makeTempDirectory({ directory: workRoot, prefix }))
    const from = templatePath(name)
    yield* copyDirectory(from, root, { from, to: root })
    return root
  }).pipe(Effect.orDie)
})

export const copyTemplateInto = Effect.fnUntraced(function*(name: string, target: string) {
  yield* Effect.gen(function*() {
    const from = templatePath(name)
    yield* copyDirectory(from, target, { from, to: target })
  }).pipe(Effect.orDie)
})

export const saveFirstRunProject = <File extends string>(
  name: PreparedRunKey<File>,
): Effect.Effect<void, PlatformError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const saved = firstRunSavedPath(name)
    yield* fs.remove(saved, { recursive: true, force: true })
    yield* copyDirectory(firstRunProjectPath(name), saved)
  })

export const restoreFirstRunProject = <File extends string>(
  name: PreparedRunKey<File>,
): Effect.Effect<string, PlatformError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const project = firstRunProjectPath(name)
    yield* fs.remove(project, { recursive: true, force: true })
    yield* copyDirectory(firstRunSavedPath(name), project)
    return project
  })

export const writeFilesTo = Effect.fnUntraced(function*(root: string, files: ProjectFiles) {
  yield* Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    yield* Effect.forEach(
      files,
      ([file, content]) =>
        Effect.gen(function*() {
          const target = path.join(root, file)
          yield* fs.makeDirectory(path.dirname(target), { recursive: true })
          yield* fs.writeFileString(target, content)
        }),
      { discard: true },
    )
  }).pipe(Effect.orDie)
})

export const writeFileMapTo = Effect.fnUntraced(function*(
  root: string,
  files: Readonly<Record<string, string>>,
) {
  yield* writeFilesTo(root, Object.entries(files))
})

export const replaceInTree = Effect.fnUntraced(function*(root: string, from: string, to: string) {
  yield* Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const walk = (directory: string): Effect.Effect<void, never, FileSystem.FileSystem | Path.Path> =>
      Effect.gen(function*() {
        const entries = yield* fs.readDirectory(directory)
        yield* Effect.forEach(
          entries,
          (entry) =>
            Effect.gen(function*() {
              const target = path.join(directory, entry)
              const info = yield* fs.lstat(target).pipe(Effect.orDie)
              if (info.type === 'SymbolicLink') return
              if (info.type === 'Directory') {
                yield* walk(target)
                return
              }
              const text = yield* fs.readFileString(target).pipe(Effect.option)
              yield* Option.match(text, {
                onNone: () => Effect.void,
                onSome: (content) => {
                  const replaced = content.replaceAll(from, to)
                  return replaced === content ? Effect.void : fs.writeFileString(target, replaced)
                },
              })
            }),
          { discard: true },
        )
      }).pipe(Effect.orDie)
    yield* walk(root)
  }).pipe(Effect.orDie)
})
