# stryker-js-effect

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Effect: 4.x](https://img.shields.io/badge/Effect-4.0_RC-purple.svg)](https://effect.website)
[![CI](https://github.com/systemfsoftware/stryker-js-effect/actions/workflows/release.yml/badge.svg)](https://github.com/systemfsoftware/stryker-js-effect/actions)

> 🔬 **stryker-js-effect** is an Effect 4 mutation testing framework for TypeScript and JavaScript that replaces slow process-forking runners with in-process worker-thread execution, standard ESM plugin resolution, and real-time NDJSON event streams.

Stryker introduces synthetic bugs (mutants) into source code to verify whether test suites catch behavioral regressions or merely pad line coverage metrics.

```bash
pnpm add -D @systemfsoftware/stryker-js @systemfsoftware/stryker-js-vitest-runner vitest
node node_modules/@systemfsoftware/stryker-js/dist/main.mjs run
```

The default `vm` runner loads your suites through your project's `vitest`, so `vitest` must be installed next to your tests.

---

## 🎯 What is Mutation Testing?

Code coverage measures which lines execute during tests, but cannot prove test assertions detect broken logic. Mutation testing validates test suite efficacy by injecting targeted faults:

- 💀 **Killed**: A test fails when a mutant activates. The test suite successfully verified behavior.
- 🧟 **Survived**: Tests pass despite corrupted logic. An untested boundary or dead code path exists.
- ⏳ **Timeout**: The mutant caused an infinite loop or resource deadlock.
- 🚫 **No Coverage**: No test touched the mutated statement during the initial dry-run baseline.

A high mutation score guarantees test assertions catch regressions rather than just walking code paths.

---

## ⚡ Dual-Engine Workflow: In-Process `vm` vs Vitest Worker Sandbox

Mutation testing feedback latency slows down local development when every mutant forks new child processes. Stryker JS Effect provides a dual execution architecture configured through `defineConfig`:

1. **Local Developer Loop (`testRunner: 'vm'`)**: The default runner. Runs your Vitest suites in-process in a worker thread per test runner, loading each test file as native ESM through Node's module hooks. No child process and no bundler step; the matchers, mocks, and snapshots come from the `vitest` installed in your project.
2. **CI Regression Gate (`testRunner: 'vitest'`)**: Executes integration suites in isolated Vitest worker threads with per-test coverage analysis.

```ts
import { defineConfig } from '@systemfsoftware/stryker-js/config'

export default defineConfig(({ isCi }) => ({
  // In-process vm locally for instant feedback; isolated Vitest workers in CI
  testRunner: isCi ? 'vitest' : 'vm',
  checkers: ['typescript'],
  plugins: [
    '@systemfsoftware/stryker-js-vitest-runner',
    '@systemfsoftware/stryker-js-typescript-checker',
  ],
  testFiles: ['test/**/*.test.ts', 'src/**/__tests__/**/*.test.ts'],
  mutate: [
    'src/**/*.ts',
    '!src/**/*.test.ts',
    '!src/**/__tests__/**',
    '!src/**/*.d.ts',
  ],
  incremental: !isCi,
  thresholds: {
    high: 90,
    low: 70,
    break: 80,
  },
}))
```

---

## 🚀 Installation & Setup

Install the core CLI engine alongside the runner and checker plugins required for your environment:

```bash
pnpm add -D @systemfsoftware/stryker-js \
  @systemfsoftware/stryker-js-vitest-runner \
  @systemfsoftware/stryker-js-typescript-checker
```

With Nix, the flake's `stryker` package is the same command with its own Node and these plugins already inside:

```bash
nix build github:systemfsoftware/stryker-js-effect#stryker
./result/bin/stryker run
```

### Scenario A: Vitest Runner (Standard CI / Sandbox Isolation)

Recommended for integration suites requiring full Vitest mocking APIs, DOM emulation, or browser runners:

```ts
import { defineConfig } from '@systemfsoftware/stryker-js/config'

export default defineConfig({
  testRunner: 'vitest',
  checkers: ['typescript'],
  plugins: [
    '@systemfsoftware/stryker-js-vitest-runner',
    '@systemfsoftware/stryker-js-typescript-checker',
  ],
  mutate: ['src/**/*.ts', '!src/**/*.test.ts', '!src/**/*.d.ts'],
})
```

### Scenario B: In-Process `vm` Runner (Instant Local Feedback)

Runs Vitest suites in-process in a worker thread, with no child process and no bundler step. It needs `vitest` installed in your project and reads your `vitest.config.*` through that install. With no `testFiles` set, it discovers `**/*.{test,spec}.*` files next to your mutated code:

```bash
pnpm add -D @systemfsoftware/stryker-js @systemfsoftware/stryker-js-typescript-checker
```

```ts
import { defineConfig } from '@systemfsoftware/stryker-js/config'

export default defineConfig({
  testRunner: 'vm',
  checkers: ['typescript'],
  plugins: [
    '@systemfsoftware/stryker-js-typescript-checker',
  ],
  testFiles: ['test/**/*.test.ts'],
  mutate: ['src/**/*.ts', '!src/**/*.test.ts'],
})
```

### Scenario C: Shell Command Runner (Zero Plugin Fallback)

Execute any test framework (Jest, Mocha, Node test runner) via custom shell commands:

```ts
import { defineConfig } from '@systemfsoftware/stryker-js/config'

export default defineConfig({
  testRunner: 'command',
  commandRunner: {
    command: 'pnpm test',
  },
  mutate: ['src/**/*.ts', '!src/**/*.test.ts'],
})
```

---

## 🧩 Framework Plugins: Angular, Vue, and Svelte Files

`.html`, `.htm`, `.vue`, and `.svelte` files are not instrumented by the core —
a framework plugin package claims them. Install the package for your framework
and add its package name to `plugins`:

```bash
pnpm add -D @systemfsoftware/stryker-js-angular # .html, .htm, .vue
# or
pnpm add -D @systemfsoftware/stryker-js-svelte # .svelte (Svelte 5 only)
```

```ts
import { defineConfig } from '@systemfsoftware/stryker-js/config'

export default defineConfig({
  testRunner: 'vitest',
  plugins: ['@systemfsoftware/stryker-js-angular'],
  mutate: ['src/**/*.html', 'src/**/*.vue'],
})
```

The Angular plugin instruments the embedded `<script>` regions of a file and leaves
template expressions untouched; the Svelte plugin also mutates template expressions. A file whose extension no loaded
plugin claims is skipped and the run continues; the skip reason names the plugin
package to add, even when that package is already installed. Every framework
plugin package declares the extensions it claims in its `package.json`
(`"strykerFramework": { "extensions": [...] }`), and the host reads that field
from the project's installed dependencies to name the package without importing
it. A plugin whose peer cannot serve the run refuses instead of loading —
`PeerMissing` (peer not installed), `PeerVersionUnsupported` (outside the
supported range), or `PeerUnrecognized` (it resolved but does not export what
the plugin needs) — and every refusal is a configuration error (exit code `2`).
For Angular, pair the plugin with `@systemfsoftware/stryker-ignorer-angular` so
signal-configuration mutants are ignored. The Svelte plugin is Svelte 5 only
(`svelte` peer `^5.0.0`).

## 🛠️ Configuration Recipes

### Monorepo Quality Gate with Effect Schema AST Ignorers

Filter false survivors in declarative schemas and in-source Vitest blocks to enforce strict 100% mutation thresholds:

```bash
pnpm add -D @systemfsoftware/stryker-js \
  @systemfsoftware/stryker-js-vitest-runner \
  @systemfsoftware/stryker-js-typescript-checker \
  @systemfsoftware/stryker-ignorer-effect-schema-declarations \
  @systemfsoftware/stryker-ignorer-in-source-vitest-block
```

```ts
import { defineConfig } from '@systemfsoftware/stryker-js/config'

export default defineConfig(({ isCi }) => ({
  testRunner: 'vitest',
  checkers: ['typescript'],
  plugins: [
    '@systemfsoftware/stryker-js-vitest-runner',
    '@systemfsoftware/stryker-js-typescript-checker',
    '@systemfsoftware/stryker-ignorer-effect-schema-declarations',
    '@systemfsoftware/stryker-ignorer-in-source-vitest-block',
  ],
  ignorers: [
    'effect-schema-declarations',
    'in-source-vitest-block',
  ],
  mutate: [
    'src/**/*.ts',
    '!src/**/__tests__/**',
    '!src/**/*.d.ts',
  ],
  reporters: isCi ? ['progress', 'clear-text'] : ['progress', 'clear-text', 'html'],
  concurrency: isCi ? 2 : 4,
  thresholds: {
    high: 100,
    low: 90,
    break: 100,
  },
}))
```

### Environment-Aware Configuration

`defineConfig` accepts a callback instead of a static object. It receives a `ConfigEnv` of `{ command, isDryRun, mode, isCi }`, where `command` is `'run'` or `'merge'` and `mode` is the resolved output mode:

```ts
import { defineConfig } from '@systemfsoftware/stryker-js/config'

export default defineConfig(({ command, isCi, isDryRun }) => ({
  testRunner: 'vitest',
  plugins: ['@systemfsoftware/stryker-js-vitest-runner'],
  mutate: ['src/**/*.ts', '!src/**/*.test.ts'],
  // Keep the incremental cache locally; CI starts from a clean state every time
  incremental: !isCi && command === 'run' && !isDryRun,
}))
```

---

## ⚡ Key Differentiators vs Upstream StrykerJS

stryker-js-effect is an architectural fork built on Effect 4 primitives rather than a backwards-compatible wrapper:

| Capability               | Upstream StrykerJS (`@stryker-mutator/core`) | stryker-js-effect (`@systemfsoftware/stryker-js`)                            |
| ------------------------ | -------------------------------------------- | ---------------------------------------------------------------------------- |
| **Plugin Resolution**    | Dynamic string paths in `node_modules`       | Standard ESM resolution from the project: package names or `file:` URLs      |
| **Output Protocol**      | Terminal string formatting & TUI progress    | Machine-readable real-time NDJSON event stream on `stdout`                   |
| **Aborted Runs**         | Signal cancellation loses partial data       | Emits partial reports containing every settled mutant up to interrupt        |
| **Incremental State**    | Invalidation prone on unexpected exits       | Schema-validated cache files surviving process termination                   |
| **Parser Engine**        | Legacy Babel parser pipeline                 | OXC parser AST mutation with TypeScript 7 native syntax                      |
| **Execution Model**      | Persistent worker process pools              | In-process worker-thread `vm` runner loading native ESM suites with zero IPC |
| **Runtime Architecture** | Imperative event callbacks                   | Pure functional Effect 4 runtime with typed defect channels                  |

---

## 📖 Configuration Reference

| Option                    | Type                            | Default                                                                                                      | Description                                                                                                                                                                                                                                                                                                 |
| ------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mutate`                  | `string[]`                      | `['{src,lib}/**/!(*.+(s\|S)pec\|*.+(t\|T)est).+(cjs\|mjs\|js\|ts\|mts\|cts\|jsx\|tsx)', '!**/__tests__/**']` | Target source files for mutation testing. Prefix with `!` to exclude test suites or declaration files.                                                                                                                                                                                                      |
| `testRunner`              | `'command' \| 'vitest' \| 'vm'` | `'vm'`                                                                                                       | Test execution engine. `vm` (the default) runs Vitest suites in-process in a worker thread; use `'vitest'` for full test runner isolation.                                                                                                                                                                  |
| `plugins`                 | `string[]`                      | `[]`                                                                                                         | Plugin packages to load: bare package names resolved from the project, or explicit `file:` URLs.                                                                                                                                                                                                            |
| `checkers`                | `string[]`                      | `[]`                                                                                                         | Pre-test type checking plugins (`['typescript']`) that discard uncompilable mutants before running tests.                                                                                                                                                                                                   |
| `ignorers`                | `string[]`                      | `[]`                                                                                                         | Registered AST ignorer rules that skip equivalent or unobservable mutants.                                                                                                                                                                                                                                  |
| `concurrency`             | `number`                        | `CPU cores - 1`                                                                                              | Maximum parallel worker threads or child processes.                                                                                                                                                                                                                                                         |
| `reporters`               | `string[]`                      | `['progress', 'clear-text', 'html']`                                                                         | Output formatters. The `html` reporter writes an interactive web report to `reports/mutation/`.                                                                                                                                                                                                             |
| `thresholds`              | `{ high, low, break }`          | `{ high: 80, low: 60, break: null }`                                                                         | Minimum mutation score gates. Exits with non-zero exit code `1` if the final score falls below `break`.                                                                                                                                                                                                     |
| `incremental`             | `boolean`                       | `true`                                                                                                       | Caches test results in `reports/stryker-incremental.json` and re-uses the verdict of an unchanged mutant whose covering tests are unchanged. Pass `--full` to re-verify every mutant.                                                                                                                       |
| `incrementalSources`      | `string[]`                      | `[]`                                                                                                         | Extra report globs unioned with `incrementalFile`, so verdicts from other shards, paths, or machines are reused when their content keys match.                                                                                                                                                              |
| `since`                   | `string`                        | unset                                                                                                        | Scope `stryker run` and `stryker plan` to lines changed since a git ref, intersected with `mutate`; `--since` wins over this value, and `stryker plan` reads it from the root config only. Falls back to a full run when the Stryker config, a test-runner config, `package.json`, or the lockfile changed. |
| `mutator.mutantSetPolicy` | `'default' \| 'full'`           | `'default'`                                                                                                  | `default` suppresses mutants a rule proves redundant, naming the rule id; `full` keeps every variant.                                                                                                                                                                                                       |
| `surfacing`               | `{ perLine, perFile }`          | `{ perLine: 1, perFile: 7 }`                                                                                 | How many survivors reach the review surfaces and SARIF. Every verdict is still computed and stored.                                                                                                                                                                                                         |
| `survivorsPriorReport`    | `string`                        | `'reports/mutation-report.json'`                                                                             | Path to prior report when running targeted survivor re-runs.                                                                                                                                                                                                                                                |

---

## 🚦 Classified CLI Exit Codes

Stryker returns distinct exit codes to allow CI pipelines and AI coding agents to branch deterministically:

| Exit Code | Classification         | Meaning                                                                                                                             |
| --------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `0`       | Success                | Mutation score met or exceeded configured `thresholds.break`.                                                                       |
| `1`       | Score Threshold Failed | Mutation score fell below required `thresholds.break`; `stryker gate` judges each project of a merged report against its own break. |
| `2`       | Configuration Error    | Invalid configuration file, unsupported schema, or missing plugin URL.                                                              |
| `3`       | Runtime Error          | Test runner crashed or instrumenter encountered invalid syntax.                                                                     |
| `4`       | Internal Engine Error  | Unhandled engine defect or unexpected platform fault.                                                                               |
| `128 + n` | POSIX Process Signal   | Terminated by operating system signal `n` (for example, `130` for `SIGINT` / `Ctrl+C`).                                             |

---

## 📡 Real-Time NDJSON Machine Output

A piped `stdout` is human output, exactly like a terminal. Machine consumers ask for the stream explicitly with `--json` (or `STRYKER_MODE=machine`):

```console
$ stryker run --json
{"_tag":"stream","schemaVersion":"9.0","runId":"06GDK68202ZB44HJQQ270G8WQ4","mode":"machine","signal":"flag"}
{"_tag":"phase","phase":"prepare","elapsedMs":115}
{"_tag":"plan","total":7,"shardPlan":null}
{"_tag":"mutant","id":"3f9a1c0b7e2d4a65","file":"src/calc.ts","location":{"start":{"line":1,"column":61},"end":{"line":1,"column":73}},"mutator":"ArithmeticOperator","replacement":"left - right","completed":1,"total":7,"static":false,"cost":{"fixedOverheadMs":4,"testBodyMs":11,"testsExecuted":2,"shared":false},"subsumption":null,"status":"Killed","statusReason":null}
{"_tag":"mutant","id":"a07c52e91d3b6f48","file":"src/calc.ts","location":{"start":{"line":5,"column":3},"end":{"line":5,"column":31}},"mutator":"StringLiteral","replacement":"\"\"","completed":2,"total":7,"static":false,"cost":null,"subsumption":null,"status":"Ignored","statusReason":"arid-logging: console.log"}
{"_tag":"verdict","schemaVersion":"9.0","runId":"06GDK68202ZB44HJQQ270G8WQ4","mode":"machine","signal":"flag","score":83.33333333333333,"thresholds":{"high":100,"low":80,"break":null},"reportFile":"reports/mutation/mutation.json","counts":{"pending":0,"killed":5,"timeout":0,"survived":1,"noCoverage":0,"runtimeErrors":0,"compileErrors":0,"ignored":1},"mutants":[{"id":"5b2e8d17c4a90f36","file":"src/calc.ts","location":{"start":{"line":3,"column":55},"end":{"line":3,"column":64}},"mutator":"EqualityOperator","replacement":"value >= 0","status":"Survived"}],"scope":"full","mutantSetPolicy":"default","phaseDurations":{"prepare":115,"instrument":42,"dry-run":380,"mutation-test":1210},"static":{"count":0,"costMs":0},"budget":{"predictedSeconds":1.4,"actualSeconds":1.21}}
```

Under `--json`, `stdout` carries wire records and nothing else — progress status lines and log output stay on `stderr`. In both modes the same records are also written to the `progressStreamFile` (`--progressStreamFile`, or for `stryker run` also the config file, default `reports/mutation-stream.jsonl`), the artifact `stryker merge` rebuilds partial reports from. An existing file there whose first line is neither a Stryker run event record, a `stream` header of any schema version (a `stream` object carrying string `schemaVersion` and `runId`) nor, as the whole file, an unterminated line that opens like one and reads as the unfinished start of a JSON value (what a run that died mid-write leaves) is never overwritten, and only the first 1 MiB is read, so a first line still unterminated after 1 MiB is no record; that case, and a file that cannot be opened or written, is logged as `stryker.output.drain_file_failed` while `stdout` keeps every record.

---

## 🧭 Review, CI, and Agent Surfaces

Review and automation surfaces ship as subcommands, so a pipeline or an agent reads a command's output instead of parsing a report:

| Command                                                   | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stryker run --since <ref>`                               | Scopes the run to lines changed since a git ref (the merge base, plus uncommitted changes) intersected with `mutate`. Falls back to a full run when the Stryker config, a test-runner config, `package.json`, or the lockfile changed.                                                                                                                                                                                                                                                 |
| `stryker plan --since <ref>`                              | Plans only the mutants on lines changed since a git ref and records the scope in the plan (written to `--out <file>`, else stdout): `DiffScoped`, or `FullScope` naming the change that widened it. `stryker run --plan <file> --shard k/N` refuses a scoped plan made at another commit, or after a scheduled file changed, and exits `2`.                                                                                                                                            |
| `stryker run --mutant <id,...>`                           | Re-runs named mutants from the previous report, restricted to their files, reporting each one's status, covering tests, killing test, and a `stryker run --mutant <id>` reproducer. Exits `2` naming an id the report does not list.                                                                                                                                                                                                                                                   |
| `stryker gate --baseline <file>`                          | Fails on survivors absent from a committed baseline and tallies the mutants the run did not settle. `--update-baseline` rewrites the baseline with exactly the finished report's survivors instead of failing on them. After the baseline and budget checks, the gate exits `1` (`score-below-break`) if any project, including each project of a merged sharded report, scores below the `thresholds.break` in that project's own config; an updated baseline is still written first. |
| `stryker compare --baseline <file> --fresh <file>`        | Names every mutant whose status differs between two reports. `--noise <file>` subtracts ids the engine already disagrees with itself on; a remaining mismatch exits `1`.                                                                                                                                                                                                                                                                                                               |
| `stryker annotate [--baseline <file>]`                    | Prints GitHub workflow annotations at the location of each surfaced survivor. With a baseline, only survivors absent from it are annotated.                                                                                                                                                                                                                                                                                                                                            |
| `stryker serve stdio\|socket`                             | Serves the Mutation Server Protocol over stdio or a socket. `--port` is required for `socket`, and `--address` defaults to `localhost`.                                                                                                                                                                                                                                                                                                                                                |
| `stryker mcp`                                             | Serves an MCP server over stdio: list survivors, show a mutant's diff and covering tests, re-run a mutant, and record whether it was worth acting on.                                                                                                                                                                                                                                                                                                                                  |
| `stryker feedback <id> --useful\|--not-useful [--reason]` | Records whether a surfaced survivor was worth acting on, as one `feedback` line in the report directory.                                                                                                                                                                                                                                                                                                                                                                               |

Add the `sarif` reporter (`reporters: ['sarif']`) and a run writes `reports/mutation/mutation.sarif` beside the JSON report: SARIF 2.1.0 with each mutant's content id as the fingerprint, survivors as `warning`, and no-coverage mutants as `note`. Every run also writes `reports/mutation/reproducers.json`: one entry per mutant in the report, holding its mutated-lines diff and the `stryker run --mutant <id>` command that reproduces it.

By default `mutator.mutantSetPolicy` drops mutants a rule can prove redundant — the complement of a kept ordering mutant (`a >= b` beside `a <= b` for `a < b`, reported with a `subsumption` reference to its dominator and run after all when that dominator does not run), replacements equal to the original code, and duplicates already planted at the site — and names the rule id in the mutant's report entry. `mutator: { mutantSetPolicy: 'full' }` keeps every variant. `surfacing` caps how many survivors reach review surfaces and SARIF without changing what the engine computes.

### Verdict reuse that survives a release

The incremental cache is keyed by content, not by position: a mutant's id, the import-closure digest of its covering tests, the run inputs, a digest of the engine's installed files, and the mutant-set policy. Nothing in the key names a shard, branch, report path, or machine, so shard reports union and a verdict computed on one is reused on another when its inputs are identical. A verdict written by another build of the engine is refused as `semanticsChanged`. `incrementalSources` adds globs of further reports to union beside `incrementalFile`, and each run reports a `reuse` line with the verdicts it reused, ran, and refused, by reason.

An unchanged project also reuses the persisted initial test run instead of running it again. The fresh dry run runs twice to find flaky tests, and a mutant whose covering test is flaky — or a static mutant — is re-tested rather than trusted. Every `mutant` line carries a `static` flag and a measured `cost` (`fixedOverheadMs`, `testBodyMs`, `testsExecuted`, `shared`), and the final `verdict` adds the static-mutant aggregate as `{ count, costMs }`.

---

## 📦 Workspace Packages

| Package                                                                                                       | Purpose                                                                                           |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| [`@systemfsoftware/stryker-js`](apps/stryker-js)                                                              | Flagship CLI binary, run engine, and `./config` authoring surface (`defineConfig`, `mergeConfig`) |
| [`@systemfsoftware/stryker-js-vitest-runner`](packages/stryker-js-vitest-runner)                              | Vitest test runner plugin with sandbox isolation and per-test coverage analysis                   |
| [`@systemfsoftware/stryker-js-typescript-checker`](packages/stryker-js-typescript-checker)                    | TypeScript type checker plugin rejecting uncompilable mutants before running tests                |
| [`@systemfsoftware/stryker-js-html-reporter`](packages/stryker-js-html-reporter)                              | Interactive HTML mutation report generator (`reports/mutation/index.html`)                        |
| [`@systemfsoftware/stryker-js-angular`](packages/frameworks/angular)                                          | Framework plugin instrumenting `.html`, `.htm`, and `.vue` script regions                         |
| [`@systemfsoftware/stryker-js-svelte`](packages/frameworks/svelte)                                            | Framework plugin instrumenting Svelte 5 `.svelte` scripts and template expressions                |
| [`@systemfsoftware/stryker-framework-interface`](packages/frameworks/interface)                               | Types-only `Framework` contract a framework plugin implements                                     |
| [`@systemfsoftware/stryker-ignorer-kit`](packages/ignorers/kit)                                               | Authoring kit (`defineIgnorer`) and test harness (`testIgnorer`) for custom ignorers              |
| [`@systemfsoftware/stryker-ignorer-interface`](packages/ignorers/interface)                                   | AST node types and `Ignorer` contract                                                             |
| [`@systemfsoftware/stryker-ignorer-effect-schema-declarations`](packages/ignorers/effect-schema-declarations) | Ignorer filtering equivalent mutants on Effect Schema and Brand declarations                      |
| [`@systemfsoftware/stryker-ignorer-in-source-vitest-block`](packages/ignorers/in-source-vitest-block)         | Ignorer removing unreachable mutants inside `if (import.meta.vitest)` blocks                      |

---

## ❓ Frequently Asked Questions

<details>
<summary>How are plugins found?</summary>

List each plugin in `plugins` by its package name. The name is resolved from your project's own dependencies through the package's `exports`, never by scanning `node_modules`, so only packages you list are loaded. An explicit `file:` URL also works for a local build.

</details>

<details>
<summary>How do I avoid testing files that have not changed?</summary>

Enable incremental mutation caching by setting `incremental: true` in `stryker.config.ts`. Stryker caches test outcomes in `reports/stryker-incremental.json` and skips running tests against mutants in unchanged files.

</details>

<details>
<summary>Why choose the in-process `vm` runner (`testRunner: 'vm'`) over Vitest?</summary>

The in-process `vm` runner executes your Vitest suites in one worker thread per test runner, loading each test file as native ESM without spawning a child process or running a bundler. It reads your `vitest.config.*` through your project's `vitest` install and, with no `testFiles` set, discovers `**/*.{test,spec}.*` files itself. Use `testRunner: 'vitest'` for Vitest browser-mode suites, which the `vm` runner refuses.

</details>

<details>
<summary>How can CI jobs parse real-time mutation progress?</summary>

Set `--json`, or `STRYKER_MODE=machine`, or run with one of the agent tool variables (`CLAUDECODE`, `CODEX_SANDBOX`, `AGENT`) set. Stryker streams typed NDJSON events to `stdout` including phase transitions, progress ticks, and the final verdict payload; every mode also writes the same records to the `progressStreamFile` (`--progressStreamFile`, or for `stryker run` also the config file, default `reports/mutation-stream.jsonl`) unless that write is refused or fails, which is logged as `stryker.output.drain_file_failed`.

</details>

---

## 🤝 Contributing

Development setup, verification gates, and pull request guidelines are documented in [CONTRIBUTING.md](CONTRIBUTING.md).

---

## 📄 License

Licensed under the [Apache-2.0 License](LICENSE).
