import type { Options } from '@systemfsoftware/stryker-js-plugin-interface'
import { type ConfigEnv, defineConfig, mergeConfig } from '@systemfsoftware/stryker-js/config'
import { describe, it } from '@systemfsoftware/vitest'
import type * as S from 'effect/Schema'

const RUN_ENV: ConfigEnv = { command: 'run', isDryRun: false, mode: 'human', isCi: false }

interface AuthoringOutcome {
  readonly actual: S.Json
  readonly expected: S.Json
}

interface AuthoringRow {
  readonly name: string
  readonly compute: () => AuthoringOutcome
}

const rows: readonly AuthoringRow[] = [
  {
    name: 'A configuration the author wrote is the one the run receives',
    compute: () => {
      const written = { thresholds: { high: 90 } } satisfies Options.PartialStrykerOptions
      return { actual: defineConfig(written) === written, expected: true }
    },
  },
  {
    name: 'A configuration that derives its settings stays uncalled until the run reads it',
    compute: () => {
      const calls: string[] = []
      const highByMode: Record<string, number> = { machine: 91 }
      const factory = (env: ConfigEnv): Options.PartialStrykerOptions => {
        calls.push(env.mode)
        return { thresholds: { high: highByMode[env.mode] ?? 92 } }
      }
      const received = defineConfig(factory)
      const uncalled = [...calls]
      const resolved = received(RUN_ENV)
      const resolvedHigh = resolved instanceof Promise ? null : resolved.thresholds?.high ?? null
      return {
        actual: { received: received === factory, calls: uncalled, resolved: resolvedHigh },
        expected: { received: true, calls: [], resolved: 92 },
      }
    },
  },
  {
    name: 'An override composes onto a preset without inheriting its plugins',
    compute: () => {
      const preset = {
        plugins: ['@acme/preset'],
        thresholds: { low: 50 },
      } satisfies Options.PartialStrykerOptions
      const composed = mergeConfig(preset, { plugins: ['@acme/mine'], thresholds: { high: 70 } })
      return {
        actual: {
          low: composed.thresholds?.low ?? null,
          high: composed.thresholds?.high ?? null,
          plugins: composed.plugins ?? [],
        },
        expected: { low: 50, high: 70, plugins: ['@acme/mine'] },
      }
    },
  },
]

describe('authoring a Stryker configuration with the published helper', () => {
  it.each(rows)('$name', function*(row, { expect }) {
    const { actual, expected } = row.compute()
    yield* expect(actual).toEqual(expected)
  })
})
