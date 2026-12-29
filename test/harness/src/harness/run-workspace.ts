import { readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'

import { Effect } from 'effect'

import { WorkspaceReadFailure } from '../fixtures/harness-failure.schema.js'

export interface RunWorkspace {
  readonly directory: string
  readonly homeDirectory: string
  readonly tmpDirectory: string
  readonly coverageDirectory: string
  readonly readFile: (relativePath: string) => Effect.Effect<string, WorkspaceReadFailure>
}

export type WorkspaceFileReader = (relativePath: string) => Promise<string>

const withinWorkspace = (directory: string, relativePath: string): string => {
  const root = resolve(directory)
  const target = resolve(root, relativePath)
  if (target !== root && !target.startsWith(`${root}${sep}`)) {
    throw new Error(`path escapes the run workspace: ${relativePath}`)
  }
  return target
}

export const makeRunWorkspace = (
  directory: string,
  homeDirectory: string,
  tmpDirectory: string,
  coverageDirectory: string,
): RunWorkspace => ({
  directory,
  homeDirectory,
  tmpDirectory,
  coverageDirectory,
  readFile: (relativePath: string) =>
    Effect.tryPromise({
      try: async () => await readFile(withinWorkspace(directory, relativePath), 'utf8'),
      catch: (cause) =>
        new WorkspaceReadFailure({
          relativePath,
          detail: cause instanceof Error ? cause.message : String(cause),
        }),
    }),
})
