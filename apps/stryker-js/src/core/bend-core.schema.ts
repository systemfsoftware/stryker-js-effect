import type { List } from '@systemfsoftware/stryker-js-sharding-core'
import { dual } from 'effect/Function'
import * as Option from 'effect/Option'
import * as S from 'effect/Schema'

export type TextOrder = number

export const compareText: {
  (right: string): (left: string) => TextOrder
  (left: string, right: string): TextOrder
} = dual(2, (left: string, right: string): TextOrder => Math.sign(Number(left > right) - Number(left < right)))

export interface TextTokens {
  readonly tokens: ReadonlyMap<string, number>
  readonly texts: readonly string[]
}

export const textTokensOf = (values: Iterable<string>): TextTokens => {
  const texts = [...new Set(values)].sort(compareText)
  return { tokens: new Map(texts.map((text, token) => [text, token] as const)), texts }
}

export const textOf: {
  (token: number): (table: TextTokens) => string
  (table: TextTokens, token: number): string
} = dual(2, (table: TextTokens, token: number): string =>
  Option.getOrThrowWith(
    Option.fromUndefinedOr(table.texts[token]),
    () => new Error(`No text for token ${token}`),
  ))

export const tokenOfText: {
  (text: string): (table: TextTokens) => number
  (table: TextTokens, text: string): number
} = dual(2, (table: TextTokens, text: string): number =>
  Option.getOrThrowWith(
    Option.fromUndefinedOr(table.tokens.get(text)),
    () => new Error(`No token for text ${JSON.stringify(text)}`),
  ))

export type NumberTokens = ReadonlyMap<number, number>

export const numberTokensOf = (values: Iterable<number>): NumberTokens => {
  const numbers = [...new Set(values)].sort((left, right) => left - right)
  return new Map(numbers.map((value, token) => [value, token] as const))
}

export const tokenOfNumber: {
  (value: number): (table: NumberTokens) => number
  (table: NumberTokens, value: number): number
} = dual(2, (table: NumberTokens, value: number): number =>
  Option.getOrThrowWith(
    Option.fromUndefinedOr(table.get(value)),
    () => new Error(`No token for number ${value}`),
  ))

export const OpaqueToken = S.Int.pipe(S.check(S.isGreaterThanOrEqualTo(0)))

export type BendList<T> = List<T>

export const listOf = <T>(items: readonly T[]): BendList<T> =>
  items.reduceRight<BendList<T>>((tail, head) => ({ $: 'Con', head, tail }), { $: 'Nil' })

export const arrayOf = <T>(list: BendList<T>): T[] => {
  const values: T[] = []
  let cursor = list
  while (cursor.$ === 'Con') {
    values.push(cursor.head)
    cursor = cursor.tail
  }
  return values
}
