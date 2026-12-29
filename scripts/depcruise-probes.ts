#!/usr/bin/env -S deno run --config=scripts/deno.json --allow-read=. --allow-write=. --allow-env --allow-run=bin/depcruise,pnpm,git

import { parseArgs } from '@std/cli/parse-args'
import { fromFileUrl, relative } from '@std/path'

import { workflowPropertyRuleExemptions } from '../oxlint-workflow-property-exemptions.ts'
import { packageDirectoryOf } from './workspace-config.ts'

const usage = [
  'usage: depcruise-probes.ts [--help]',
  "Proves every rule in .dependency-cruiser.cjs fires by planting a violation in a folder on the rule's from side,",
  'running depcruise on the planted file alone, deleting the file, and exiting 0 only when the expected rule fired.',
].join('\n')

const args = parseArgs(Deno.args, { boolean: ['help'] })
if (args.help) {
  console.log(usage)
  Deno.exit(0)
}

const root = fromFileUrl(new URL('..', import.meta.url)).replace(/\/$/, '')
const depcruise = `${root}/bin/depcruise`
const config = '.dependency-cruiser.cjs'
const probeExt = '.ts'
const decoder = new TextDecoder()

interface Violation {
  readonly from: string
  readonly rule: { readonly name: string }
}

interface ProbeResult {
  readonly summary: { readonly violations: readonly Violation[] }
}

const cruise = async (files: readonly string[]): Promise<ProbeResult> => {
  const out = await new Deno.Command(depcruise, {
    args: ['--config', config, '--output-type', 'json', ...files],
    cwd: root,
    stdout: 'piped',
    stderr: 'piped',
  }).output()
  const text = decoder.decode(out.stdout)
  if (text.trim() === '') {
    throw new Error(`depcruise produced no JSON: ${decoder.decode(out.stderr)}`)
  }
  return JSON.parse(text) as ProbeResult
}

const onProbe = (result: ProbeResult, files: readonly string[]): readonly Violation[] =>
  result.summary.violations.filter((v) => files.some((f) => v.from === f || v.from.endsWith(`/${f}`)))

interface Probe {
  readonly rule: string
  readonly dir: string
  readonly specifier: string
}

const strykerApp = packageDirectoryOf('@systemfsoftware/stryker-js')
const instrumenter = packageDirectoryOf('@systemfsoftware/stryker-js-instrumenter')
const ignorerKit = packageDirectoryOf('@systemfsoftware/stryker-ignorer-kit')

const probes: readonly Probe[] = [
  {
    rule: 'no-dev-dependency-in-production-code',
    dir: `${instrumenter}/src`,
    specifier: 'oxlint',
  },
  {
    rule: 'package-reaches-no-other-package-internals',
    dir: `${strykerApp}/src/generated`,
    specifier: relative(`${strykerApp}/src/generated`, `${instrumenter}/src/mod`),
  },
  {
    rule: 'ignorer-kit-root-reaches-no-parser',
    dir: `${ignorerKit}/src/generated`,
    specifier: 'oxc-parser',
  },
]

const failures: string[] = []

const WORKFLOW_EXEMPTIONS_FILE = 'oxlint-workflow-property-exemptions.ts'

type MainWorkflowExemptions =
  | { readonly kind: 'present'; readonly paths: ReadonlyArray<string> }
  | { readonly kind: 'missing' }
  | { readonly kind: 'error'; readonly message: string }

const SCRATCH_CACHE = `${root}/node_modules/.cache`
const cleanGitEnv = (): Record<string, string> => {
  const env = Deno.env.toObject()
  for (
    const key of [
      'GIT_DIR',
      'GIT_WORK_TREE',
      'GIT_INDEX_FILE',
      'GIT_COMMON_DIR',
      'GIT_PREFIX',
      'GIT_OBJECT_DIRECTORY',
      'GIT_ALTERNATE_OBJECT_DIRECTORIES',
    ]
  ) delete env[key]
  return env
}

