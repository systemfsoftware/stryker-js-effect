import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'

import { type Graph, Observation } from '@systemfsoftware/trace-spec'
import { Context, Duration, Effect, Layer } from 'effect'
import type * as Scope from 'effect/Scope'

type SpanRecord = Graph.SpanRecord

type AttributeScalar = string | number | boolean
type AttributeValue = AttributeScalar | ReadonlyArray<AttributeScalar>

const OTLP_TRACES_PATH = '/v1/traces'
const OTLP_METRICS_PATH = '/v1/metrics'
const OTLP_LOGS_PATH = '/v1/logs'

const POLL_INTERVAL_MS = 100
const SETTLE_WINDOW_MS = 500
const OBSERVATION_TIMEOUT_MS = 30_000

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const isScalar = (value: unknown): value is AttributeScalar =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'

const numericOrUndefined = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value === 'string') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) {
      return parsed
    }
  }
  return undefined
}

const decodeAnyValue = (value: unknown): AttributeValue | undefined => {
  if (!isRecord(value)) {
    return undefined
  }
  const stringValue = value['stringValue']
  if (typeof stringValue === 'string') {
    return stringValue
  }
  const boolValue = value['boolValue']
  if (typeof boolValue === 'boolean') {
    return boolValue
  }
  const intValue = numericOrUndefined(value['intValue'])
  if (intValue !== undefined) {
    return intValue
  }
  const doubleValue = numericOrUndefined(value['doubleValue'])
  if (doubleValue !== undefined) {
    return doubleValue
  }
  const bytesValue = value['bytesValue']
  if (typeof bytesValue === 'string') {
    return bytesValue
  }
  const arrayValue = value['arrayValue']
  if (isRecord(arrayValue) && Array.isArray(arrayValue['values'])) {
    const scalars = arrayValue['values']
      .map(decodeAnyValue)
      .filter((entry): entry is AttributeScalar => isScalar(entry))
    return scalars
  }
  const kvlist = value['kvlistValue']
  if (isRecord(kvlist) && Array.isArray(kvlist['values'])) {
    return JSON.stringify(kvlist['values'])
  }
  return undefined
}

const decodeAttributes = (value: unknown): Record<string, AttributeValue> => {
  if (!Array.isArray(value)) {
    return {}
  }
  const result: Record<string, AttributeValue> = {}
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry['key'] !== 'string') {
      continue
    }
    const decoded = decodeAnyValue(entry['value'])
    if (decoded !== undefined) {
      result[entry['key']] = decoded
    }
  }
  return result
}

const decodeEvents = (
  value: unknown,
): ReadonlyArray<{ readonly name: string; readonly attributes: Record<string, AttributeValue> }> => {
  if (!Array.isArray(value)) {
    return []
  }
  return value.flatMap((entry) => {
    if (!isRecord(entry) || typeof entry['name'] !== 'string') {
      return []
    }
    return [{ name: entry['name'], attributes: decodeAttributes(entry['attributes']) }]
  })
}

const decodeLinks = (value: unknown): ReadonlyArray<{ readonly traceId: string; readonly spanId: string }> => {
  if (!Array.isArray(value)) {
    return []
  }
  return value.flatMap((entry) => {
    if (
      !isRecord(entry) ||
      typeof entry['traceId'] !== 'string' ||
      typeof entry['spanId'] !== 'string'
    ) {
      return []
    }
    return [{ traceId: entry['traceId'], spanId: entry['spanId'] }]
  })
}

const decodeStatus = (value: unknown): 'ok' | 'unset' | 'error' => {
  if (!isRecord(value)) {
    return 'unset'
  }
  const code = numericOrUndefined(value['code'])
  if (code === 1) {
    return 'ok'
  }
  if (code === 2) {
    return 'error'
  }
  return 'unset'
}

const errorTypeOf = (attributes: Record<string, AttributeValue>): string | null => {
  const value = attributes['error.type']
  return typeof value === 'string' ? value : null
}

const parentOf = (value: unknown): string | null => typeof value === 'string' && value !== '' ? value : null

const spanOf = (value: unknown): SpanRecord | undefined => {
  if (
    !isRecord(value) ||
    typeof value['traceId'] !== 'string' ||
    typeof value['spanId'] !== 'string' ||
    typeof value['name'] !== 'string'
  ) {
    return undefined
  }
  const attributes = decodeAttributes(value['attributes'])
  const startNanos = numericOrUndefined(value['startTimeUnixNano']) ?? 0
  const endNanos = numericOrUndefined(value['endTimeUnixNano']) ?? startNanos
  return {
    traceId: value['traceId'],
    spanId: value['spanId'],
    parentSpanId: parentOf(value['parentSpanId']),
    name: value['name'],
    status: decodeStatus(value['status']),
    errorType: errorTypeOf(attributes),
    startMillis: startNanos / 1_000_000,
    durationMillis: (endNanos - startNanos) / 1_000_000,
    attributes,
    events: decodeEvents(value['events']),
    links: decodeLinks(value['links']),
  }
}

export const decodeOtlpTraceRequest = (body: unknown): ReadonlyArray<SpanRecord> => {
  if (!isRecord(body) || !Array.isArray(body['resourceSpans'])) {
    return []
  }
  const spans: Array<SpanRecord> = []
  for (const resourceSpan of body['resourceSpans']) {
    if (!isRecord(resourceSpan) || !Array.isArray(resourceSpan['scopeSpans'])) {
      continue
    }
    for (const scopeSpan of resourceSpan['scopeSpans']) {
      if (!isRecord(scopeSpan) || !Array.isArray(scopeSpan['spans'])) {
        continue
      }
      for (const span of scopeSpan['spans']) {
        const decoded = spanOf(span)
        if (decoded !== undefined) {
          spans.push(decoded)
        }
      }
    }
  }
  return spans
}

