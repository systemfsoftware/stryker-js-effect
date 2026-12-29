import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, it } from '@systemfsoftware/vitest'
import { Effect } from 'effect'
import { build as tsdownBuild } from 'tsdown'

import { COVERAGE_DIR_ENV, instrumentProduct, type RawCoverageMap } from '../src/mod.js'

const PRELOAD = new URL('../dist/preload.mjs', import.meta.url).href

const withTemporaryDirectory = async <A>(work: (root: string) => Promise<A>): Promise<A> => {
  const directory = mkdtempSync(join(tmpdir(), 'stryker-process-coverage-'))
  try {
    return await work(directory)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

const writeFixture = async (root: string): Promise<{ readonly packageDir: string; readonly entry: string }> => {
  const packageDir = join(root, 'example')
  const srcDir = join(packageDir, 'src')
  const distDir = join(packageDir, 'dist')
  mkdirSync(srcDir, { recursive: true })
  mkdirSync(distDir, { recursive: true })
  writeFileSync(
    join(packageDir, 'package.json'),
    JSON.stringify({ name: '@example/coverage-fixture', private: true, type: 'module' }),
  )
  writeFileSync(
    join(srcDir, 'sample.ts'),
    'export const add = (left: number, right: number): number => left + right\nexport const value = add(2, 3)\n',
  )
  await tsdownBuild({
    cwd: packageDir,
    config: false,
    entry: { sample: './src/sample.ts' },
    outDir: 'dist',
    format: 'esm',
    platform: 'node',
    sourcemap: true,
    dts: false,
    clean: false,
    logLevel: 'silent',
  })
  await instrumentProduct({
    packages: [{ bundleDirectory: packageDir, workspaceDirectory: packageDir }],
  })
  const entry = join(distDir, 'sample.mjs')
  writeFileSync(join(packageDir, 'run.mjs'), `import { value } from './dist/sample.mjs'\nconsole.log(value)\n`)
  return { packageDir, entry }
}

const runChild = (
  packageDir: string,
  coverageDirectory: string,
  withCoverage: boolean,
): { readonly stdout: string; readonly coverageFiles: ReadonlyArray<string> } => {
  const env: Record<string, string> = {
    PATH: process.env['PATH'] ?? '',
    HOME: process.env['HOME'] ?? '',
    ...(withCoverage ? { [COVERAGE_DIR_ENV]: coverageDirectory } : {}),
  }
  const stdout = execFileSync(process.execPath, [`--import=${PRELOAD}`, join(packageDir, 'run.mjs')], {
    cwd: packageDir,
    env,
    encoding: 'utf8',
  })
  const coverageFiles = withCoverage
    ? readdirSync(coverageDirectory).filter((name) => name.endsWith('.json'))
    : []
  return { stdout, coverageFiles }
}

describe('child-process coverage preload', () => {
  it('writes coverage with a source map back to the original TypeScript source', function*({ expect }) {
    const observed = yield* Effect.promise(() =>
      withTemporaryDirectory(async (root) => {
        const coverageDirectory = join(root, 'coverage')
        mkdirSync(coverageDirectory)
        const { packageDir, entry } = await writeFixture(root)
        const { stdout, coverageFiles } = runChild(packageDir, coverageDirectory, true)
        const raw = JSON.parse(
          readFileSync(join(coverageDirectory, coverageFiles[0] ?? ''), 'utf8'),
        ) as RawCoverageMap
        const entryCoverage = raw[entry]
        const sourceMapSources = entryCoverage?.inputSourceMap?.sources ?? []
        return {
          stdout: stdout.trim(),
          coverageFileCount: coverageFiles.length,
          keys: Object.keys(raw),
          entry,
          hasSource: sourceMapSources.some((file) => file !== null && file.endsWith('/src/sample.ts')),
          hasDist: sourceMapSources.some((file) => file !== null && file.includes('/dist/')),
          executed: entryCoverage === undefined
            ? false
            : Object.values(entryCoverage.s).some((hits) => hits > 0),
        }
      })
    )
    yield* expect(observed).toEqual({
      stdout: '5',
      coverageFileCount: 1,
      keys: [observed.entry],
      entry: observed.entry,
      hasSource: true,
      hasDist: false,
      executed: true,
    })
  })

  it('does nothing when the coverage directory is unset', function*({ expect }) {
    const observed = yield* Effect.promise(() =>
      withTemporaryDirectory(async (root) => {
        const coverageDirectory = join(root, 'coverage')
        mkdirSync(coverageDirectory)
        const { packageDir } = await writeFixture(root)
        const { stdout, coverageFiles } = runChild(packageDir, coverageDirectory, false)
        return { stdout: stdout.trim(), coverageFiles: [...coverageFiles] }
      })
    )
    yield* expect(observed).toEqual({ stdout: '5', coverageFiles: [] })
  })

  it('leaves a bundle without a sourceMappingURL untouched', function*({ expect }) {
    const observed = yield* Effect.promise(() =>
      withTemporaryDirectory(async (root) => {
        const packageDir = join(root, 'example')
        const distDir = join(packageDir, 'dist')
        mkdirSync(distDir, { recursive: true })
        const entry = join(distDir, 'reexport.mjs')
        const source = 'export {}\n'
        writeFileSync(entry, source)
        await instrumentProduct({
          packages: [{ bundleDirectory: packageDir, workspaceDirectory: packageDir }],
        })
        return { source, after: readFileSync(entry, 'utf8') }
      })
    )
    yield* expect(observed).toEqual({ source: 'export {}\n', after: 'export {}\n' })
  })
})
