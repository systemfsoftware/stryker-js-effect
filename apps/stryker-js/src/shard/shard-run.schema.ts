import { Plugin } from '@systemfsoftware/stryker-js-plugin-interface'
import * as S from 'effect/Schema'

const lastNonEmptyLineOf = (text: string): string => {
  const lines = text.split('\n').map((line) => line.trimEnd()).filter((line) => line.length > 0)
  return lines[lines.length - 1] ?? text
}

export class ShardChildFailed
  extends S.TaggedError<ShardChildFailed, { readonly brand: unique symbol }>()('ShardChildFailed', {
    project: S.String,
    exitCode: S.Int,
    exitClass: Plugin.ExitClass,
    childOutput: S.String,
  })
{
  override get message(): string {
    return `shard child for ${this.project} failed with exit code ${this.exitCode}: ${
      lastNonEmptyLineOf(this.childOutput)
    }`
  }
}
