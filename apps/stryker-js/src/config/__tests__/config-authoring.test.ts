import type { Options } from '@systemfsoftware/stryker-js-plugin-interface'
import { type ConfigEnv, defineConfig, mergeConfig } from '@systemfsoftware/stryker-js/config'
import { describe, it } from '@systemfsoftware/vitest'

const RUN_ENV: ConfigEnv = { command: 'run', isDryRun: false, mode: 'human', isCi: false }

describe('authoring a Stryker configuration with the published helper', () => {
  it('Should_ReturnTheWrittenConfiguration_When_TheAuthorWritesOne', function*({ expect }) {
    const written = { thresholds: { high: 90 } } satisfies Options.PartialStrykerOptions
    yield* expect(defineConfig(written)).toBe(written)
  })

  it('Should_LeaveTheFactoryUncalled_When_TheConfigurationIsDefined', function*({ expect }) {
    const calls: string[] = []
    const factory = (env: ConfigEnv): Options.PartialStrykerOptions => {
      calls.push(env.mode)
      return { thresholds: { high: env.mode === 'machine' ? 91 : 92 } }
    }
    const received = defineConfig(factory)
    const uncalled = [...calls]
    const resolved = received(RUN_ENV)
    yield* expect({
      receivedIsFactory: received === factory,
      uncalled,
      resolvedHigh: resolved instanceof Promise ? null : resolved.thresholds?.high ?? null,
    }).toEqual({ receivedIsFactory: true, uncalled: [], resolvedHigh: 92 })
  })

  it('Should_ComposeThresholdsWithoutInheritingPlugins_When_AnOverrideIsMerged', function*({ expect }) {
    const preset = {
      plugins: ['@acme/preset'],
      thresholds: { low: 50 },
    } satisfies Options.PartialStrykerOptions
    const composed = mergeConfig(preset, { plugins: ['@acme/mine'], thresholds: { high: 70 } })
    yield* expect({
      low: composed.thresholds?.low ?? null,
      high: composed.thresholds?.high ?? null,
      plugins: composed.plugins ?? [],
    }).toEqual({ low: 50, high: 70, plugins: ['@acme/mine'] })
  })
})
