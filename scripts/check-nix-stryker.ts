#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const reproduce = 'pnpm check:nix'
const runTimeoutMs = 5 * 60_000
const buildTimeoutMs = 30 * 60_000

const fail = (reason: string, output?: string): never => {
  console.log(
    `::error title=flake-stryker::Our repositories run the stryker command built by nix build .#stryker, and this check failed: ${reason}. Reproduce with: ${reproduce}`,
  )
  if (output !== undefined && output.trim() !== '') {
    console.error(output.trimEnd())
  }
  process.exit(1)
}

interface CommandOutcome {
  readonly status: number | null
  readonly stdout: string
  readonly stderr: string
  readonly error?: Error
}

const run = (
  command: string,
  args: readonly string[],
  options: { readonly cwd: string; readonly env?: Record<string, string | undefined>; readonly timeout?: number },
): CommandOutcome => {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    encoding: 'utf8',
    env: options.env ?? process.env,
    timeout: options.timeout,
  })
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    ...(result.error === undefined ? {} : { error: result.error }),
  }
}

const outputOf = (outcome: CommandOutcome): string =>
  [outcome.stdout, outcome.stderr].filter((text) => text !== '').join('\n')

const build = run('nix', ['build', '--no-link', '--print-out-paths', '.#stryker'], {
  cwd: repositoryRoot,
  timeout: buildTimeoutMs,
})
if (build.error !== undefined) {
  fail(`nix build .#stryker could not run: ${build.error.message}`, outputOf(build))
}
if (build.status !== 0) {
  fail(`nix build .#stryker exited with ${build.status ?? 'no status'}`, outputOf(build))
}
const storePath = build.stdout
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line !== '')
  .at(-1)
if (storePath === undefined || !storePath.startsWith('/nix/store/')) {
  fail('nix build .#stryker printed no store path', outputOf(build))
}

const project = mkdtempSync(join(tmpdir(), 'sn-'))
let failure: { readonly reason: string; readonly output?: string } | undefined
let summary = ''

const config = `export default {
  testRunner: 'vitest',
  plugins: ['@systemfsoftware/stryker-js-vitest-runner'],
  checkers: [{ plugin: '@systemfsoftware/stryker-js-typescript-checker' }],
  testFiles: ['src/add.test.ts'],
  mutate: ['src/add.ts'],
  reporters: ['json'],
  incremental: false,
  cleanTempDir: 'always',
  thresholds: { high: 0, low: 0, break: 0 },
}
`

try {
  mkdirSync(join(project, 'src'), { recursive: true })
  mkdirSync(join(project, 'node_modules'), { recursive: true })
  const require = createRequire(new URL('../test/integration/package.json', import.meta.url))
  symlinkSync(dirname(require.resolve('vitest/package.json')), join(project, 'node_modules', 'vitest'), 'dir')
  writeFileSync(
    join(project, 'package.json'),
    `${JSON.stringify({ name: 'stryker-nix-check', private: true, type: 'module' }, null, 2)}\n`,
  )
  writeFileSync(
    join(project, 'tsconfig.json'),
    `${
      JSON.stringify(
        {
          compilerOptions: {
            module: 'NodeNext',
            moduleResolution: 'NodeNext',
            target: 'ES2022',
            strict: true,
            noEmit: true,
            skipLibCheck: true,
            types: [],
          },
          include: ['src'],
        },
        null,
        2,
      )
    }\n`,
  )
  writeFileSync(
    join(project, 'src', 'add.ts'),
    'export function add(a: number, b: number): number {\n  return a + b\n}\n',
  )
  writeFileSync(
    join(project, 'src', 'add.test.ts'),
    "import { expect, test } from 'vitest'\n\nimport { add } from './add.js'\n\ntest('add sums its operands', () => {\n  expect(add(2, 3)).toBe(5)\n  expect(add(-1, 1)).toBe(0)\n})\n",
  )
  writeFileSync(join(project, 'stryker.config.mjs'), config)

  const stryker = run(join(storePath, 'bin', 'stryker'), ['run'], {
    cwd: project,
    env: {
      ...process.env,
      ...(process.env['GITHUB_ACTIONS'] === 'true' ? {} : { ALLOW_LOCAL_MUTATION: '1' }),
    },
    timeout: runTimeoutMs,
  })
  if (stryker.error !== undefined) {
    failure = { reason: `the built stryker command could not run: ${stryker.error.message}`, output: outputOf(stryker) }
  } else if (stryker.status !== 0) {
    failure = {
      reason: `the built stryker command exited with ${stryker.status ?? 'no status'}`,
      output: outputOf(stryker),
    }
  } else {
    try {
      const report = JSON.parse(readFileSync(join(project, 'reports', 'mutation', 'mutation.json'), 'utf8')) as {
        readonly files?: Record<string, { readonly mutants?: ReadonlyArray<{ readonly status?: string }> }>
      }
      const mutants = report.files?.['src/add.ts']?.mutants ?? []
      const killed = mutants.filter((mutant) => mutant.status === 'Killed').length
      const compileErrors = mutants.filter((mutant) => mutant.status === 'CompileError').length
      if (killed === 0 || compileErrors === 0) {
        failure = {
          reason:
            `the built stryker command did not exercise both plugins (${killed} killed, ${compileErrors} compile errors)`,
          output: outputOf(stryker),
        }
      } else {
        summary = `${killed} killed, ${compileErrors} compile errors`
      }
    } catch (error) {
      failure = {
        reason: `reading the mutation report failed: ${error instanceof Error ? error.message : String(error)}`,
        output: outputOf(stryker),
      }
    }
  }
} catch (error) {
  failure = { reason: `setting up the small project failed: ${error instanceof Error ? error.message : String(error)}` }
} finally {
  rmSync(project, { recursive: true, force: true })
}

if (failure !== undefined) {
  fail(failure.reason, failure.output)
}
console.log(`flake stryker check passed: ${storePath}/bin/stryker ran on the small project (${summary}).`)
