import type { WitnessRegistry } from './closure.schema.js'

/**
 * The authored witness registry (KTD17): each status the product ships names the one journey that witnesses it on
 * the packed CLI. Lane shards run as separate jobs, so no process sees every run and each status gets exactly one
 * journey; `waivers` stays empty because this wave produces NoCoverage and Pending and no waiver may cover them.
 */
export const witnessRegistry: WitnessRegistry = {
  witnesses: [
    { status: 'Killed', journey: 'test/integration/tests/mutation-run.integration.test.ts' },
    { status: 'Survived', journey: 'test/integration/tests/svelte-app.integration.test.ts' },
    { status: 'Timeout', journey: 'test/integration/tests/enterprise-runner-resilience.integration.test.ts' },
    { status: 'CompileError', journey: 'test/integration/tests/enterprise-composite-checker.integration.test.ts' },
    { status: 'RuntimeError', journey: 'test/integration/tests/enterprise-mutation-lifecycle.integration.test.ts' },
    { status: 'Ignored', journey: 'test/integration/tests/enterprise-mutation-lifecycle.integration.test.ts' },
    { status: 'NoCoverage', journey: 'test/integration/tests/enterprise-mutation-lifecycle.integration.test.ts' },
    { status: 'Pending', journey: 'test/integration/tests/enterprise-runner-resilience.integration.test.ts' },
  ],
  waivers: [],
}
