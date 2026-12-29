import { existsSync, readdirSync, statSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'

import { COVERAGE_GLOBAL_KEY } from './env.js'

export interface ProductPackage {
  readonly bundleDirectory: string
  readonly workspaceDirectory: string
}

export interface InstrumentProductOptions {
  readonly packages: ReadonlyArray<ProductPackage>
  readonly coverageVariable?: string
}

interface BundleFile {
  readonly file: string
  readonly workspaceDirectory: string
}

interface SizedBundleFile extends BundleFile {
  readonly size: number
}

interface WorkerReply {
  readonly error: string | null
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const replyOf = (value: unknown): WorkerReply | undefined => {
  if (!isRecord(value)) {
    return undefined
  }
  const error = value['error']
  return error === null || typeof error === 'string' ? { error } : undefined
}

const isJavaScriptFile = (name: string): boolean => name.endsWith('.mjs') || name.endsWith('.js')

const listBundleFiles = (packages: ReadonlyArray<ProductPackage>): ReadonlyArray<BundleFile> => {
  const files: Array<SizedBundleFile> = []
  for (const pkg of packages) {
    const distDirectory = join(pkg.bundleDirectory, 'dist')
    if (!existsSync(distDirectory)) {
      continue
    }
    const pending: Array<string> = [distDirectory]
    while (pending.length > 0) {
      const directory = pending.pop()
      if (directory === undefined) {
        continue
      }
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const fullPath = join(directory, entry.name)
        if (entry.isDirectory()) {
          pending.push(fullPath)
        } else if (entry.isFile() && isJavaScriptFile(entry.name)) {
          files.push({
            file: fullPath,
            workspaceDirectory: pkg.workspaceDirectory,
            size: statSync(fullPath).size,
          })
        }
      }
    }
  }
  return files
    .sort((left, right) => right.size - left.size)
    .map(({ file, workspaceDirectory }) => ({ file, workspaceDirectory }))
}

const runWorkerPool = (files: ReadonlyArray<BundleFile>, coverageVariable: string): Promise<void> =>
  new Promise((resolvePromise, rejectPromise) => {
    const workerPath = fileURLToPath(new URL('../dist/instrument-worker.mjs', import.meta.url))
    const workerCount = Math.min(files.length, Math.max(1, availableParallelism()))
    const workers = Array.from(
      { length: workerCount },
      () => new Worker(workerPath, { workerData: { coverageVariable } }),
    )
    let next = 0
    let completed = 0
    let settled = false

    const stopWorkers = (): Promise<unknown> => Promise.all(workers.map((worker) => worker.terminate()))

    const fail = (error: Error): void => {
      if (settled) {
        return
      }
      settled = true
      void stopWorkers().then(() => rejectPromise(error), () => rejectPromise(error))
    }

    const finish = (): void => {
      if (settled) {
        return
      }
      settled = true
      void stopWorkers().then(() => resolvePromise(), () => resolvePromise())
    }

    const dispatch = (worker: Worker): void => {
      if (settled) {
        return
      }
      const file = files[next]
      if (file === undefined) {
        return
      }
      next += 1
      worker.postMessage({ file: file.file, workspaceDirectory: file.workspaceDirectory })
    }

    for (const worker of workers) {
      worker.on('message', (value: unknown) => {
        if (settled) {
          return
        }
        const reply = replyOf(value)
        if (reply === undefined) {
          fail(new Error('coverage instrumentation worker returned an invalid reply'))
          return
        }
        if (reply.error !== null) {
          fail(new Error(reply.error))
          return
        }
        completed += 1
        if (completed === files.length) {
          finish()
          return
        }
        dispatch(worker)
      })
      worker.on('error', (error) => fail(error instanceof Error ? error : new Error(String(error))))
      worker.on('exit', (code) => {
        if (!settled && completed < files.length) {
          fail(new Error(`coverage instrumentation worker exited with code ${code}`))
        }
      })
      dispatch(worker)
    }
  })

export const instrumentProduct = async (options: InstrumentProductOptions): Promise<void> => {
  const files = listBundleFiles(options.packages)
  if (files.length === 0) {
    return
  }
  await runWorkerPool(files, options.coverageVariable ?? COVERAGE_GLOBAL_KEY)
}
