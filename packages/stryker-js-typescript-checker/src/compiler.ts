import * as Arr from 'effect/Array'
import * as Boolean from 'effect/Boolean'
import * as Effect from 'effect/Effect'
import type * as FileSystem from 'effect/FileSystem'
import { dual } from 'effect/Function'
import * as Option from 'effect/Option'
import type * as Path from 'effect/Path'
import * as S from 'effect/Schema'
import { API } from 'typescript/async'
import type { FileSystemCallbacks } from 'typescript/fs'

import { type CompilerName, CompilerUnavailableError, PackageManifest } from './Compiler.schema.js'

export interface CompilerApi {
  readonly name: CompilerName
  readonly createAPI: (fs?: FileSystemCallbacks) => API
}

export interface Compiler extends CompilerApi {
  readonly version: string
  readonly emitCliPath: string
}

const installCommandOf = (name: CompilerName): string =>
  name === 'tsrs' ? 'pnpm add -D tsrs@7.1.0' : 'pnpm add -D typescript@^7.1.2'

const unavailable = <A = unknown>(name: CompilerName, cause: A, install: boolean): CompilerUnavailableError =>
  CompilerUnavailableError.make({
    compiler: name,
    cause,
    installCommand: install ? installCommandOf(name) : undefined,
  })

export const typeScriptCompiler: CompilerApi = {
  name: 'typescript',
  createAPI: (fs) => new API(fs === undefined ? {} : { fs }),
}

const resolvePackageJsonPath = (
  name: CompilerName,
  pathService: Path.Path,
): Effect.Effect<string, CompilerUnavailableError> =>
  Effect.try({
    try: () => import.meta.resolve(`${name}/package.json`),
    catch: (cause) => unavailable(name, cause, true),
  }).pipe(
    Effect.flatMap((resolved) =>
      Effect.try({
        try: () => new URL(resolved),
        catch: (cause) => unavailable(name, cause, false),
      }).pipe(
        Effect.flatMap((url) =>
          pathService.fromFileUrl(url).pipe(Effect.mapError((cause) => unavailable(name, cause, false)))
        ),
      )
    ),
  )

const realPathOrSelfOf = (
  name: CompilerName,
  host: FileSystem.FileSystem,
  fileName: string,
): Effect.Effect<string, CompilerUnavailableError> =>
  host.exists(fileName).pipe(
    Effect.mapError((cause) => unavailable(name, cause, false)),
    Effect.flatMap((present) =>
      Boolean.match(present, {
        onTrue: () => host.realPath(fileName).pipe(Effect.mapError((cause) => unavailable(name, cause, false))),
        onFalse: () => Effect.succeed(fileName),
      })
    ),
  )

const readManifest = (
  name: CompilerName,
  packageJsonPath: string,
  host: FileSystem.FileSystem,
): Effect.Effect<PackageManifest, CompilerUnavailableError> =>
  host.readFileString(packageJsonPath).pipe(
    Effect.mapError((cause) => unavailable(name, cause, false)),
    Effect.flatMap((text) =>
      S.decodeEffect(S.fromJsonString(PackageManifest))(text).pipe(
        Effect.mapError((cause) => unavailable(name, cause, false)),
      )
    ),
  )

const statIfPresentOf = (
  name: CompilerName,
  host: FileSystem.FileSystem,
  fileName: string,
): Effect.Effect<Option.Option<FileSystem.File.Info>, CompilerUnavailableError> =>
  host.exists(fileName).pipe(
    Effect.mapError((cause) => unavailable(name, cause, false)),
    Effect.flatMap((present) =>
      Boolean.match(present, {
        onTrue: () =>
          host.stat(fileName).pipe(
            Effect.asSome,
            Effect.mapError((cause) => unavailable(name, cause, false)),
          ),
        onFalse: () => Effect.succeedNone,
      })
    ),
  )

const firstExistingFileOf = (
  host: FileSystem.FileSystem,
  candidates: ReadonlyArray<string>,
): Effect.Effect<Option.Option<string>, CompilerUnavailableError> =>
  Option.match(Arr.head(candidates), {
    onNone: () => Effect.succeedNone,
    onSome: (candidate) =>
      Effect.flatMap(statIfPresentOf('tsrs', host, candidate), (found) =>
        Option.match(found, {
          onNone: () => firstExistingFileOf(host, Arr.drop(candidates, 1)),
          onSome: (info) =>
            Boolean.match(info.type === 'File', {
              onTrue: () => Effect.succeedSome(candidate),
              onFalse: () => firstExistingFileOf(host, Arr.drop(candidates, 1)),
            }),
        })),
  })

const ancestorDirectoriesOf = (pathService: Path.Path, from: string): ReadonlyArray<string> => {
  const directories: Array<string> = [from]
  let current = from
  let parent = pathService.dirname(current)
  while (parent !== current) {
    directories.push(parent)
    current = parent
    parent = pathService.dirname(current)
  }
  return directories
}

const dependencyPackageJsonCandidatesOf = (
  pathService: Path.Path,
  tsrsPackageJsonPath: string,
  dependency: string,
): ReadonlyArray<string> =>
  Arr.map(
    ancestorDirectoriesOf(pathService, pathService.dirname(tsrsPackageJsonPath)),
    (directory) => pathService.join(directory, 'node_modules', dependency, 'package.json'),
  )

