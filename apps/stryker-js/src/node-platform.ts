import { NodeCrypto, NodeFileSystem, NodePath, NodeSocket, NodeStdio } from '@effect/platform-node'
import * as NodeChildProcessSpawner from '@effect/platform-node-shared/NodeChildProcessSpawner'
import { SpanTaxonomy } from '@systemfsoftware/stryker-js-cli-contract'
import * as SecureRandom from 'effect/crypto/SecureRandom'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import * as PlatformError from 'effect/PlatformError'
import * as Predicate from 'effect/Predicate'
import * as ChildProcess from 'effect/process/ChildProcess'
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import { GitDiff } from './git-diff.service.js'
import type { EnginePorts } from './modules/lifecycle.js'
import { classifyEmptyDirectoryRemoval, ClassifyEmptyDirectoryRemovalCommand } from './modules/sandbox.js'
import { EmptyDirectoryRemovalRejected } from './modules/sandbox.js'
import { EmptyDirectory } from './modules/sandbox.js'
import { classifyWorkerExit, ClassifyWorkerExitCommand } from './modules/workers.js'
import { make as makeSpawnedSocketWorker } from './modules/workers.js'
import { layerWorkerProtocol } from './modules/workers.js'
import { ChildProcessCrashedError, OutOfMemoryError } from './modules/workers.js'
import { WorkerLauncher, type WorkerSpawnParams } from './modules/workers.js'
import { NodeHost } from './node-host.service.js'
import { layer as oxcSourceParserLayer } from './oxc-source-parser.js'

const WORKER_TERMINATION_GRACE = Duration.seconds(5)

const restrictToOwnerOrWarn = (fs: FileSystem.FileSystem, file: string) =>
  fs.chmod(file, 0o600).pipe(
    Effect.tapError((cause) =>
      Effect.logWarning(
        `Could not restrict "${file}" to its owner; the worker directory's own mode still protects it.`,
      ).pipe(Effect.annotateLogs('cause', cause))
    ),
    Effect.catchTag('PlatformError', () => Effect.void),
  )

const nodeWorkerLauncherLayer = (childEnv: Readonly<Record<string, string>>) =>
  Layer.effect(
    WorkerLauncher,
    Effect.gen(function*() {
      const crypto = yield* SecureRandom.SecureRandom
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner

      return {
        spawn: Effect.fn(SpanTaxonomy.Spans.workerSpawn.name)(
          function*(params: WorkerSpawnParams) {
            const workerDir = yield* fs.makeTempDirectoryScoped({ prefix: params.tempDirPrefix })
            const workerId = yield* crypto.uuidV4()
            const socketPath = Match.value(globalThis.process.platform).pipe(
              Match.when('win32', () => `\\\\.\\pipe\\stryker-worker-${workerId}`),
              Match.orElse(() => path.join(workerDir, 'worker.sock')),
            )
            const optionsFile = path.join(workerDir, 'options.json')
            yield* fs.writeFileString(optionsFile, params.optionsJson)
            yield* restrictToOwnerOrWarn(fs, optionsFile)

            const entrypointPath = yield* path.fromFileUrl(new URL(params.entrypoint))
            const handle = yield* ChildProcess.make(
              globalThis.process.execPath,
              [...params.execArgv, entrypointPath],
              {
                cwd: params.workingDirectory,
                extendEnv: true,
                env: { STRYKER_WORKER_DIR: workerDir, STRYKER_SOCKET: socketPath, ...childEnv, ...params.env },
                // Never written to or closed while the engine lives: a worker reads its end as the engine's exit.
                stdin: { stream: 'pipe', endOnDone: false },
                stderr: 'inherit',
                forceKillAfter: WORKER_TERMINATION_GRACE,
              },
            ).pipe(Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner))

            const clientLayer = layerWorkerProtocol(NodeSocket.layerNet({ path: socketPath }))

            const exited = handle.exitCode.pipe(
              Effect.orDie,
              Effect.flatMap((exitCode) =>
                Result.match(
                  classifyWorkerExit(ClassifyWorkerExitCommand.make({ pid: Number(handle.pid), exitCode })),
                  {
                    onFailure: (refused) => Effect.fail(refused),
                    onSuccess: (decision) =>
                      Match.value(decision).pipe(
                        Match.tag(
                          'WorkerOutOfMemory',
                          (outOfMemory) =>
                            Effect.fail(
                              OutOfMemoryError.make({ pid: outOfMemory.pid, exitCode: outOfMemory.exitCode }),
                            ),
                        ),
                        Match.tag(
                          'WorkerCrashed',
                          (crashed) =>
                            Effect.fail(
                              ChildProcessCrashedError.make({
                                pid: crashed.pid,
                                exit: { _tag: 'Code', code: crashed.exitCode },
                                cause: 'worker exited before it accepted the RPC connection',
                              }),
                            ),
                        ),
                        Match.exhaustive,
                      ),
                  },
                )
              ),
            )

            return makeSpawnedSocketWorker({ pid: Number(handle.pid), clientLayer, exited })
          },
          (spawned) =>
            spawned.pipe(
              Effect.catchIf(S.is(ChildProcessCrashedError), (error) => Effect.fail(error), () =>
                Effect.fail(
                  ChildProcessCrashedError.make({
                    pid: 0,
                    exit: { _tag: 'Code', code: 1 },
                    cause: 'worker spawn failed',
                  }),
                )),
            ),
        ),
      }
    }),
  )

