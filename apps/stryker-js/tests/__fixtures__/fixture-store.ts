import { inject } from '@systemfsoftware/vitest'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'

declare module 'vitest' {
  interface ProvidedContext {
    readonly fixtureRoot: string
  }
}

export const PACKAGE_ROOT = decodeURIComponent(new URL('../../', import.meta.url).pathname).replace(/\/$/, '')

export const PACKAGE_MODULES = decodeURIComponent(new URL('../../node_modules', import.meta.url).pathname)

export const BUILT_CLI = decodeURIComponent(new URL('../../dist/main.mjs', import.meta.url).pathname)

export const RELEASED_CLI = decodeURIComponent(
  new URL('../../node_modules/@systemfsoftware/stryker-js/dist/main.mjs', import.meta.url).pathname,
)

export const FIXTURE_ROOT_TOKEN = '__STRYKER_FIXTURE_ROOT__'

let fixtureRootOverride: string | undefined

export const setFixtureRoot = (root: string): void => {
  fixtureRootOverride = root
}

export type ProjectFiles = ReadonlyArray<readonly [string, string]>

export const filesKeyOf = (files: ProjectFiles): string => {
  let hash = 0x811c9dc5
  const mix = (text: string): void => {
    for (let index = 0; index < text.length; index += 1) {
      hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193) >>> 0
    }
  }
  for (const [file, content] of files) {
    mix(file)
    mix('\0')
    mix(content)
    mix('\0')
  }
  return hash.toString(16).padStart(8, '0')
}

export const fixtureRootPath = (): string => {
  if (fixtureRootOverride !== undefined) return fixtureRootOverride
  const root = inject('fixtureRoot')
  if (root.length === 0) {
    throw new Error('fixtureRoot is unset; start the suite through the vitest global setup')
  }
  return root
}

export const templateRootPath = (): string => {
  const path = globalThis.process.getBuiltinModule('node:path')
  return path.join(fixtureRootPath(), 'templates')
}

export const templatePath = (name: string): string => {
  const path = globalThis.process.getBuiltinModule('node:path')
  return path.join(templateRootPath(), name)
}

export const firstRunRootPath = (): string => {
  const path = globalThis.process.getBuiltinModule('node:path')
  return path.join(fixtureRootPath(), 'first-runs')
}

export const firstRunProjectPath = (name: string): string => {
  const path = globalThis.process.getBuiltinModule('node:path')
  return path.join(firstRunRootPath(), name, 'project')
}

export const firstRunMetaPath = (name: string): string => {
  const path = globalThis.process.getBuiltinModule('node:path')
  return path.join(firstRunRootPath(), name, 'meta.json')
}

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
            yield* copyDirectoryImpl(source, target, rewrite)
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

export const copySavedDirectory = Effect.fnUntraced(function*(from: string, to: string) {
  yield* copyDirectory(from, to, { from, to })
})

export const copyFirstRunProject = Effect.fnUntraced(function*(name: string) {
  return yield* Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const workRoot = path.join(fixtureRootPath(), 'work')
    yield* fs.makeDirectory(workRoot, { recursive: true })
    const root = yield* fs.realPath(
      yield* fs.makeTempDirectory({ directory: workRoot, prefix: `stryker-first-${name}-` }),
    )
    yield* copySavedDirectory(firstRunProjectPath(name), root)
    return root
  }).pipe(Effect.orDie)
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
