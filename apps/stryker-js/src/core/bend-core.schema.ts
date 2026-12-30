import type { List } from '@systemfsoftware/stryker-js-sharding-core'
import { dual } from 'effect/Function'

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
} = dual(2, (table: TextTokens, token: number): string => table.texts[token] ?? '')

export type NumberTokens = ReadonlyMap<number, number>

export const numberTokensOf = (values: Iterable<number>): NumberTokens => {
  const numbers = [...new Set(values)].sort((left, right) => left - right)
  return new Map(numbers.map((value, token) => [value, token] as const))
}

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