export interface OtlpReceiverShape {
  readonly endpoint: string
  readonly spansFor: (traceId: string) => ReadonlyArray<SpanRecord>
}

export class OtlpReceiver extends Context.Service<OtlpReceiver, OtlpReceiverShape>()(
  '@systemfsoftware/stryker-integration/Harness/OtlpReceiver',
) {}

interface ListeningServer {
  readonly server: Server
  readonly port: number
}

const bodyOf = (request: IncomingMessage): Promise<string> =>
  new Promise((resolve, reject) => {
    const chunks: Array<Uint8Array> = []
    request.on('data', (chunk: Uint8Array) => chunks.push(chunk))
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    request.on('error', reject)
  })

const respond = (response: ServerResponse, status: number, body: string): void => {
  response.writeHead(status, { 'content-type': 'application/json' })
  response.end(body)
}

const listenLoopback = (
  onTraceBody: (body: string) => void,
): Effect.Effect<ListeningServer, never, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.callback<ListeningServer, never>((resume) => {
      let settled = false
      const settle = (effect: Effect.Effect<ListeningServer, never>): void => {
        if (!settled) {
          settled = true
          resume(effect)
        }
      }
      const server = createServer((request, response) => {
        if (request.method !== 'POST') {
          respond(response, 405, '{}')
          return
        }
        const url = request.url ?? ''
        if (url.startsWith(OTLP_TRACES_PATH)) {
          void bodyOf(request).then(
            (body) => {
              try {
                onTraceBody(body)
                respond(response, 200, '{}')
              } catch {
                respond(response, 400, '{}')
              }
            },
            () => respond(response, 400, '{}'),
          )
          return
        }
        if (url.startsWith(OTLP_METRICS_PATH) || url.startsWith(OTLP_LOGS_PATH)) {
          void bodyOf(request).then(
            () => respond(response, 200, '{}'),
            () => respond(response, 400, '{}'),
          )
          return
        }
        respond(response, 404, '{}')
      })
      server.on('error', (cause) => {
        settle(Effect.die(cause))
      })
      server.listen(0, '127.0.0.1', () => {
        const address = server.address()
        if (address === null || typeof address === 'string') {
          server.close()
          settle(Effect.die(new Error('the OTLP receiver did not report a TCP port')))
          return
        }
        settle(Effect.succeed({ server, port: address.port }))
      })
      return Effect.sync(() => {
        if (!settled) {
          server.close()
        }
      })
    }),
    ({ server }) =>
      Effect.promise(() =>
        new Promise<void>((resolve) => {
          server.close(() => resolve())
        })
      ).pipe(Effect.ignore),
  )

const makeReceiver = (): Effect.Effect<OtlpReceiverShape, never, Scope.Scope> =>
  Effect.gen(function*() {
    const spans = new Map<string, SpanRecord>()
    const listening = yield* listenLoopback((body) => {
      const parsed: unknown = JSON.parse(body)
      for (const span of decodeOtlpTraceRequest(parsed)) {
        spans.set(`${span.traceId}:${span.spanId}`, span)
      }
    })
    return {
      endpoint: `http://127.0.0.1:${listening.port}`,
      spansFor: (traceId: string) => [...spans.values()].filter((span) => span.traceId === traceId),
    }
  })

const sleepMillis = (millis: number): Effect.Effect<void> => Effect.sleep(Duration.millis(millis))

const makeObservation = (
  receiver: OtlpReceiverShape,
): {
  readonly collect: (traceId: string) => Effect.Effect<ReadonlyArray<SpanRecord>, Observation.ObservationFailure>
} => ({
  collect: (traceId: string) =>
    Effect.gen(function*() {
      const startedAt = Date.now()
      let lastCount = -1
      let changedAt = startedAt
      while (true) {
        const now = Date.now()
        const spans = receiver.spansFor(traceId)
        if (spans.length > 0) {
          if (spans.length !== lastCount) {
            lastCount = spans.length
            changedAt = now
          }
          if (now - changedAt >= SETTLE_WINDOW_MS) {
            return spans
          }
        }
        if (now - startedAt >= OBSERVATION_TIMEOUT_MS) {
          if (spans.length === 0) {
            return yield* Effect.fail(
              new Observation.EmptyObservationError({
                traceId,
                detail: `no OTLP spans arrived for trace ${traceId} within ${OBSERVATION_TIMEOUT_MS}ms`,
              }),
            )
          }
          return yield* Effect.fail(
            new Observation.IncompleteObservationError({
              traceId,
              spanCount: spans.length,
              detail: `spans for trace ${traceId} kept changing until the ${OBSERVATION_TIMEOUT_MS}ms deadline`,
            }),
          )
        }
        yield* sleepMillis(POLL_INTERVAL_MS)
      }
    }),
})

const receiverLayer = Layer.effect(OtlpReceiver, makeReceiver())

const observationLayer = Layer.effect(
  Observation.Observation,
  Effect.map(OtlpReceiver, makeObservation),
)

export const TraceObservationLive = Layer.provideMerge(observationLayer, receiverLayer)
