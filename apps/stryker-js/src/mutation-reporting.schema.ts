import type { Mutant, Plugin } from '@systemfsoftware/stryker-js-plugin-interface'
import { Schema as S } from 'effect'

export interface MutationTestDone {
  readonly results: readonly Mutant.RunMutantResult[]
  readonly verdict: Plugin.ExitClass | null
}

export class ManifestUnreadable
  extends S.TaggedError<ManifestUnreadable, { readonly brand: unique symbol }>()('ManifestUnreadable', {
    specifier: S.String,
    cause: S.Unknown,
  })
{
  override get message(): string {
    return `Package manifest is unreadable: ${this.specifier}`
  }
}

export const ManifestSchema = S.Struct({ version: S.optional(S.String) })

export const IncrementalReportObjectSchema = S.Record(S.String, S.Json)
