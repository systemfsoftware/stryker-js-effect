import * as Boolean from 'effect/Boolean'
import * as Match from 'effect/Match'
import * as S from 'effect/Schema'
import * as SchemaGetter from 'effect/SchemaGetter'

import { Trace } from '@systemfsoftware/stryker-js-plugin-interface'

export class TraceContextUnavailable
  extends S.TaggedError<TraceContextUnavailable, { readonly brand: unique symbol }>()('TraceContextUnavailable', {
    reason: S.Literals(['invalid-span-context', 'undecodable-parts']),
  })
{
  override get message(): string {
    return Match.value(this.reason).pipe(
      Match.when('invalid-span-context', () => 'Cannot read trace context: the span context is invalid'),
      Match.when('undecodable-parts', () => 'Cannot read trace context: the trace context parts could not be decoded'),
      Match.exhaustive,
    )
  }
}

const CURRENT_VERSION = '00'
const SAMPLED_FLAG = 0x01

const EffectSpanShape = S.Struct({
  traceId: S.String,
  spanId: S.String,
  sampled: S.Boolean,
})
export type EffectSpanIdentity = {
  readonly traceId: string
  readonly spanId: string
  readonly sampled: boolean
}

const sampledFlagOf = (sampled: boolean) => Boolean.match(sampled, { onTrue: () => SAMPLED_FLAG, onFalse: () => 0 })

const sampledOf = (traceFlags: number) => (traceFlags & SAMPLED_FLAG) === SAMPLED_FLAG

export const effectSpanIdentityOf = (parts: Trace.TraceContextParts): EffectSpanIdentity => ({
  traceId: parts.traceId,
  spanId: parts.spanId,
  sampled: sampledOf(parts.traceFlags),
})

export const TraceContextPartsFromEffectSpan: S.Codec<Trace.TraceContextParts, EffectSpanIdentity> = EffectSpanShape
  .pipe(
    S.decodeTo(Trace.TraceContextPartsSchema, {
      decode: SchemaGetter.transform((span) => ({
        version: CURRENT_VERSION,
        traceId: span.traceId,
        spanId: span.spanId,
        traceFlags: sampledFlagOf(span.sampled),
      })),
      encode: SchemaGetter.forbidden(() => 'an Effect span keeps only the sampled flag of trace context parts'),
    }),
  )
