import { layer as nodeFileSystemLayer } from '@effect/platform-node/NodeFileSystem'
import { Observation } from '@systemfsoftware/trace-spec'
import { FileSystem, Layer } from 'effect'

import { OtlpReceiver, TraceObservationLive as ReceiverObservationLive } from '../../src/harness/otlp-receiver.js'

export const TraceObservationLive: Layer.Layer<Observation.Observation | OtlpReceiver | FileSystem.FileSystem> = Layer
  .merge(ReceiverObservationLive, nodeFileSystemLayer)
