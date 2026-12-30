import * as NodeSdk from '@effect/opentelemetry/NodeSdk'
import { NodeCrypto, NodeFileSystem, NodePath, NodeSocketServer, NodeStdio } from '@effect/platform-node'
import * as NodeChildProcessSpawner from '@effect/platform-node-shared/NodeChildProcessSpawner'
import * as NodeRuntime from '@effect/platform-node/NodeRuntime'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base'
import { Plugin } from '@systemfsoftware/stryker-js-plugin-interface'
import { Worker } from '@systemfsoftware/stryker-js-plugin-runtime'
import * as Boolean from 'effect/Boolean'
import * as Config from 'effect/Config'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Logger from 'effect/Logger'
import * as Stdio from 'effect/Stdio'
import * as Stream from 'effect/Stream'

import { checkerHandlers } from './CheckerWorker.js'
import { layer as typescriptCheckerRuntime } from './typescript-checker-runtime.js'

const workerPlatformLayer = Layer.unwrap(
  Effect.gen(function*() {
    const telemetry = yield* Worker.WorkerTelemetry
    const socketPath = yield* Config.String('STRYKER_SOCKET')
    const fileSystemAndPath = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)
    return Layer.mergeAll(
      NodeSocketServer.layer({ path: socketPath }),
      NodeCrypto.layerDigest,
      NodeFileSystem.layer,
      NodePath.layer,
      NodeChildProcessSpawner.layer.pipe(Layer.provide(fileSystemAndPath)),
      Boolean.match(telemetry.enabled, {
        onTrue: () =>
          NodeSdk.layer(() => ({
            resource: { serviceName: telemetry.serviceName },
            spanProcessor: new SimpleSpanProcessor(new OTLPTraceExporter({ url: telemetry.endpoint })),
          })),
        onFalse: () => Layer.empty,
      }),
    )
  }),
)

const checkerRuntimeLayer = Layer.unwrap(
  Effect.gen(function*() {
    const options = yield* Worker.WorkerOptions
    return typescriptCheckerRuntime(options)
  }),
)

const servedPlatformLayer = workerPlatformLayer.pipe(Layer.provide(Worker.WorkerTelemetry.layerConfig))

const workerRootLayer = checkerRuntimeLayer.pipe(
  Layer.provideMerge(Worker.WorkerOptions.layerConfig.pipe(Layer.provideMerge(servedPlatformLayer))),
)

/**
 * Ends once the engine that spawned this worker is gone. The engine holds the other end of stdin open and writes nothing
 * to it, so only its exit ends the stream; a killed engine runs no finalizer, and the worker's own socket never reports it.
 * A failed read says nothing about the engine, so the worker then keeps serving.
 */
const engineGone = Stdio.Stdio.use(({ stdin }) => Stream.runDrain(stdin)).pipe(
  Effect.catch(() => Effect.never),
  Effect.provide(NodeStdio.layer),
)

NodeRuntime.runMain(
  Worker.workerServerLayer({
    rpcs: Plugin.CheckerRpcs,
    handlers: checkerHandlers,
    schemaServices: Layer.empty,
  }).pipe(
    Layer.provideMerge(workerRootLayer),
    Layer.launch,
    Effect.raceFirst(engineGone),
    Effect.provideService(Logger.LogToStderr, true),
  ),
)
