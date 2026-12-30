import { SchemaGetter, SchemaIssue, SchemaTransformation } from 'effect'
import * as Boolean from 'effect/Boolean'
import * as Effect from 'effect/Effect'
import * as S from 'effect/Schema'
export const TraceparentHeader = S.Literal('traceparent')
export const TracestateHeader = S.Literal('tracestate')
const VERSION = S.String.pipe(S.check(S.isPattern(/^([0-9a-e][0-9a-f]|[0-9a-f][0-9a-e])$/u)))
const TRACE_ID = S.String.pipe(
  S.check(S.isPattern(/^[0-9a-f]*[1-9a-f][0-9a-f]*$/u)),
  S.check(S.isBetweenLength(32, 32)),
)
const SPAN_ID = S.String.pipe(
  S.check(S.isPattern(/^[0-9a-f]*[1-9a-f][0-9a-f]*$/u)),
  S.check(S.isBetweenLength(16, 16)),
)

export const TraceContextPartsSchema = S.Struct({
  version: VERSION,
  traceId: TRACE_ID,
  spanId: SPAN_ID,
  traceFlags: S.Int.pipe(S.check(S.isBetween({ minimum: 0, maximum: 255 }))),
  traceState: S.optional(S.String),
})
export type TraceContextParts = typeof TraceContextPartsSchema.Type

export const TraceparentPartsSchema = S.Struct({
  version: VERSION,
  traceId: TRACE_ID,
  spanId: SPAN_ID,
  traceFlags: S.Int.pipe(S.check(S.isBetween({ minimum: 0, maximum: 255 }))),
})
export type TraceparentParts = typeof TraceparentPartsSchema.Type

const HEX_VERSION = /^[0-9a-f]{2}$/
const HEX_TRACE_ID = /^[0-9a-f]{32}$/
const HEX_SPAN_ID = /^[0-9a-f]{16}$/
const HEX_FLAGS = /^[0-9a-f]{2}$/
const ALL_ZERO = /^0+$/
const FORBIDDEN_VERSION = 'ff'
const CURRENT_VERSION = '00'
const TRACEPARENT_FIELD_COUNT = 4

const fieldAt = (fields: readonly string[], index: number) => fields[index] ?? ''

const isNonZeroHex = (pattern: RegExp, value: string) => pattern.test(value) && !ALL_ZERO.test(value)

const acceptsFieldCount = (version: string, count: number) =>
  version !== CURRENT_VERSION || count === TRACEPARENT_FIELD_COUNT

const isKnownVersion = (version: string) => HEX_VERSION.test(version) && version !== FORBIDDEN_VERSION

const isWellFormedTraceparent = (value: string) => {
  const fields = value.split('-')
  return [
    acceptsFieldCount(fieldAt(fields, 0), fields.length),
    isKnownVersion(fieldAt(fields, 0)),
    isNonZeroHex(HEX_TRACE_ID, fieldAt(fields, 1)),
    isNonZeroHex(HEX_SPAN_ID, fieldAt(fields, 2)),
    HEX_FLAGS.test(fieldAt(fields, 3)),
  ].every((check) => check)
}

const partsOf = (value: string) => {
  const fields = value.split('-')
  return {
    version: fieldAt(fields, 0),
    traceId: fieldAt(fields, 1),
    spanId: fieldAt(fields, 2),
    traceFlags: Number.parseInt(fieldAt(fields, 3), 16),
  }
}

const formatOf = (
  parts: { readonly version: string; readonly traceId: string; readonly spanId: string; readonly traceFlags: number },
) => `${parts.version}-${parts.traceId}-${parts.spanId}-${(parts.traceFlags & 0xff).toString(16).padStart(2, '0')}`

const malformedTraceparent = (value: string) =>
  new SchemaIssue.InvalidValue({ message: 'expected a W3C traceparent: version-traceId-spanId-flags' }, value)

const decodeParts = SchemaGetter.transformEffect((value: string) =>
  Boolean.match(isWellFormedTraceparent(value), {
    onTrue: () => Effect.succeed(partsOf(value)),
    onFalse: () => Effect.fail(malformedTraceparent(value)),
  })
)

const encodeText = SchemaGetter.transform(formatOf)

export const Traceparent = S.String.pipe(
  S.decodeTo(
    TraceparentPartsSchema,
    SchemaTransformation.makeTransformation({ decode: decodeParts, encode: encodeText }),
  ),
)

const TRACESTATE_MEMBER = '[a-z][_0-9a-z\\-*/]{0,255}=[\\x20-\\x2b\\x2d-\\x3c\\x3e-\\x7e]{0,255}'
const TRACESTATE_OWS = '[ \\t]*'
const TRACESTATE = new RegExp(
  `^${TRACESTATE_MEMBER}(${TRACESTATE_OWS},${TRACESTATE_OWS}${TRACESTATE_MEMBER}){0,31}$`,
  'u',
)

export const Tracestate = S.String.pipe(
  S.check(S.isPattern(TRACESTATE, { expected: 'a W3C tracestate: comma-separated key=value members' })),
)
