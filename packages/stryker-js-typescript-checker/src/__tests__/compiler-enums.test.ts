import { describe } from '@systemfsoftware/vitest'
import { ModifierFlags as TsrsModifierFlags, SyntaxKind as TsrsSyntaxKind } from 'tsrs/ast'
import {
  DiagnosticCategory as TsrsDiagnosticCategory,
  SignatureKind as TsrsSignatureKind,
  TypeFlags as TsrsTypeFlags,
} from 'tsrs/async'
import { ModifierFlags as TsModifierFlags, SyntaxKind as TsSyntaxKind } from 'typescript/ast'
import {
  DiagnosticCategory as TsDiagnosticCategory,
  SignatureKind as TsSignatureKind,
  TypeFlags as TsTypeFlags,
} from 'typescript/async'

describe('compiler enum values', (it) => {
  it(
    'Should_HaveTheSameKeysAndValues_When_TsrsAndTypeScriptEnumsAreCompared',
    function*({ expect }) {
      yield* expect({
        syntaxKind: TsrsSyntaxKind,
        modifierFlags: TsrsModifierFlags,
        typeFlags: TsrsTypeFlags,
        signatureKind: TsrsSignatureKind,
        diagnosticCategory: TsrsDiagnosticCategory,
      }).toEqual({
        syntaxKind: TsSyntaxKind,
        modifierFlags: TsModifierFlags,
        typeFlags: TsTypeFlags,
        signatureKind: TsSignatureKind,
        diagnosticCategory: TsDiagnosticCategory,
      })
    },
  )
})
