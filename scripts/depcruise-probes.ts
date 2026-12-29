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

const mainWorkflowExemptions = async (): Promise<ReadonlyArray<string> | undefined> => {
  const out = await new Deno.Command('git', {
    args: ['show', `origin/main:${WORKFLOW_EXEMPTIONS_FILE}`],
    cwd: root,
    stdout: 'piped',
    stderr: 'piped',
  }).output()
  if (out.code !== 0) return undefined
  const source = decoder.decode(out.stdout)
  return [...source.matchAll(/'([^']+\.test\.ts)'/g)].map((match) => match[1]!)
}

const checkWorkflowExemptions = async (): Promise<readonly string[]> => {
  const main = await mainWorkflowExemptions()
  const found: string[] = []
  for (const path of workflowPropertyRuleExemptions) {
    const exists = await Deno.stat(`${root}/${path}`).then(() => true, () => false)
    if (!exists) {
      found.push(
        `${path} is on the workflow rule exemption list but no longer exists; delete its line from ${WORKFLOW_EXEMPTIONS_FILE}`,
      )
    }
    if (main !== undefined && !main.includes(path)) {
      found.push(
        `${path} is on the workflow rule exemption list but not on origin/main's copy; draw only the workflow's command, or make it a plain unit test`,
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
