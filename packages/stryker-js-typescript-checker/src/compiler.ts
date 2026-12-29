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
  readonly packageName: CompilerName
  readonly version: string
  readonly emitCliPath: string
}

const TypeScriptInstallCommand = 'pnpm add -D typescript@^7.1.2'
const TsrsInstallCommand = 'pnpm add -D tsrs@7.1.0'
const TsrsPackageName = 'tsrs'
const TsrsBinaryName = 'tsrs'

const unavailable = (name: CompilerName): CompilerUnavailableError =>
  CompilerUnavailableError.make({
    compiler: name,
    installCommand: name === 'tsrs' ? TsrsInstallCommand : TypeScriptInstallCommand,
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
    catch: () => unavailable(name),
  }).pipe(
    Effect.flatMap((url) => pathService.fromFileUrl(new URL(url)).pipe(Effect.mapError(() => unavailable(name)))),
  )

const readManifest = (
  name: CompilerName,
  packageJsonPath: string,
  host: FileSystem.FileSystem,
): Effect.Effect<PackageManifest, CompilerUnavailableError> =>
  host.readFileString(packageJsonPath).pipe(
    Effect.mapError(() => unavailable(name)),
    Effect.flatMap((text) =>
      S.decodeEffect(S.fromJsonString(PackageManifest))(text).pipe(
        Effect.mapError(() => unavailable(name)),
      )
    ),
  )

const isFileOf = (host: FileSystem.FileSystem, fileName: string): Effect.Effect<boolean> =>
  host.stat(fileName).pipe(
    Effect.map((info) => info.type === 'File'),
    Effect.orElseSucceed(() => false),
  )

const firstExistingFileOf = (
  host: FileSystem.FileSystem,
  candidates: ReadonlyArray<string>,
): Effect.Effect<string | undefined> =>
  Option.match(Arr.head(candidates), {
    onNone: () => Effect.undefined,
    onSome: (candidate) =>
      Effect.flatMap(isFileOf(host, candidate), (present) =>
        Boolean.match(present, {
          onTrue: () => Effect.succeed(candidate),
          onFalse: () => firstExistingFileOf(host, Arr.drop(candidates, 1)),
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
): ReadonlyArray<string> => {
  const packageDirectory = pathService.dirname(tsrsPackageJsonPath)
  const nodeModulesDirectory = pathService.dirname(packageDirectory)
  return [
    pathService.join(nodeModulesDirectory, dependency, 'package.json'),
    pathService.join(packageDirectory, 'node_modules', dependency, 'package.json'),
    ...Arr.map(
      ancestorDirectoriesOf(pathService, packageDirectory),
      (directory) => pathService.join(directory, 'node_modules', dependency, 'package.json'),
    ),
  ]
}

const platformPackageNamesOf = (manifest: PackageManifest): ReadonlyArray<string> => {
  const prefix = `@tsrs/${globalThis.process.platform}-${globalThis.process.arch}`
  return Arr.filter(
    Object.keys(manifest.optionalDependencies ?? {}),
    (name) => name === prefix || name.startsWith(`${prefix}-`),
  )
}

const binaryNameOf = (): string => globalThis.process.platform === 'win32' ? 'tsrs.exe' : TsrsBinaryName

const tsrsBinaryOf = (
  host: FileSystem.FileSystem,
  pathService: Path.Path,
  tsrsPackageJsonPath: string,
  dependencies: ReadonlyArray<string>,
): Effect.Effect<string, CompilerUnavailableError> =>
  Option.match(Arr.head(dependencies), {
    onNone: () => Effect.fail(unavailable('tsrs')),
    onSome: (dependency) =>
      Effect.flatMap(
        firstExistingFileOf(host, dependencyPackageJsonCandidatesOf(pathService, tsrsPackageJsonPath, dependency)),
        (packageJsonPath) =>
          Option.match(Option.fromUndefinedOr(packageJsonPath), {
            onNone: () => tsrsBinaryOf(host, pathService, tsrsPackageJsonPath, Arr.drop(dependencies, 1)),
            onSome: (found) => {
              const binaryPath = pathService.join(pathService.dirname(found), binaryNameOf())
              return Effect.flatMap(isFileOf(host, binaryPath), (present) =>
                Boolean.match(present, {
                  onTrue: () => Effect.succeed(binaryPath),
                  onFalse: () => tsrsBinaryOf(host, pathService, tsrsPackageJsonPath, Arr.drop(dependencies, 1)),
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
      packageName: 'typescript',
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
    const resolvedPath = yield* host.realPath(packageJsonPath).pipe(Effect.orElseSucceed(() => packageJsonPath))
    const manifest = yield* readManifest('tsrs', resolvedPath, host)
    const binaryPath = yield* tsrsBinaryOf(
      host,
      pathService,
      resolvedPath,
      platformPackageNamesOf(manifest),
    )
    return {
      name: 'tsrs',
      packageName: 'tsrs',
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
    name === TsrsPackageName
      ? tsrsCompilerOf(services.host, services.pathService)
      : typescriptCompilerOf(services.host, services.pathService),
)
