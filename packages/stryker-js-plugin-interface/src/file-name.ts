import { dual } from 'effect/Function'
import type * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import { CanonicalFileName } from './Mutant.schema.js'

export const canonicalFileNameOf: {
  (separator: '/' | '\\'): (fileName: string) => Result.Result<CanonicalFileName, S.SchemaError>
  (fileName: string, separator: '/' | '\\'): Result.Result<CanonicalFileName, S.SchemaError>
} = dual(
  2,
  (fileName: string, separator: '/' | '\\'): Result.Result<CanonicalFileName, S.SchemaError> =>
    separator === '\\'
      ? S.decodeResult(CanonicalFileName)(fileName)
      : S.decodeUnknownResult(S.toType(CanonicalFileName))(fileName),
)

export const nativeFileNameOf: {
  (separator: '/' | '\\'): (fileName: string) => string
  (fileName: string, separator: '/' | '\\'): string
} = dual(
  2,
  (fileName: string, separator: '/' | '\\'): string => separator === '\\' ? fileName.replaceAll('/', '\\') : fileName,
)