const hasErrnoCode = (cause: unknown): cause is { readonly code: string } =>
  Predicate.hasProperty(cause, 'code') && Predicate.isString(cause.code)

const removalErrorTagByCode: Readonly<Record<string, PlatformError.SystemErrorTag>> = {
  EACCES: 'PermissionDenied',
  EPERM: 'PermissionDenied',
  EISDIR: 'BadResource',
  EBUSY: 'Busy',
  ELOOP: 'BadResource',
}

const removalErrorTag = (code: string | undefined): PlatformError.SystemErrorTag =>
  Option.getOrElse(
    Option.fromNullishOr(code).pipe(Option.flatMap((defined) => Option.fromNullishOr(removalErrorTagByCode[defined]))),
    (): PlatformError.SystemErrorTag => 'Unknown',
  )

const settleRemoval = (
  rejection: EmptyDirectoryRemovalRejected,
  path: string,
): Effect.Effect<void, PlatformError.PlatformError> =>
  Result.match(
    classifyEmptyDirectoryRemoval(ClassifyEmptyDirectoryRemovalCommand.make({ code: rejection.code })),
    {
      onFailure: (impossible) => Effect.fail(impossible),
      onSuccess: (removal) =>
        Match.value(removal).pipe(
          Match.tag('DirectoryKept', () => Effect.void),
          Match.tag('DirectoryAbsent', () => Effect.void),
          Match.tag('RemovalFailed', (failed) =>
            Effect.fail(
              PlatformError.systemError({
                _tag: removalErrorTag(failed.code),
                module: 'EmptyDirectory',
                method: 'removeIfEmpty',
                syscall: 'rmdir',
                pathOrDescriptor: path,
                description: failed.code,
                cause: rejection.cause,
              }),
            )),
          Match.exhaustive,
        ),
    },
  )

const nodeEmptyDirectoryLayer = Layer.succeed(
  EmptyDirectory,
  EmptyDirectory.of({
    removeIfEmpty: (path) =>
      Effect.tryPromise({
        try: () => globalThis.process.getBuiltinModule('node:fs/promises').rmdir(path),
        catch: (cause) =>
          EmptyDirectoryRemovalRejected.make({
            code: hasErrnoCode(cause) ? cause.code : undefined,
            cause,
          }),
      }).pipe(Effect.catch((rejection) => settleRemoval(rejection, path))),
  }),
)

const nodeFsPathLayer = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)

const nodeSpawnerLayer = NodeChildProcessSpawner.layer.pipe(Layer.provide(nodeFsPathLayer))

const nodeCryptoLayer = Layer.mergeAll(NodeCrypto.layerDigest, NodeCrypto.layerSecureRandom)

const nodeBase = Layer.mergeAll(nodeFsPathLayer, nodeSpawnerLayer, NodeStdio.layer)

const nodeHostLayer = Layer.succeed(
  NodeHost,
  NodeHost.of({
    nodeMajor: globalThis.process.versions.node.split('.')[0] ?? '',
    argv1: globalThis.process.argv[1] ?? '',
    execPath: globalThis.process.execPath,
    builtinModules: globalThis.process.getBuiltinModule('node:module').builtinModules,
    cwd: () => globalThis.process.cwd(),
    chdir: (directory) => {
      globalThis.process.chdir(directory)
    },
    packageManifestPath: (specifier, anchor) =>
      globalThis.process.getBuiltinModule('node:module').findPackageJSON(specifier, anchor),
    resolveSpecifier: (specifier, anchor) =>
      globalThis.process.getBuiltinModule('node:module').createRequire(anchor).resolve(specifier),
  }),
)

export const makeNodePlatformLayer = (options: {
  readonly childEnv: Readonly<Record<string, string>>
}): Layer.Layer<EnginePorts> =>
  Layer.mergeAll(
    nodeWorkerLauncherLayer(options.childEnv).pipe(Layer.provide(Layer.merge(nodeBase, nodeCryptoLayer))),
    nodeBase,
    nodeCryptoLayer,
    nodeHostLayer,
    GitDiff.layer.pipe(Layer.provide(Layer.mergeAll(nodeSpawnerLayer, nodeFsPathLayer, NodeCrypto.layerDigest))),
    oxcSourceParserLayer,
    nodeEmptyDirectoryLayer,
  )

export const nodePlatformLayer: Layer.Layer<EnginePorts> = makeNodePlatformLayer({ childEnv: {} })
