import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))

export const CHECKPOINT = join(ROOT, 'reports', 'main.json')
export const RELEASE = join(ROOT, '.hold-release')
export const EXECUTION_LOG = join(ROOT, 'executions.log')

export const holdWhenCheckpointSettled = () => {
  if (existsSync(RELEASE)) {
    return
  }
  let settled = false
  try {
    const report = JSON.parse(readFileSync(CHECKPOINT, 'utf8'))
    settled = Object.values(report.files ?? {}).some((file) =>
      (file.mutants ?? []).some((mutant) =>
        mutant.status !== 'Pending' && (mutant.subsumption === undefined || mutant.subsumption === null)
      )
    )
  } catch {
    settled = false
  }
  if (!settled) {
    return
  }
  while (!existsSync(RELEASE)) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20)
  }
}
