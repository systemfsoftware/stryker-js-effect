import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'

const MUTANT_ID_HEX_LENGTH = 16

const lengthPrefixed = (value: string): string => `${value.length}:${value}`

export interface MutantTuple {
  readonly fileName: string
  readonly mutatorName: string
  readonly originalCode: string
  readonly replacementCode: string
}

export interface MutantIdentity extends MutantTuple {
  readonly ordinal: number
}

const tupleFields = (tuple: MutantTuple): readonly string[] => [
  tuple.fileName,
  tuple.mutatorName,
  tuple.originalCode,
  tuple.replacementCode,
]

export const mutantTupleKey = (tuple: MutantTuple): string => tupleFields(tuple).map(lengthPrefixed).join('')

export const mutantIdentityInputOf = (identity: MutantIdentity): string =>
  [...tupleFields(identity), `${identity.ordinal}`].map(lengthPrefixed).join('')

export const mutantIdFromHex = (hex: string): Mutant.MutantId =>
  Mutant.MutantId.make(hex.slice(0, MUTANT_ID_HEX_LENGTH))
