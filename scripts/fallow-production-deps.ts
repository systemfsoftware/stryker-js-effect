#!/usr/bin/env -S deno run --config=scripts/deno.json --allow-read=. --allow-write=node_modules/.cache --allow-env --allow-run=bin/fallow,pnpm

import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { workspacePackagePaths } from './workspace-config.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const scratch = join(root, 'node_modules/.cache/fallow-production-deps')
const excluded = new Set([
  'apps/stryker-js',
  'packages/stryker-js-vitest-runner',
  'packages/stryker-js-typescript-checker',
])
const exemptDependencies = new Set(['vitest', '@systemfsoftware/vitest'])
const testPaths = [
  'src/**/__tests__/**',
  'src/**/tests/**',
  'src/**/test/**',
  'src/**/__fixtures__/**',
  'src/**/*.test.*',
  'src/**/*.spec.*',
]

interface PackageManifest {
  readonly dependencies?: Record<string, string>
  readonly peerDependencies?: Record<string, string>
  readonly optionalDependencies?: Record<string, string>
  readonly devDependencies?: Record<string, string>
}

const hasSourceDirectory = async (path: string): Promise<boolean> => {
  try {
    return (await Deno.stat(join(root, path, 'src'))).isDirectory
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) return false
    throw error
  }
}

const coveredPackages: string[] = []
for (const path of workspacePackagePaths()) {
  if (!path.startsWith('apps/') && !path.startsWith('packages/')) continue
  if (excluded.has(path)) continue
  if (await hasSourceDirectory(path)) coveredPackages.push(path)
}

const fallow = 'bin/fallow'
const runFallow = async (path: string, config: string, args: readonly string[]) => {
  const command = [fallow, ...args, '--root', path, '--config', config, '--no-cache'].join(' ')
  const output = await new Deno.Command(fallow, {
    args: [...args, '--root', path, '--config', config, '--no-cache'],
    cwd: root,
    stdout: 'piped',
    stderr: 'piped',
  }).output()
  if (output.success) return undefined
  const decoder = new TextDecoder()
  return `${command}\n${decoder.decode(output.stdout)}${decoder.decode(output.stderr)}`
}

Deno.mkdirSync(scratch, { recursive: true })
const queue = [...coveredPackages]
const failures: string[] = []
try {
  const run = async (): Promise<void> => {
    for (;;) {
      const path = queue.shift()
      if (path === undefined) return
      const manifest = JSON.parse(await Deno.readTextFile(join(root, path, 'package.json'))) as PackageManifest
      const declared = new Set([
        ...Object.keys(manifest.dependencies ?? {}),
        ...Object.keys(manifest.peerDependencies ?? {}),
        ...Object.keys(manifest.optionalDependencies ?? {}),
      ])
      const bannedDependencies = Object.fromEntries(
        Object.keys(manifest.devDependencies ?? {})
          .filter((name) => !exemptDependencies.has(name) && !declared.has(name))
          .map((name) => [
            name,
            {
              reason: 'Production source imports only dependencies, never devDependencies.',
              files: ['src/**'],
              exclude: testPaths,
              ignoreTypeOnly: true,
            },
          ]),
      )
      const config = join(scratch, `${path.replaceAll('/', '-')}.json`)
      await Deno.writeTextFile(
        config,
        JSON.stringify({
          rules: { 'dev-dependencies-in-production': 'error', 'policy-violation': 'error' },
          ignoreDependencies: [...exemptDependencies],
          bannedDependencies,
        }),
      )
      const deadCode = await runFallow(path, config, ['dead-code', '--only-rules', 'dev-dependency-in-production'])
      if (deadCode !== undefined) failures.push(deadCode)
      const policy = await runFallow(path, config, ['architecture', '--only-rules', 'policy-violation'])
      if (policy !== undefined) failures.push(policy)
    }
  }
  await Promise.all(Array.from({ length: 4 }, () => run()))
} finally {
  Deno.removeSync(scratch, { recursive: true })
}

if (failures.length > 0) {
  failures.sort()
  for (const failure of failures) console.error(failure.trimEnd())
  Deno.exit(1)
}
