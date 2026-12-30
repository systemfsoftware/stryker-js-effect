import type { Evidence, List } from '@systemfsoftware/stryker-js-reuse-core'

export type ReuseList<T> = List<T>

export interface ReuseTokens {
  readonly tokenOf: (text: string) => number
  readonly textOf: (token: number) => string
  readonly present: (text: string) => Evidence
  readonly digest: (digest: string | undefined) => Evidence
  readonly textOfEvidence: (evidence: Evidence) => string
}

/**
 * Maps the strings the reuse core compares to Nat tokens. Tokens are assigned on first use and are only
 * compared for equality, so any injective assignment preserves the rules. An absent or empty digest is
 * no evidence; any other digest is present.
 */
export const reuseTokens = (): ReuseTokens => {
  const tokens = new Map<string, number>()
  const texts: string[] = []
  const tokenOf = (text: string): number => {
    const existing = tokens.get(text)
    if (existing !== undefined) {
      return existing
    }
    const token = texts.length
    tokens.set(text, token)
    texts.push(text)
    return token
  }
  const textOf = (token: number): string => texts[token] ?? ''
  return {
    tokenOf,
    textOf,
    present: (text) => ({ $: 'Present', token: tokenOf(text) }),
    digest: (digest) =>
      digest === undefined || digest === ''
        ? { $: 'Absent' }
        : { $: 'Present', token: tokenOf(digest) },
    textOfEvidence: (evidence) => evidence.$ === 'Absent' ? '' : textOf(evidence.token),
  }
}

export const listOf = <T>(items: readonly T[]): ReuseList<T> =>
  [...items].reverse().reduce<ReuseList<T>>(
    (tail, item) => ({ $: 'Con', head: item, tail }),
    { $: 'Nil' },
  )

export const arrayOf = <T>(list: ReuseList<T>): readonly T[] => {
  const values: T[] = []
  let cursor = list
  while (cursor.$ === 'Con') {
    values.push(cursor.head)
    cursor = cursor.tail
  }
  return values
}