const mainWorkflowExemptions = async (): Promise<MainWorkflowExemptions> => {
  const gitEnv = cleanGitEnv()
  const origin = await new Deno.Command('git', {
    args: ['remote', 'get-url', 'origin'],
    cwd: root,
    env: gitEnv,
    clearEnv: true,
    stdout: 'piped',
    stderr: 'piped',
  }).output()
  if (origin.code !== 0) {
    return {
      kind: 'error',
      message: `could not read the origin URL to check ${WORKFLOW_EXEMPTIONS_FILE}; run git remote add origin <url> (${
        decoder.decode(origin.stderr).trim()
      })`,
    }
  }
  const originUrl = decoder.decode(origin.stdout).trim()
  if (originUrl === '') {
    return {
      kind: 'error',
      message: `origin has no URL to check ${WORKFLOW_EXEMPTIONS_FILE}; run git remote add origin <url>`,
    }
  }
  await Deno.mkdir(SCRATCH_CACHE, { recursive: true })
  const scratch = await Deno.makeTempDir({ dir: SCRATCH_CACHE, prefix: 'depcruise-probes-main-' })
  try {
    for (
      const args of [
        ['init', '--bare', '-q', scratch],
        ['-C', scratch, 'remote', 'add', 'origin', originUrl],
        ['-C', scratch, 'config', 'remote.origin.promisor', 'true'],
        ['-C', scratch, 'config', 'remote.origin.partialclonefilter', 'blob:none'],
      ]
    ) {
      const setup = await new Deno.Command('git', {
        args,
        cwd: root,
        env: gitEnv,
        clearEnv: true,
        stdout: 'piped',
        stderr: 'piped',
      }).output()
      if (setup.code !== 0) {
        return {
          kind: 'error',
          message:
            `could not create a scratch repository to check ${WORKFLOW_EXEMPTIONS_FILE}; run git ls-remote origin main (${
              decoder.decode(setup.stderr).trim()
            })`,
        }
      }
    }
    const fetch = await new Deno.Command('git', {
      args: ['-C', scratch, 'fetch', '--depth=1', '--filter=blob:none', originUrl, 'main'],
      cwd: root,
      env: gitEnv,
      clearEnv: true,
      stdout: 'piped',
      stderr: 'piped',
    }).output()
    if (fetch.code !== 0) {
      return {
        kind: 'error',
        message: `could not fetch main to check ${WORKFLOW_EXEMPTIONS_FILE}; run git ls-remote origin main (${
          decoder.decode(fetch.stderr).trim()
        })`,
      }
    }
    const tree = await new Deno.Command('git', {
      args: ['-C', scratch, 'ls-tree', '--name-only', 'FETCH_HEAD', '--', WORKFLOW_EXEMPTIONS_FILE],
      cwd: root,
      env: gitEnv,
      clearEnv: true,
      stdout: 'piped',
      stderr: 'piped',
    }).output()
    if (tree.code !== 0) {
      return {
        kind: 'error',
        message: `could not inspect main for ${WORKFLOW_EXEMPTIONS_FILE}; run git ls-remote origin main (${
          decoder.decode(tree.stderr).trim()
        })`,
      }
    }
    if (decoder.decode(tree.stdout).trim() === '') return { kind: 'missing' }
    const out = await new Deno.Command('git', {
      args: ['-C', scratch, 'show', `FETCH_HEAD:${WORKFLOW_EXEMPTIONS_FILE}`],
      cwd: root,
      env: gitEnv,
      clearEnv: true,
      stdout: 'piped',
      stderr: 'piped',
    }).output()
    if (out.code !== 0) {
      return {
        kind: 'error',
        message: `could not read ${WORKFLOW_EXEMPTIONS_FILE} from main; run git ls-remote origin main (${
          decoder.decode(out.stderr).trim()
        })`,
      }
    }
    const source = decoder.decode(out.stdout)
    return { kind: 'present', paths: [...source.matchAll(/'([^']+\.test\.ts)'/g)].map((match) => match[1]!) }
  } finally {
    await Deno.remove(scratch, { recursive: true }).catch(() => {})
  }
}

const checkWorkflowExemptions = async (): Promise<readonly string[]> => {
  const main = await mainWorkflowExemptions()
  const found: string[] = []
  if (main.kind === 'error') found.push(main.message)
  for (const path of workflowPropertyRuleExemptions) {
    const exists = await Deno.stat(`${root}/${path}`).then(() => true, () => false)
    if (!exists) {
      found.push(
        `${path} is on the workflow rule exemption list but no longer exists; delete its line from ${WORKFLOW_EXEMPTIONS_FILE}`,
      )
    }
    if (main.kind === 'present' && !main.paths.includes(path)) {
      found.push(
        `${path} is on the workflow rule exemption list but not on main's copy; draw only the workflow's command, or make it a plain unit test`,
      )
    }
  }
  return found
}

failures.push(...await checkWorkflowExemptions())

const removePlanted = async (rel: string): Promise<void> => {
  await Deno.remove(`${root}/${rel}`).catch((error) => {
    if (!(error instanceof Deno.errors.NotFound)) throw error
  })
}

for (const probe of probes) {
  const rel = `${probe.dir}/__boundary_probe__${probeExt}`
  const file = `${root}/${rel}`
  try {
    await Deno.mkdir(`${root}/${probe.dir}`, { recursive: true })
    await Deno.writeTextFile(file, `import ${JSON.stringify(probe.specifier)}\nexport {}\n`, { createNew: true })
  } catch (error) {
    console.error(`cannot write ${rel} (delete a leftover from an interrupted run by hand): ${error}`)
    Deno.exit(2)
  }
  try {
    const violations = onProbe(await cruise([rel]), [rel])
    const names = violations.map((v) => v.rule.name)
    if (names.includes(probe.rule)) {
      console.log(`fired ${probe.rule} for ${rel} importing ${probe.specifier}`)
    } else {
      failures.push(
        `${probe.rule} did not fire for ${rel} importing ${probe.specifier} (reported ${
          names.length === 0 ? 'nothing' : names.join('; ')
        })`,
      )
    }
  } catch (error) {
    throw new Error(`depcruise failed for ${rel}: ${error instanceof Error ? error.message : String(error)}`)
  } finally {
    await removePlanted(rel)
    await Deno.remove(`${root}/${probe.dir}`).catch(() => {})
  }
}

if (failures.length > 0) {
  for (const failure of failures) console.error(`OPEN: ${failure}`)
  Deno.exit(1)
}
console.log(`every rule fired: ${probes.length} probes passed`)
