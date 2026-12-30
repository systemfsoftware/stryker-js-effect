import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Result from 'effect/Result'

import { planShards, PlanShardsCommand } from '../src/modules/planning.ts'

const N = 50_000
const PROJECT_COUNT = 16
const projects = Array.from({ length: PROJECT_COUNT }, (_, index) => `proj-${String(index).padStart(2, '0')}`)
const mutants = Array.from({ length: N }, (_, index) => ({
  project: projects[index % PROJECT_COUNT]!,
  id: Mutant.MutantId.make(index.toString(16).padStart(16, '0')),
  costMs: (index * 37) % 250 + 1,
  dependsOnDryRun: index % 17 === 0,
}))
const command = PlanShardsCommand.make({
  targetSeconds: 10,
  maxShards: 32,
  mutants,
  dryRunCosts: { 'proj-00': 500 },
})

const run = () => {
  const result = planShards(command)
  return Result.match(result, {
    onFailure: () => {
      throw new Error('planShards failed')
    },
    onSuccess: (shards) => shards,
  })
}

const warm = run()
console.log(`mutants=${N} shards=${warm.length}`)
const samples: number[] = []
for (let at = 0; at < 5; at += 1) {
  const started = performance.now()
  const shards = run()
  const elapsed = performance.now() - started
  samples.push(elapsed)
  console.log(`run=${at + 1} ms=${elapsed.toFixed(2)} shards=${shards.length}`)
}
samples.sort((left, right) => left - right)
console.log(`core_ms_median=${samples[2]!.toFixed(2)} samples=${samples.map((value) => value.toFixed(2)).join(',')}`)