const platformPackageNamesOf = (manifest: PackageManifest): ReadonlyArray<string> => {
  const prefix = `@tsrs/${globalThis.process.platform}-${globalThis.process.arch}`
  return Arr.filter(
    Object.keys(manifest.optionalDependencies ?? {}),
    (name) => name === prefix || name.startsWith(`${prefix}-`),
  )
}

const binaryNameOf = (): string => globalThis.process.platform === 'win32' ? 'tsrs.exe' : 'tsrs'

const notInstalledErrorOf = (missing: ReadonlyArray<string>): CompilerUnavailableError => {
  const names = missing.map((name) => `'${name}'`).join(', ')
  return unavailable(
    'tsrs',
    new Error(
      missing.length === 1
        ? `tsrs lists native package ${names} for this platform, but it is not installed`
        : `tsrs lists native packages ${names} for this platform, but none are installed`,
    ),
    true,
  )
}

const tsrsBinaryOf = (
  host: FileSystem.FileSystem,
  pathService: Path.Path,
  tsrsPackageJsonPath: string,
  dependencies: ReadonlyArray<string>,
  missing: ReadonlyArray<string> = [],
): Effect.Effect<string, CompilerUnavailableError> =>
  Option.match(Arr.head(dependencies), {
    onNone: () =>
      Option.match(Arr.head(missing), {
        onNone: () =>
          Effect.fail(unavailable('tsrs', new Error('tsrs lists no native package for this platform'), false)),
        onSome: () => Effect.fail(notInstalledErrorOf(missing)),
      }),
    onSome: (dependency) =>
      Effect.flatMap(
        firstExistingFileOf(host, dependencyPackageJsonCandidatesOf(pathService, tsrsPackageJsonPath, dependency)),
        (packageJsonPath) =>
          Option.match(packageJsonPath, {
            onNone: () =>
              tsrsBinaryOf(host, pathService, tsrsPackageJsonPath, Arr.drop(dependencies, 1), [
                ...missing,
                dependency,
              ]),
            onSome: (found) => {
              const binaryPath = pathService.join(pathService.dirname(found), binaryNameOf())
              return Effect.flatMap(statIfPresentOf('tsrs', host, binaryPath), (info) =>
                Option.match(info, {
                  onNone: () =>
                    Effect.fail(unavailable('tsrs', new Error(`native binary '${binaryPath}' is missing`), true)),
                  onSome: (present) =>
                    Boolean.match(present.type === 'File', {
                      onTrue: () => Effect.succeed(binaryPath),
                      onFalse: () =>
                        Effect.fail(unavailable('tsrs', new Error(`'${binaryPath}' is not a file`), false)),
                    }),
                }))
            },
          }),
      ),
  })

const createAPIWith = (binaryPath: string) => (fs?: FileSystemCallbacks): API =>
  new API(fs === undefined ? { tsserverPath: binaryPath } : { fs, tsserverPath: binaryPath })

const typescriptCompilerOf = (
  host: FileSystem.FileSystem,
  pathService: Path.Path,
): Effect.Effect<Compiler, CompilerUnavailableError> =>
  Effect.gen(function*() {
    const packageJsonPath = yield* resolvePackageJsonPath('typescript', pathService)
    const manifest = yield* readManifest('typescript', packageJsonPath, host)
    return {
      name: 'typescript',
      version: manifest.version,
      emitCliPath: pathService.join(pathService.dirname(packageJsonPath), 'bin', 'tsc'),
      createAPI: typeScriptCompiler.createAPI,
    }
  })

const tsrsCompilerOf = (
  host: FileSystem.FileSystem,
  pathService: Path.Path,
): Effect.Effect<Compiler, CompilerUnavailableError> =>
  Effect.gen(function*() {
    const packageJsonPath = yield* resolvePackageJsonPath('tsrs', pathService)
    const resolvedPath = yield* realPathOrSelfOf('tsrs', host, packageJsonPath)
    const manifest = yield* readManifest('tsrs', resolvedPath, host)
    const binaryPath = yield* tsrsBinaryOf(
      host,
      pathService,
      resolvedPath,
      platformPackageNamesOf(manifest),
    )
    return {
      name: 'tsrs',
      version: manifest.version,
      emitCliPath: pathService.join(pathService.dirname(resolvedPath), 'bin', 'tsrs'),
      createAPI: createAPIWith(binaryPath),
    }
  })

interface CompilerServices {
  readonly host: FileSystem.FileSystem
  readonly pathService: Path.Path
}

export const select: {
  (name: CompilerName): (services: CompilerServices) => Effect.Effect<Compiler, CompilerUnavailableError>
  (name: CompilerName, services: CompilerServices): Effect.Effect<Compiler, CompilerUnavailableError>
} = dual(
  2,
  (name: CompilerName, services: CompilerServices): Effect.Effect<Compiler, CompilerUnavailableError> =>
    name === 'tsrs'
      ? tsrsCompilerOf(services.host, services.pathService)
      : typescriptCompilerOf(services.host, services.pathService),
)
