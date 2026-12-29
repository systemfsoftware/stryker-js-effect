import { parentPort, workerData } from 'node:worker_threads'

import { COVERAGE_GLOBAL_KEY } from './env.js'
import { createCoverageInstrumenter, instrumentBundleFile } from './instrumenter.js'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const failureOf = (cause: unknown): string => cause instanceof Error ? cause.message : String(cause)

const coverageVariable = isRecord(workerData) && typeof workerData['coverageVariable'] === 'string'
  ? workerData['coverageVariable']
  : COVERAGE_GLOBAL_KEY

const instrumenter = createCoverageInstrumenter(coverageVariable)
const port = parentPort
if (port === null) {
  throw new Error('coverage instrumentation worker requires a parent port')
}

port.on('message', (value: unknown) => {
  if (!isRecord(value) || typeof value['file'] !== 'string' || typeof value['workspaceDirectory'] !== 'string') {
    port.postMessage({ error: 'coverage instrumentation worker received an invalid job' })
    return
  }
  try {
    instrumentBundleFile(value['file'], value['workspaceDirectory'], instrumenter)
    port.postMessage({ error: null })
  } catch (cause) {
    port.postMessage({ error: failureOf(cause) })
  }
})
