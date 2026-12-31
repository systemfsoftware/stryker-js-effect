# @systemfsoftware/stryker-js

## 25.0.0

### Major Changes

- Require Node.js 26 or later. The packages now declare `engines.node` as `>=26.0.0`, the line the workspace tests on.

### Patch Changes

- Rebuilds mutant test planning, checked-plan partitioning and run settlement counting on the proved Bend mutant core while preserving the same exported names, types and runtime behavior.

- Rebuilds the published shard-planning and report-joining paths while preserving the same exported names, types and runtime behavior.

- Updated dependencies:
  - @systemfsoftware/stryker-framework-interface@1.0.0
  - @systemfsoftware/stryker-ignorer-interface@1.0.0
  - @systemfsoftware/stryker-js-cli-contract@5.0.0
  - @systemfsoftware/stryker-js-html-reporter@9.0.0
  - @systemfsoftware/stryker-js-instrumenter@19.0.0
  - @systemfsoftware/stryker-js-plugin-interface@22.0.0
  - @systemfsoftware/stryker-js-plugin-runtime@11.0.0
  - @systemfsoftware/stryker-js-vitest-runner@11.0.0

## 24.1.0

### Minor Changes

- Export every public type its four typed entry points name: the AST and plugin-interface types, configuration and worker schemas, implementation ports and TypeId symbols. The library entries now load `@systemfsoftware/stryker-framework-interface`, `@systemfsoftware/stryker-ignorer-interface`, `@systemfsoftware/stryker-js-cli-contract`, `@systemfsoftware/stryker-js-html-reporter`, `@systemfsoftware/stryker-js-instrumenter`, `@systemfsoftware/stryker-js-plugin-interface` and `@systemfsoftware/stryker-js-plugin-runtime` as dependencies instead of carrying copies, so installing `stryker-js` installs them. The command line is unchanged.

## 24.0.1

### Patch Changes

- A run killed while it saves its incremental file no longer makes the next run start over. The unfinished temporary file was counted as a changed project file. Completed runs also stop leaving empty `main.json.*` folders beside the report.

- Reuse decisions treat only a missing file as absent, record no closure digest when analysis fails instead of reusing a digest from other inputs, and the Vitest runner now ignores a project's `isolate: false` setting and runs each test file in an isolated worker, costing per-file worker startup so each file's module evidence is its own.

- Keep instrumented files, report sources, project paths and canonical file names aligned on Windows through one platform-aware conversion, refuse a POSIX file name holding a backslash at the instrumenter and rerun boundaries, fix the dry-run and mutation-test-plan file lookups, and open progress streams without truncating an append handle on Windows.

- Test-runner and checker workers exit when the engine that started them is killed. A run ended by `SIGKILL` or the out-of-memory killer used to leave every worker running.

## 24.0.0

### Major Changes

- Hash and draw random bytes through Effect's `Digest` and `SecureRandom` services instead of `@noble/hashes` or Node's crypto module. Digests stay byte for byte identical, so saved reports and incremental cache keys remain valid. Public functions and layers that hash now require `Digest`; `Engine.nodePlatformLayer` and the CLI provide it. A run whose checker cannot compute its program digest now fails with that error instead of finishing without some verdicts.

- Stryker resolves configuration discovery, relative config paths, default prior-report paths, and the relative option paths for incremental inputs, the progress stream, reporters, and the temp directory from the run's base path instead of the process working directory, and `Configuration.readConfig` callers pass `basePath` in the config invocation.

### Patch Changes

- Stryker no longer starts more checker processes than there are plans to check.

- Upgrade `oxc-parser` and `@oxc-project/types` to 0.164.

## 23.4.0

### Minor Changes

- Require `effect` 4.2.1 or newer.

### Patch Changes

- Update `@systemfsoftware/effect-cell-types` to 12.2.7.

- Hash the engine's own files with the platform's SHA-256 implementation instead of in JavaScript, reducing startup CPU. The digest is unchanged, so incremental reports written earlier remain reusable.

- Make schemas round-trip under `effect-schema-law` 6.3.

- A run resumed after being stopped now keeps the results it had already settled.

## 23.3.1

### Patch Changes

- Consolidate dependency updates: Oxc parser 0.162, Angular HTML parser 10.13, Svelte 5.61 and Vitest 5.1.2.

- An `inPlace` run puts your original files back. The backup was written from the instrumented code, so every in-place run left its mutated sources instrumented and the next run instrumented them again. The backup is now a copy of the file on disk, so the restored file is the original byte for byte.

- Incremental runs read the dependency closure from a pnpm 12 lockfile again. pnpm 12 writes its own environment lockfile as a first YAML document, which made every run report `LockfileUnparseable` and re-test whenever any part of the lockfile changed.

- Releases are versioned by pnpm from this version on. The published code is unchanged.

## 23.3.0

Declares Node.js 22.12 support alongside 24.13.1 and later, and Node.js 26.

## 23.2.2

The progress reporter no longer appends a stray `c` to its remaining-time estimate. Clear-text and JSON reporter output is unchanged.

## 23.2.1

Rebuilt against the instrumenter whose format resolution now decides only the claim; behaviour and output are unchanged.

Rebuilt against the span taxonomy that declares the html report write attribute; behaviour is unchanged. The html reporter test of that span is a trace-spec contract.

Rebuilt against the span taxonomy that declares the checker compile counts; behaviour is unchanged. The span tests of the instrument phase, sandbox acquisition, worker trace propagation and importer shortcut are trace-spec contracts.

Tests only: the vitest runner pins the status real vitest gives each test modifier; the vm-parity differential test, which after the vm runner became the vitest runner compared vitest with itself, is removed.

Decisions that framed stream events, chose survivors to annotate and classified an unloadable config module now carry only their domain outcome, and the config error and missing-shard-mutant descriptions are plain formatters; the stderr lines, annotation lines and error text are built at the edge, byte for byte as before.

## 23.2.0

`stryker gate` judges and prints every verdict: new survivors against `--baseline`, the budget against `--budget-baseline`, and each project's `thresholds.break`. When several verdicts fail, it prints each one once and exits 1 on the first in this order: the break, then new survivors, then the budget. Before, the gate stopped at the first failing verdict, so a new survivor or a budget breach hid a break. Unusable input (exit 2) still stops the gate at once.

Mutation testing now also scores the schema operations a decision calls (filters, transforms and functions in *.schema.ts), not only workflow files. Nothing published changes.

## 23.1.0

`stryker audit` reports an orphaned test with one of two reasons:

- `every-kill-held-by-a-kept-mutant`: every mutant the test kills is dropped, and every pair of those mutants is a contained Pass. The kept set therefore detects the same faults, and the orphan is reported without failing the audit.
- `every-killed-mutant-dropped`: anything else. It still fails the audit, and `failures.orphanedTests` counts only these.

## 23.0.1

The workspace dogfoods @systemfsoftware/stryker-js 23.0.0 and the TypeScript checker 10.0.0, and every package resolves one @systemfsoftware/effect-cell-types (12.1.4). The TypeScript checker and the vitest runner bundle 12.1.4 in place of 12.0.0, and stryker-js and the checker bundle @jsr/std__jsonc 1.0.3 in place of 1.0.2. Every package that takes @systemfsoftware/effect-cell-types from the catalog publishes the range ^12.1.4 in place of ^12.0.0.

## 23.0.0

`effect` is a peer dependency (`^4.1.2`) of every package whose library entry points import it, so a consumer's schemas, layers and errors and these packages' share one effect instance.

- cli-contract, plugin-interface, instrumenter, typescript-checker and plugin-runtime declared `effect` as a dependency. A consumer on another 4.1.x got a second copy, and the contract's `ShardPlan` no longer type-checked against the consumer's effect. They now peer on it; install `effect` yourself.
- stryker-js and the html-reporter already peered on `effect`; the floor rises from 4.1.0 to 4.1.2, the version these packages are built and tested with.

The processes Stryker starts are unchanged: the CLI (`main.mjs`), the TypeScript checker's worker and the vitest runner's worker bundle their own effect 4.1.2. The flake package `stryker-package` now declares `effect` itself.

The install section names `pnpm add` and the npm packages instead of the flake. The workspace takes the released packages it dogfoods from npm; no published manifest changes.

## 22.0.0

`run --since` and `plan --since` widen a project to a full run only when a Stryker config, a test-runner config, a `package.json` or a lockfile changed in that project or in one of its ancestor directories. A change to those files in a sibling package no longer widens it. The diff is read with its output format pinned (`--no-color`, `--no-ext-diff`, `--no-textconv`, `--no-relative` and the `a/`/`b/` prefixes), so a user's git config can no longer empty or misplace the diff scope.

Each call the CLI makes to a plugin worker is traced as `RpcClient.<method>` again, the name the span taxonomy declares. effect 4.0.0 used that prefix by default; later effect releases name the span after the method alone, so `RpcClient.check`, `RpcClient.mutantRun` and their siblings had stopped appearing.

The CLI ships as the flake's `stryker` package (`nix run github:systemfsoftware/stryker-js-effect/<release>#stryker`): `bin/stryker` with the vitest runner, the TypeScript checker, the instrumenter, the svelte framework and both Effect ignorers in one `lib/node_modules` tree. A project installs none of them; to type its `stryker.config.ts` it links `lib/node_modules/@systemfsoftware/stryker-js` from that package.

- A bare plugin name in `plugins`, `appendPlugins`, `ignorers`, `testRunner.plugin` or a checker's `plugin` now resolves from the CLI's own install, not from the project. A plugin the CLI does not ship is named by its `file:` URL, for example `import.meta.resolve('my-ignorer')` in the config.
- The package no longer declares a `bin`. Run `stryker` from the flake's package.

## 21.0.0

A wall-clock expiry no longer scores a mutant as a detected Timeout on its own. When a mutant's run outlasts its deadline, the worker is replaced as before and the mutant runs once more in the same run, on the fresh worker, under twice the deadline. It is reported Timeout (`wall-clock-timeout`) only if that run expires too; otherwise it gets the verdict its tests give. If the fresh worker never starts the run, the mutant is a RuntimeError, not a Timeout. A hit-limit Timeout is unchanged.

Breaking: mutants that a slow run used to push over the deadline now report Survived or Killed, so mutation scores can drop. A confirmed Timeout is reused by the next incremental run instead of being refused as `timeoutUnreproduced`, and its recorded cost covers both attempts.

The repository's own mutation and test tooling now installs the v20.0.0 release tarballs; the published code and the dependencies a consumer installs are unchanged.

Every `Mutant` now carries a required `probeEligibility`: `Probed { kind }` when a dry run could compute the mutant's value from operands the original code already evaluates (`arithmetic`, `relational`, `unary` or `constant`), otherwise `Unprobed { reason }`. A mutant decoded or constructed without the field reads `Unprobed` with reason `not-decided`. The `Mutant` namespace exports the new schemas.

The instrumenter marks `Probed` the `-`, `*`, `/` and `%` arithmetic swaps, swaps of a `<`, `<=`, `>` or `>=` comparison, `+x`/`-x` sign flips, and `true`/`false` replacements of a comparison between two literals. Nothing reads the field yet: mutant statuses and the tests each mutant runs are unchanged.

Migration: code that builds a `Mutant` object literal must set `probeEligibility`.

`stryker plan --since <ref>` plans only the mutants on lines changed since a ref, recording scope `Unscoped`, `DiffScoped` (merge base, HEAD, file digest) or `FullScope`. `run --plan --shard` runs those mutants, exiting 2 at another HEAD, when a scheduled file changes, or a scheduled mutant is undiscoverable (a config edit), naming the plan and the missing ids; the plan file and unrelated edits never matter. `run --plan <file>` without `--shard` exits 2 naming `--shard` and the next action. Undecodable plans, unknown refs and failed git commands exit 2, naming `plan-undecodable` and next `stryker plan --since <base>`. `GitDiff` gains `head`, `toplevel` and `sourceDigest`; `changedSince` returns `hunks[].file` and `untrackedFiles` relative to the requested directory; `GitDiff.layer` requires `ChildProcessSpawner` and `Path.Path`; `GitDiffSchema` adds `PlannedDiff`.

Runs now plant AtomicUpdateSplit, SynchronizationRemoval and FinalizerEscape by default, so scores and the mutant set change. Naming one of them in mutator.optInMutations refuses the run as a config failure (default-tier mutator); remove it from that list, or move it to mutator.excludedMutations to keep it off. Their replacements use Effect 4 APIs and the peer range is effect ^4.0.0, so a repository on Effect 3 must list the three in mutator.excludedMutations.

## 20.0.0

Refuse dry-run coverage recorded under another project root. Coverage now records the project root as the run spells it, the spelling mutant ids are computed from, and a run reuses it only under that same root: coverage from another root, including the same directory reached through a symlink, is refused with the new reason rootChanged, and coverage that records no root is refused once with rootUnrecorded. Either refusal runs a full dry run that records the current root, and its log line names the roots and the next action. Among several restored reports, only coverage recorded under the current root is reused, and only its flaky mutants force a dry run. `plan` prices from that coverage only when the run reuses it; otherwise it estimates from the first report recorded under the current root. Coverage is shared across machines only when they run from the same absolute workspace path.

Tests: the laws for the dropped-mutant check now pin when a dropped mutant pairs with its dominator in the kill matrix, and when the check fails.

A mutation run streams its events to the config's `progressStreamFile`; the flag still wins. Stream files there or at `reports/mutation-stream.jsonl` no longer make the next run re-run every mutant; output paths match with exact case where Stryker finds the file system tells case apart. An existing non-stream file at the stream path is kept and, like an unwritable one, keeps `--json` output.

Breaking:

- A non-empty config `progressStreamFile` moves a run's stream off `reports/mutation-stream.jsonl`.
- A config function is called once more per run: its first answer sets the stream path (else the flag or default), its second the rest, and a failing second call fails the run. Return the same options on every call.
- Your own `reports/mutation-stream.jsonl` is no longer a project input.
- `RunEvent.RunEventDrain.DefaultProgressStreamFile` is removed; read `Configuration.defaultOptions`.

Build on effect 4.1.0. effect 4.1.0 removed the `effect/Crypto` module, which the published stryker-js and stryker-js-vitest-runner imported, so a mutation run on effect 4.1.0 failed with ERR_MODULE_NOT_FOUND. Both packages now take random identifiers from `effect/crypto/SecureRandom` (`NodeCrypto.layerSecureRandom`), and the effect peer range is now `^4.1.0`: `effect/crypto/*` does not exist in 4.0.x. Schema classes are branded as @effect/tsgo 0.63.0 requires, the MCP server registers its toolkit through the stdio transport's `registrations` option with a middleware that provides the engine services to each request, and file identity in the case-sensitivity probe is a bigint, as effect 4.1.0 reports it.

Breaking: two public Layer members are renamed and one export is removed, so every service module hands out Layers only as members of its Service class, under the pack's names. `Engine.RunEnvironment.stage` is now `Engine.RunEnvironment.layerStage`, with the same two call signatures and the same `Layer<RunStageServices, never, EnginePorts>`. `RunEvent.RunEventDrain.fileLayer` is now `RunEvent.RunEventDrain.layerFile`. `RunEvent.RunEventDrainLive` is removed: use `RunEvent.RunEventDrain.layer`, which it aliased. Behaviour is unchanged.

`stryker gate` now fails when a project's mutation score is below that project's own `thresholds.break`, as an unsharded run already did. `stryker merge` records each project's thresholds and files under a new `projects` field, so a merged sharded run fails where the unsharded run would; before, it passed.

A failing `stryker gate` exits `1` with reason code `score-below-break`: a count line, one line per failing project with its score and break, then the next action. It runs after the baseline and budget checks. A project with a break and no valid mutant, or whose shards recorded no thresholds, gets an info line instead of a verdict. A report with no `thresholds` is refused as unusable input.

Migration: raise the score, set each project's own `thresholds.break` to its current score, or set it to `null`.

The built-in reporters are one capability: each reporter declares its name, whether it writes to stdout, and its failure mapping once, and the registry is one list. The SARIF reporter now runs as its own cell, recorded under the `stryker.report.sarif` span. Reporter output, report files, exit codes and the stream are unchanged.

The `--ignorePatterns` help now lists the patterns Stryker actually always ignores: `node_modules`, `.git`, `*.tsbuildinfo`, `/stryker.log`, `.next`, `.nuxt`, `.svelte-kit` and `.turbo`. It also names Stryker's own output files, which are always excluded: the files at `tempDirName`, `incrementalFile`, `progressStreamFile`, `reports/mutation-stream.jsonl`, `htmlReporter.fileName` and `jsonReporter.fileName`, the SARIF report and the reproducers file. The old help said `/reports` was always ignored, but it never was: other files under `reports/`, such as coverage output, are part of your project. If you set `ignorePatterns: []` relying on the old help, add a pattern for any other `reports/` content you want left out.

Incremental runs now reuse results for test files that import `#` subpath imports or Node builtins. A `#` import resolves through the nearest package manifest's `imports` map, `@systemfsoftware/source` condition first, and follows a target that names a builtin or another package. `node:*` and Node's builtin names are external. Before, either import made any edit invalidate the test file.

An `imports` entry Stryker cannot read (`null`, an array, nested conditions) now leaves only its own `#` import unresolved; `exports` and `main` still resolve.

`exports` patterns match as in Node: exact key, then longest prefix, so `./features/*` resolves and beats `./*`. Wildcards insert the matched text literally (`$&` is no longer a replacement pattern). A target with a `.`, `..` or `node_modules` segment after `./` is invalid and stays unresolved.

The `instrument` phase now covers instrumentation and the sandbox copy. A run used to enter `instrument` only after both had finished, so `phaseDurations.instrument` read close to 0 ms and their time counted under `prepare`. The `instrument` phase event and its `instrument` trace span now start before the files to mutate are read and instrumented, for mutation runs and for plans. `phaseDurations.instrument` grows by the instrumentation and sandbox time, and `prepare` shrinks by the same amount. A run that fails while instrumenting or building its sandbox now reports the `instrument` phase as entered.

Incremental runs keep reusing verdicts for a test that imports a linked workspace package whose manifest declares `exports` with nested conditions, array fallbacks, root conditions without a `.` key or `null` targets. Such a manifest no longer counts as unreadable as a whole: each `exports`, `imports`, `main` and `module` entry is read on its own, and an entry that maps to no file still keeps the closures that import it open.

A condition object or array fallback now resolves as Node resolves it, skipping what Node skips and refusing what Node refuses, and closes its importers' closures only when ESM and CommonJS importers load the same file. A `types`-first or dual `import`/`require` package no longer keeps a stale verdict on a test runner that does not report loaded modules.

The README has a new Known issues entry: on Node 24 (and 26 up to at least 26.7.0), `JSON.parse` can return the wrong object key in a long-lived process that reads Stryker report JSON, tracked upstream as nodejs/node#63785.

Tests: the lockfile scenarios now run exactly the projects the repository grades, so the two cannot drift apart.

The run-inputs digest now hashes only the mutated project's own dependency closure from `pnpm-lock.yaml` (its importer, its ancestor importers, linked workspace importers, and the snapshots and package entries they reach) plus the hoisting settings and `packageManager`, so a lockfile edit outside a project's dependencies keeps its saved verdicts. Other lockfiles, and a `pnpm-lock.yaml` the digest cannot use, still hash the whole file, and the unusable case logs one warning naming the reason. Canonical JSON now orders keys by code unit. The incremental cache version moves to 6, so the first run after upgrading re-tests every mutant once.

The verdict on the mutation score now runs inside its own span, `stryker.mutationReporting.judgeScore`, which the span taxonomy declares. The verdict's log lines are recorded as events under that span instead of directly on `stryker.mutationReporting.reportAll`. Exit codes and log text are as before: a score below `thresholds.break` exits 1, a score equal to it passes, and a reporter that fails on the final report still exits 3 when the score is also below the threshold.

No change to the published packages. The repository's own mutation run of these three packages now grades workflow files only, not schema files.

Property-test generators for planMutantTests now draw only valid mutants.

A `plan` whose `--projects` names one project directory twice, whether by a second path such as `proj-a,./proj-a` or through a symlink, now plans that project once and writes the same plan as naming it once. Before, it planned that project's mutants twice. When two equally costly mutant groups from different projects compete for a shard, the plan now orders them by project name first, so it places them the way the documented longest-processing-time rule does.

A `plan` the planner cannot accept, such as `--target-seconds 0`, now exits with code 2 and names the refused input and what to change, instead of crashing.

Breaking: `Engine.planRequest` can now fail with `PlanShardsRefused`, which `Engine` exports.

`stryker plan` and the MCP server's `rerun_mutant` tool behave as before; nothing you import or configure changes.

`stryker audit` refuses a report whose `files` record holds an empty file name or one containing NUL. The `matrix-undecodable` error names the key; it used to count the entry. On Node 24 and Node 26, it also reads every file name in a report exactly, even after an earlier report in the same run held a file name ending in a backslash (nodejs/node#63785).

Nothing you run changes: a mutation report reads, and is refused, exactly as before.

Tests: the workspace-package reuse scenarios read the whole machine-mode output through the published stream codec.

The sandbox is acquired the same way as before: in place or copied, with the same backup restore, build command and node_modules links. `stryker.sandbox.build.run` and `stryker.sandbox.symlink_node_modules` still sit inside `stryker.sandbox.acquire`, the symlink span and its "Start symlink node_modules" debug line still appear on every run, and an in-place run still restores its original files when the sandbox closes. The copy and preprocessing step inside the acquisition now has its own span, `stryker.sandbox.prepare`, which the span taxonomy declares.

Runs that share one `tempDirName` directory no longer break each other's sandboxes. A finishing run removes its own sandbox, then removes the shared directory only if it is empty at that moment. A run that starts while another removes the shared directory creates it again and continues.

`Engine.EnginePorts` now includes a service that removes the shared directory only when it is empty. Only `Engine.nodePlatformLayer` provides it, so runs under that layer need no change, and code that builds the engine's ports from separate layers must build them from `Engine.nodePlatformLayer` instead.

Rebuilt against updated workspace packages; nothing you import or configure changes.

No change for users: checker plugins are still called the same way.

No change to the published package. Two of its tests now say where the runner they import is declared.

## 19.0.0

The verdict line's `phaseDurations` gains `check` and `reporting`. `check` is checker-busy wall-clock (the union of the intervals in which any checker was starting or checking); it overlaps the other phases, and a run with no checker configured reports `{ "_tag": "not-run" }` rather than zero. `reporting` runs from the end of mutant execution to the verdict, so `mutation-test` now stops where `reporting` starts, and the five sequential phases add up to the elapsed time.

Breaking:

- The stream emits a `phase` event for `reporting`, so `RunPhase` gains that value; exhaustive matches over `RunPhase` must handle it.
- `mutation-test` no longer includes reporting time.
- Verdict lines written before this release decode both new members as `{ "_tag": "not-recorded" }`. `Checker.checkGroupedPlans` is replaced by `Checker.checkGroupedCell`. Call `Checker.checkGroupedCell.run({ checker, checkerName, plans })` where you called `Checker.checkGroupedPlans(checker, checkerName, plans)`. It groups the plans with the checker, checks each group, and returns the same results and errors as before. Under the default `mutator.mutantSetPolicy`, a relational comparison in an `if`, loop, or ternary test no longer has its mutants Ignored by the sufficient-set table. That table dropped the complementary operator and one boolean literal at every such site, but its proof assumes numeric operands, which JavaScript does not guarantee. In `if (a < b)` with `a` null and `b` undefined, the dropped `true` mutant enters the branch and no kept mutant does, so a test that killed only that mutant went uncounted. Operands whose `valueOf` has side effects defeat the dropped operators the same way. Those mutants now run.

Breaking: default runs plant more active mutants in condition positions, so mutation scores and the set of mutants that run differ from the previous release. The generated mutants and their ids are unchanged. No consumer-visible change: the counts-only report's ignored-by-rule totals are unreleased, and they still behave as their own entry describes. The incremental cache now identifies the engine by a digest of its installed files instead of a hand-bumped integer. The digest covers the manifest and every file under the paths the `files` field declares, for `@systemfsoftware/stryker-js` and the runner it depends on, as resolved at run time. A verdict written by any other build of the engine is refused with the `semanticsChanged` reason, so a release that changes what a status means no longer depends on someone remembering to bump a constant. A declared path that is missing on disk stops the run instead of being hashed as absent.

Breaking: the incremental report replaces `verdictSemanticsVersion` (an integer) with `engineDigest` (a string), and `incrementalVersion` moves to `'4'`. Reports written by earlier releases are discarded with `cacheLayoutChanged` and the next run is a full run. Every machine-stream mutant line now carries `statusReason`. An Ignored line names the rule that removed it as `<rule-id>: <detail>` (for example `arid-logging: Effect.logInfo`); other statuses carry their note or `null`. `stryker merge` keeps the reason in the JSON report.

Breaking:

- The stream `schemaVersion` is now `8.0`, which also adds the `subsumption` key. A mutant line without `statusReason`, or an Ignored line whose reason names no known rule, is refused. `stryker merge` refuses a shard stream of another major version, naming both versions.
- `RunEvent.RunMutantTestedEvent` carries `statusReason`. Building or decoding an Ignored event whose reason names no ignore rule fails.
- `RunEvent.RunEvent` is a tagged union keyed by `_tag`: use its `cases`, `guards` and `match` to handle each event kind. `Engine.Project` is now read-only. Its `files` and `filesToMutate` are `ReadonlyMap<string, ProjectFile>` instead of `MutableHashMap`, so read them with `.get`, `.keys()`, `.values()` and `.size`. `ImportClosure.analyzeImportClosure` now needs a `SourceParser` service, and `Engine.EnginePorts` includes it. `Engine.nodePlatformLayer` provides it, so code that runs the analysis or the engine under that layer needs no change. Code that builds the engine's ports itself must add a `SourceParser` layer. The new `SourceParser` namespace exports the service and its shape.

Import closure analysis gives the same closures, `open` flags and digests as before. A source file holding a regex or bigint literal is parsed as it was. Tests: a deferred shard holding an already-settled mutant runs the dry run; the checker-accepts fallback compares status reasons; requireDryRun laws draw non-empty mutant lists. Plugins that ignore a mutant must now say why. Each ignore rule id (`Mutant.IgnoreRuleId`) is documented in the schema with what it means and the option that keeps its mutants; the ids are stable.

Breaking:

- A checker answering `ignored` must give a reason of the form `<rule-id>: <detail>`, or the run fails naming the checker and the mutant. A third-party checker with no rule of its own uses the new `checker` rule: `checker: <detail>`.
- An ignorer whose `shouldIgnore` returns an empty or non-string reason now fails instrumentation, naming the ignorer, the mutant id, and the file. Return a non-empty string to ignore a mutant, or `undefined` to keep it. A subsumed mutant (the Ignored complement of a kept ordering mutant, e.g. `a >= b` beside `a <= b`) now runs again whenever none of the dominators named in its `Subsumed` reference runs: a dominator the checker ignores, a dominator that fails to compile, a dominator ignored at plan time, or a remembered dominator that did not run. It is then checked and executed like any other mutant, and its `subsumption` becomes a `Readmitted` reference naming each dominator and why it did not run. While a named dominator does run, the mutant stays Ignored and its status reason names the dominator. A mutant already Ignored for another reason (for example `ignoreStatic`) keeps that reason.

A shard plan keeps each subsumed mutant in the same shard as its first dominator, without raising the shard count above `maxShards`. A verdict reused from the incremental record keeps the reason it was recorded with: a reused Ignored mutant still names its rule on the stream, in the JSON report, and in the next record, and a reused Timeout keeps `wall-clock-timeout`. Whether a verdict was reused is now the record's `remembered` field, no longer a `Remembered` status reason.

Breaking: `incrementalVersion` is now `'5'`. Records from earlier releases are discarded with `cacheLayoutChanged` and the next run is a full run. Read `remembered === true` where you matched `statusReason === 'Remembered'`. New `stryker audit` subcommand. With `--matrix <dir>` it reads a run recorded with every killer kept (`STRYKER_KILL_MATRIX=1`), finds every mutant the default mutant-set policy drops without running a test, and judges each against its dominator: `Pass`, `Vacuous`, `AttributionUnverified` or `Fail`, each with a reason code and a next action. A test whose every killed mutant is dropped is reported as orphaned. `--files` limits the check to the named files, so a pull request checks only what it changes. It exits `1` when a pair fails, a rule has no joined pair, or a test is orphaned, and `2` on unusable input. `--counts-only` counts planned, `CompileError`, compiled and executed mutants and test executions per project from finished reports. Both modes write versioned JSON to `--out` and print at most 20 detail lines. **Breaking:** the run stream moves to schema version `8.0`. Every `mutant` line has a required `subsumption` key: `null`, a `Subsumed` reference (rule and dominator ids) on an Ignored line, or a `Readmitted` reference (rule, each dominator and its cause code) on a line that is not Ignored. A line that lacks the key or whose reference disagrees with its status is refused. `stryker merge` refuses a `7.0` shard stream and keeps `subsumption` in the merged report. Read the key, or set `mutator: { mutantSetPolicy: 'full' }` to get only `null`.

The incremental report keeps the reference on each record, and a record carrying one is never remembered: it counts under the new reuse refusal `decidedPerRun`.

Subsumed mutants are Ignored, so the mutation score covers only the kept mutants and differs from a `full`-policy run.

## 18.1.0

Only the package manifest changes: the development dependencies on stryker-js, its runner, its checker and the two ignorers now name the released tarballs instead of the npm `latest` tag. Runtime code, dependencies and peer dependencies are unchanged. The TypeScript checker now resolves a tsconfig `extends` that names a package subpath through that package's `exports` map, as TypeScript does. Before, the lookup only tried the literal path under `node_modules`; a package that maps the subpath elsewhere made the checker report no program digest, so no CompileError verdict in that project could be reused.

`stryker plan` now asks the checker for the program digest when the previous incremental report holds a CompileError verdict, and reuses those verdicts on the same terms as the run. Before, the plan always passed no digest and scheduled every CompileError mutant. With `inPlace: true` the plan still schedules them, because an in-place run digests the instrumented files. A checker that cannot produce a digest now logs a warning naming the checker, the project and the reason instead of failing silently. `Engine` exports `planRequest`. A run now skips the initial test run when every mutant it holds was a CompileError last time and a checker is configured. The checkers settle those mutants first; the test run starts only if a checker accepts one of them, and that mutant is then scored exactly as a forced run scores it. A shard holding only CompileError mutants of a project no longer pays that project's dry run.

`stryker plan` now groups the mutants that need a project's dry run onto as few shards as the target allows, and each shard's `predictedSeconds` includes the dry runs that shard will execute fresh. A dry run the shard can reuse from the incremental report is priced at zero. Before, every shard holding any mutant of a project ran that project's dry run, and the plan did not count it.

## 18.0.0

A dry run now records the modules each test file evaluated, and a later incremental run uses them. A test file that loads a module only through a computed dynamic `import()` is keyed to the modules it actually loaded: an edit to one of them re-runs that test file's mutants, while an edit to any file outside them keeps their verdicts. When the runtime target is not a project file, such as a `data:` URL, the test file stays keyed to the whole project and its mutants re-run on any change. `ImportClosure.analyzeImportClosure` accepts `observedModules`: for each test file, the modules a dry run saw it load. Each one that names an existing file joins that test file's closure. A test file that reaches a computed dynamic `import()` then closes around the files it actually loaded, instead of falling back to the whole project. A key that names no existing file keeps the closure open. An incremental run now reuses `CompileError` verdicts instead of type-checking
every one again. A verdict is kept only while nothing that fed the check
changed: the mutant and its replacement, every file the checker's TypeScript
program loaded (including transitive and bundled declaration files), every
tsconfig in the `extends` chain and its project references, the TypeScript
version, the checker version and its options. Otherwise the mutant is
re-checked. The reuse stream line reports such refusals as `programChanged`
(or `closureAnalysisFailed` when the closure analysis failed); lines without a
count still decode.

Breaking: a configured checker must answer the new `digest` RPC, so upgrade
checker plugins together with this release. Effect moves to `4.0.0-rc.117`, together with the `@effect/*` packages these libraries use. Projects that install `effect` next to them need the same release.

- The TypeScript checker and test-runner workers now bundle their own runtime, so the only modules they load from your project are the TypeScript compiler and your test framework.
- The test-runner plugin supports the framework's fifth major release.
- The ignorer interface re-exports the `oxc-parser` 0.150 AST, in which `FormalParameterRest.decorators` is `Array<Decorator>`. An incremental mutation run now reuses the verdicts of module-level mutants when an edit cannot reach any test that exercises them, instead of running them again on every edit. An edit that could still reach such a mutant continues to invalidate its verdict, so no previously passing result is kept by mistake. An incremental run in a workspace now keeps the verdicts of mutants whose tests reach a linked sibling package. Stryker used to look up that package's own imports under the project root instead of next to the package, so an import the project does not install itself (a dependency only the sibling declares) went unresolved. Every test closure through that package then counted as open, and any edit anywhere re-ran its mutants. Bare imports now resolve the way Node resolves them, from the importing file's directory upwards. A dry-run-only run with incremental mode on publishes its dry-run coverage to the incremental file, keeping any verdicts already there, so a later run that reads the file through incrementalSources skips its own dry run. The run-inputs digest no longer covers dryRunOnly, so a preflight and the runs that reuse its coverage share one digest; existing caches are refused once with runInputsChanged. A shard plan now prices only the mutants a run will actually execute: mutants the incremental cache will reuse are planned at zero cost instead of their previous run time, so an unchanged project plans a single shard with zero predicted seconds. The plan still lists every mutant, so sharded runs keep reporting the full mutant set. `stryker plan` now reports, per project, how many mutants were reused, how many will run, the refused count by reason, and the reason any whole incremental report was discarded — on the machine `plan` stream line and as one human line per project. A plan that refuses reuse is no longer silent: the next warm run names the reason instead of only pricing a full run. Keep the plan's progress stream out of the projects it prices.

Planning a monorepo from its root walked into the first project and left
`reports/mutation-stream.jsonl` there, which made that project's file set differ
from the set its recorded verdicts were computed against. Running that project
afterwards then refused every verdict as `closureChanged` and mutated everything
again. A relative progress stream file is now resolved against the directory you
invoked the command from, so a plan's stream lands beside the plan output and a
following run of any project reuses its recorded verdicts. A verdict the engine decided without running a test now records the cost it measured. A mutant whose checker rejected it, or which no test covered while a checker looked at it, records its share of that check call's wall time; a mutant every configured checker ignored, or one left uncovered with no checker configured, records zero. A static mutant that a checker rejected carries that check time in the `StaticVerdict` event's `costMs` as well. A shard plan therefore balances on recorded times instead of pricing those verdicts at a whole-suite prediction, which previously dominated the plan. Killed, Survived and Timeout verdicts keep the measured test time they already recorded, and the run budget still counts only the verdicts that ran a test. A merged shard report now carries the cost record of every shard, so a later plan sees measured timings for all mutants. Previously only the first shard's costs survived the merge, and the mutants of every other shard fell back to their predicted cost whenever the next plan was derived. Enable the `@effect/language-service` tsgo plugin in every source package's `tsconfig.app.json` and `tsconfig.test.json`, and bump `@effect/tsgo` to `^0.50.0`. This turns on Effect-aware diagnostics during `effect-tsgo` type checking; it changes no runtime behaviour or public API. An incremental run now keeps a mutant's previous verdict when the files its covering tests can reach are unchanged, even though other files in the project changed. Editing an unrelated source file no longer re-runs verdicts it cannot affect: a verdict is discarded only when a file the mutant's covering tests can import — including sources reached through a workspace link — has itself changed. A setup file the runner reports from inside `node_modules` is hashed into the closures it feeds instead of making every verdict suspect, while installed packages stay covered by the lockfile and the package manifest.

## 17.0.2

### Patch Changes

- A shard plan now prices only the mutants a run will actually execute: mutants the incremental cache will reuse are planned at zero cost instead of their previous run time, so an unchanged project plans a single shard with zero predicted seconds. The plan still lists every mutant, so sharded runs keep reporting the full mutant set.

- A merged shard report now carries the cost record of every shard, so a later plan sees measured timings for all mutants. Previously only the first shard's costs survived the merge, and the mutants of every other shard fell back to their predicted cost whenever the next plan was derived.

## 17.0.1

### Patch Changes

- stryker plan is now faster: it no longer copies the project into a temporary directory or prepares the checkers, test runners, and reporters a full run needs, and it leaves no temporary directory behind. The plan itself is unchanged — the same mutants, scheduled with the same predicted costs.

## 17.0.0

### Major Changes

- A mutant's timeout now starts when its first test begins, not when the test runner is asked to run it. With a short `timeoutMS`, a mutant its tests would kill is reported `Killed` instead of `Timeout`, so a slow or busy machine no longer changes the verdict. A mutant whose tests never begin still ends, on the same window that bounds a plugin worker which never accepts its connection.

  If you author a test-runner plugin, `mutantRun` now streams its run: emit `MutantRunStarted` before the runner's first test begins, then `MutantRunSettled` carrying the result.

### Patch Changes

- A merged shard report now records the run budget, so a budget check can read it and `--update-budget-baseline` can bootstrap a baseline from it. Before, every merged report was refused with `the finished mutation report records no budget`. The budget's actual time is the slowest shard: the sum of its projects' run times, because shards run side by side. The predicted time is the plan's largest per-shard prediction. If any project's progress stream holds no verdict, the merged report carries no budget.

## 16.0.1

### Patch Changes

- A shard run keeps going when one of its projects scores under `thresholds.break` over the shard's mutants. It runs the remaining projects, exits 0, and notes that the merged report carries the project verdict. A shard fails only when a project fails for a real reason: another exit code, or no progress stream. Its error names the project, the exit code and the tail of that project's error output.

  Every non-zero exit now says why in human mode. One final stderr line names the exit code, its class (`VerdictFail`, `ConfigError`, `RuntimeError`, `InternalError`) and the failure with its remediation. A rejected survivor check and a refused re-run no longer print it twice.

  A config file that throws while loading now reports the thrown error instead of `Failed to read config`.

## 16.0.0

### Major Changes

- Mutation testing is now incremental by default: `incremental` defaults to `true`, so an unchanged mutant whose covering tests are unchanged is re-used instead of re-run. `--full` (aliasing the old `--force`) re-verifies every mutant, ignoring the cache and the persisted dry run. The `verdict` stream event records `incrementalMode` (`incremental` or `full`). A run with no reusable cache falls back to a full run as before.

- The incremental report and its checkpoints now record a `costs` entry for every mutant: the predicted milliseconds from the measured dry-run times of its covering tests plus the run's fixed overhead, the wall time of its last executed run, and its covering-test count. A verdict reused from an earlier run carries its recorded `actualMs` forward instead of losing it. The incremental cache layout moves to version `3`, so a report written by an earlier release is discarded rather than reused.

- A mutation run now starts only on main CI. The `run` command, the programmatic run entry point, and every other surface that begins a mutation run refuse to start unless the process runs under GitHub Actions (`GITHUB_ACTIONS=true`); anything else — a developer machine, a fork, or another CI — exits non-zero instead of running mutants. A refused run ends the machine-readable output with a new `refused` event whose `rule` is `mutation-runs-on-main-ci`, and the machine-stream schema version is now `3.0`. Dry runs (`--dryRunOnly`), `--version`, and config and help commands are unaffected.

- The old report-merge command becomes `merge`, which now reads the shard plan and the per-shard report directories and combines them into one mutation report and a per-project incremental report. A merge fails, naming the mutants, when a planned mutant is missing from its shard report or reported by two shards. A new shard mode runs exactly the mutants of one shard, spawning a child run per project the shard lists, so a plan can be executed across parallel jobs and merged afterwards; mutants outside a shard are neither run nor reported.

- The TypeScript checker now applies Trivial Compiler Equivalence (Papadakis et al., ICSE 2015). Each mutant of a file is emitted to JavaScript from the project's own TypeScript configuration in transpile-only mode, normalized, and compared with the original file's emit and with the mutants already emitted at the same site. A mutant whose emit equals the original's is dropped as `Ignored` with reason `equivalent-to-original: tce`; one that equals an earlier same-site mutant's is dropped with `duplicate-at-site: tce`; every mutant whose emit differs is kept, so the check never removes a mutant that changes the program. Checkers gain an `ignored` result variant carrying the suppression reason, and a run publishes the new `tce` machine-stream event with the `equivalentToOriginal` and `duplicateAtSite` counts. Verdict semantics move to version 3.

- Every mutation and incremental run now records a `budget` of predicted and actual seconds on its machine verdict line and in its mutation and incremental reports, derived from the measured cost of the mutants it scheduled and the wall time the run took. `stryker gate` takes `--budget-baseline <file>`, an optional `--budget-tolerance` (default 0.25), and `--update-budget-baseline`; it fails with exit 1 when the finished run's actual seconds exceed the committed baseline by more than the tolerance, naming both numbers, and rewrites the baseline with the current run when updating.

### Minor Changes

- A new `stryker plan` subcommand discovers each project's mutants without running tests, decides reuse against that project's incremental report, costs every scheduled mutant, and packs them into deterministically LPT-scheduled shards. It takes `--target-seconds`, optional `--max-shards`, `--projects`, `--out`, and `--full`, writes a `ShardPlan`, and emits a `plan` stream event.

- Every test-runner and checker process boot now publishes a `worker` line on the machine stream carrying its role, boot ordinal and measured start-up time, so the once-per-worker start-up cost is observable instead of hidden behind the first mutant's per-run overhead. The stream schema version is now `6.0`.

### Patch Changes

- The README now has an upgrade note for 13.x users. 14.0.0 made `'default'` the default `mutator.mutantSetPolicy`, so scores graded under 13.x and later releases cover different mutant sets and are not comparable. The note names where each run records its policy, and states that `mutator: { mutantSetPolicy: 'full' }` keeps the 13.x mutant set.

- A cached incremental report that cannot be decoded now names the decode failure in the run log, so a cache written by an older release says which field the reader refused instead of only that the file could not be parsed.

- Repeating an incremental run in a workspace that builds with Turbo now reuses the pending dry-run coverage and the cached verdicts again. A package's `.turbo` task logs are generated by each build and record that build, so they no longer count as project files the run must watch: a rebuild no longer invalidates coverage whose inputs did not change.

- Mutants no test covers are now verified by the configured checkers before they are reported `NoCoverage`. A checker that rejects such a mutant reports it `CompileError`, with the checker's reason, instead of `NoCoverage`; uncovered mutants that pass every checker are still reported `NoCoverage`. Previously the checkers never saw uncovered mutants, so a non-compiling mutant no test reaches counted as an undetected survivor.

- The incremental report and its checkpoints are now written atomically: the bytes go to a temporary file in the same directory and are renamed over the target, so an interrupted or killed run (a job-cap timeout, or a process stopped while the report is being saved) can no longer leave a truncated incremental file behind. A run that finds a cache written this way decodes it and reuses it instead of discarding the whole mutation history. The mutation report, summary, and incremental report that `stryker merge` writes are saved the same way.

## 15.0.1

### Patch Changes

- `cleanTempDir` now decides from how the run ended. With the default (`true`), a successful run removes its `.stryker-tmp/sandbox-*` directory and a failed run keeps it; previously every sandbox was kept, so `.stryker-tmp` grew with each run. `cleanTempDir: false` now keeps the sandbox after every run instead of deleting it. `'always'` still removes it after every run.

- A test runner, checker, or reporter process that stops responding no longer hangs the mutation run forever. When such a process does not exit within 5 seconds of being asked to stop, Stryker force-kills it, so the run ends with an error instead of waiting until something kills it from outside.

- A test runner, checker, or reporter process that starts but never accepts its connection no longer hangs the mutation run forever. Stryker gives each plugin worker 30 seconds to accept the connection on `STRYKER_SOCKET`; a worker that misses that window fails the run with a boot error naming its process id, and the process is stopped. The window does not depend on `dryRunTimeoutMinutes`. A worker that has already connected still reconnects after a dropped connection, as before.

## 15.0.0

### Major Changes

- Effect moves to the stable `4.0.0` release, together with the `@effect/*` packages these libraries use. The `4.0.0` release candidates are no longer supported: install `effect` `^4.0.0` next to these packages before upgrading.

  The TypeScript checker and test-runner plugins bundle their own Effect runtime, so they need no change in your project.

## 14.0.0

### Major Changes

- The incremental cache now reuses a verdict only when nothing that could change it has changed: the covering tests and every module they import, the run inputs (lockfile and configuration), and the mutant-set policy. Moving code or releasing a new version no longer throws the cache away. Incremental reports written by earlier versions are discarded once.

  A mutant whose covering tests did not run is retried once, then reported as `RuntimeError` with reason `no covering test executed`.

  The new `mutator.mutantSetPolicy` option defaults to `'default'`. Under it, mutants in logging, telemetry, timing, and configuration-default calls, redundant relational variants, and replacements identical to the original are reported as `Ignored` with a named rule instead of being run. Set `mutator.mutantSetPolicy: 'full'` to keep the previous mutant set.

### Minor Changes

- The new `annotate` command prints GitHub workflow annotations at the location of every survivor of the finished report, so a run's survivors show up on the changed lines of a pull request.

- The new `compare` command names every mutant whose status differs between a baseline report and a fresh one, leaving out the mutant ids passed with `--noise`.

- `stryker feedback <id> --useful|--not-useful [--reason <text>]` appends one `feedback` stream line for a surfaced survivor to reports/mutation/feedback.jsonl.

- The new `gate` command fails when a run leaves survivors that are missing from a committed baseline of accepted survivors, lists them with how to accept them, and `--update-baseline` rewrites the baseline from the finished report.

- `stryker mcp` serves the finished mutation report to MCP clients over stdio, with tools `list_survivors`, `show_mutant`, `rerun_mutant`, and `report_usefulness`.

- Serving the Mutation Server Protocol over stdio and sockets lets editors and agents configure, discover, and mutation-test a project through framed JSON-RPC, with one run at a time, a loopback-only default listener, and named errors for an unusable bind.

- Every run now also writes a reproducer for each mutant: a unified diff against the original source, so a verdict can be re-checked locally without hunting for which mutation produced it.

- Naming mutant ids on the run command re-runs exactly those mutants, restricting the mutated files to their ids' files with verdict reuse left on and reporting each selected mutant's status, covering tests, killing test, and reproducer command, while the trace names the new rerun span for that path.

- The new `sarif` reporter writes a SARIF 2.1.0 log beside the JSON report with one result per capped survivor, each carrying its mutant id in `partialFingerprints` so code scanning can track it.

- The new `--since <ref>` option mutates only the lines changed since the merge base with `<ref>`, and falls back to a full run when the Stryker config, a test-runner config, the package manifest, or the lockfile changed.

- The clear-text report adds a `Static mutants:` line with how many mutants are static and their share of the total mutant cost.

- The new `surfacing` option (default `{ perLine: 1, perFile: 7 }`) caps how many survivors are listed per line and per file, while every survivor still counts toward the score.

- With `--incremental`, an unchanged project now skips the initial test run; that run otherwise executes the suite twice to find flaky tests, and a verdict that depends on a flaky test, or any static mutant while a test is flaky, is re-tested instead of reused.

### Patch Changes

- With checkers configured, a mutant is sent to a test runner as soon as its own check group passes instead of waiting for earlier groups, so `mutant` events can arrive out of plan order while the final report keeps plan order.

- Incremental runs no longer hold a test runner while the checkpoint is rewritten after every mutant; the checkpoint is written in the background at most once per second, and an interrupted run still keeps every mutant it finished.

- Fixed a rare hang where a run stopped making progress while a test runner or checker worker waited for a message that had already arrived. The message now always wakes the worker waiting for it.

- Repeating an incremental run with no source change now reuses every verdict in a project that defines no ignore patterns of its own: a run's own reports are no longer treated as changed inputs, and options that cannot change a verdict no longer invalidate reuse — neither the ones that only select which mutants and tests run (a git ref scope, a single mutant id) nor reporting and logging options such as reporters, colors, thresholds, surfacing or log levels.

- A re-tested mutant now runs the test file of its previous killing test first, and mutation reports keep naming the right killing test after tests are added or reordered.

- Incremental runs now reuse verdicts written under a different `incrementalFile`, `incrementalSources`, `tempDirName` or `cleanTempDir`, so a shard can reuse the verdicts another shard recorded for a file that moved between shards.

- Changing only the version in a package manifest that tests import no longer invalidates the incremental verdicts of those tests, so releasing a package keeps its cached mutation results.

## 13.1.0

### Minor Changes

- The `stryker` CLI now continues a caller's trace: when `TRACEPARENT` (and optionally `TRACESTATE`) is set in its environment, the `stryker.cli.run` span and everything beneath it join that trace as a child of the carried span, following the OpenTelemetry environment-carrier specification. An absent or malformed `TRACEPARENT` leaves the run on its own root trace, as before.

### Patch Changes

- The packages now depend on `@systemfsoftware/effect-cell-types` 11.

  - Every tagged error now has a one-line message built from its fields, so a failure names the file, mutant, plugin, worker or exit code involved instead of an empty message. The errors' tags, fields and encoded forms are unchanged.

## 13.0.0

### Major Changes

- A child process exit code is the POSIX status domain now: any value accepted as a `ChildExitCode` is an integer in `0..255`, and a value outside that range is refused. The out-of-memory exit codes are a named, exported domain instead of a private list, so classifying a worker exit depends on a declared value rather than a hidden one.

- The engine's file matching, reporter names, CLI command list, ANSI colours, report stream file name and planned-mutant failures are each declared once. `FileMatcher` keeps only its pattern and hidden-file flag: it no longer carries a `matches` method.

  - The removed `RelativeNormalizedFileName` is replaced by the engine's own normalization, and a report's stream file name is the literal the engine writes.
  - `AnsiColor` is the type of the colour codes rather than a schema, and `CliCommandSchema` plus the reporter-name schemas name the command list and the reporter names.
  - A mutant whose computed timeout is not a finite number now fails planning with the `MutantTimeoutNotFinite` failure naming that mutant.

- Exit codes are one value: `Plugin.ExitCode`, an integer between 0 and 255. The machine stream's failure event, the command's run output, and the run conclusion all carry it, and a run conclusion's outcome is the closed set of run-outcome tags rather than free text.

  `Plugin.ExitCodeFromClass` stays the single exit-class to baseline-code mapping; read a code through it instead of writing the number where an exit class has to become an exit code.

- Mutant ids are decimal index strings. Every schema that carried a mutant id as a plain string now decodes `Mutant.MutantId` and refuses anything else: the mutation report and its mutant results, reporter events (`mutationTestingPlanReady` plans, `mutantTested`), the machine run stream (`mutant` and `verdict`), the survivors prior report, and the mutant coverage keys produced by test runners.

  Mutant ids are minted only as the mutant's canonical non-negative decimal index (`Mutant.MutantId`), including in the instrumenter's planned mutants, placement sites, and checker answers. Consume the new `Mutant.MutantId` schema instead of assuming an arbitrary non-empty string; ids such as `constructor` or `__proto__` no longer decode.

- A mutant's status is declared once, as the eight-value `Mutant.MutantStatus`, plus the named subsets a run partitions on: `Mutant.SurvivorStatus`, `Mutant.RememberedStatus`, `Mutant.EphemeralStatus`, and `Mutant.ActionableStatus`. Import the subset your decision matches instead of re-listing the statuses you accept.

  Mutants are tagged structs now. A status reason decodes only together with a status, and the remembered-mutant and ignored-mutant rows carry the same narrowed status as the subset they were selected by.

- The CLI no longer checks the Node version at startup or prints an `UnsupportedNodeVersion` message. `engines.node` (`>=24.13.1`) is the only statement of support: on an older Node the CLI crashes on the first Node 24 API it calls.

- Human or machine output is declared once, as `OutputMode`, and the reason for that choice once, as `ModeSignal`. The run stream's start and verdict events, the resolved configuration environment, and the machine framer all decode those two schemas.

  A caller that spelled a mode as a plain string union imports the schema's type instead; the duplicate literal lists are gone.

- A plugin load failure is one tagged union. The machine stream's failure event now carries that union — the missing peer, the unsupported peer version, the unrecognized peer, the invalid contribution, or the import that failed — instead of a bare tag string, and a framework refusal's reason is the shared peer-failure subset of the same vocabulary.

  A consumer that compared the failure reason to a string reads the union's tag or its fields instead.

- A report-relative file name is one normalized value again: the canonical file-name brand whose decoder folds backslashes to forward slashes. The separate report file-name brands are gone, and the mutation report and mutation part names are schemas a consumer reads rather than strings it repeats.

- The machine stream's tested-mutant event is one declaration now. `RunEvent.RunMutantTested` is a codec whose type is `Reporter.MutantTested` and whose encoded form is the stream's `{"_tag":"mutant"}` line, so the stream carries the domain event and the boundary renames its tag and fields. The emitted stdout bytes and their order are unchanged.

  Two published names moved with it: `RunEvent.RunMutantTested` no longer constructs (`RunMutantTested.make` is gone; build a `Reporter.MutantTested` instead), and `RunEvent.MetricsResultFromReport.fromFiles` is replaced by the function `RunEvent.metricsResultFromFiles`.

- Source locations are 1-based and validated end to end. `Mutant.Location`, `Mutant.Position`, `Mutant.Span`, `Mutant.OpenEndLocation`, `Mutant.ScriptOrigin`, and `Mutant.LineStarts` replace the former `LocationSchema`, `PositionSchema`, and `OpenEndLocationSchema`; a location whose end precedes its start, or a line or column below 1, no longer decodes.

  - A mutant location always speaks the report contract, so a producer that minted 0-based coordinates or a bare number must switch to the new schemas.
  - An embedded script's origin is a `ScriptOrigin` (1-based line plus a column shift), not a position.
  - Incremental state from releases that stored the earlier column base is no longer matched: those mutants are re-tested, not reused, while the run rewrites the state.

- Test identifiers are one value: `TestRunner.TestId`, a non-empty branded string carrying the runner's `file#test name` form. Test runner results, report test definitions, a mutant's killers and coverers, per-test hit records, and the test-contribution evaluation all speak that one type instead of bare strings.

  Mint one with `TestRunner.TestId.make(...)` where a runner derives a test id; the machine stream and mutation report schemas brand the ids they decode.

- Mutation score thresholds are declared once, as `Report.ThresholdsSchema`: `high`, `low`, and a `break` that is null when no breaking threshold is configured. The option file and the mutation report decode the same schema, and a pair whose `low` is above its `high` is refused with "a mutation score threshold pair has low at or below high".

  The mutation report's thresholds now include `break`, so a consumer reads the breaking threshold from the report instead of recovering it from the embedded reporter configuration.

### Patch Changes

- The TypeScript checker describes a tsconfig document through the schema that declares the keys it interprets, so an override round-trips the document it was given, and the mutant it cannot describe to a checker carries the canonical file-name brand. The plugin contract, configurations, reports, and exit codes are unchanged.

- Stages now run as cells over workflows, multi-item work runs as Effect streams, pools and worker transport use scoped Effect resources, and named operations are traced with Effect.fn. The Angular ignorer now declares @systemfsoftware/stryker-ignorer-kit as a runtime dependency.

- A mutant whose test run exceeds the wall-clock timeout is now reported as `Timeout` (reason `wall-clock-timeout`) and the run continues with the remaining mutants. The hung test-runner worker is killed and replaced instead of aborting the whole run with exit code 4.

- Updated dependencies:
  - @systemfsoftware/stryker-js-vitest-runner@8.0.0

## 12.1.1

### Patch Changes

- The `stryker.cli.run` trace span now records the failure text in its `stryker.run.error` attribute for every failed run. It was empty unless the run was interrupted, so a failed dry run, a failing checker, or a rejected argument left no reason in the exported trace.

## 12.1.0

### Minor Changes

- A piped `stdout` now gets human output, exactly like a terminal. Machine consumers ask for the NDJSON event stream explicitly, with `--json` or `STRYKER_MODE=machine`; `--format text` names the human format, and passing it together with `--json` is a usage error (exit 2). Under `--json`, `stdout` carries wire records and nothing else, while progress status lines and log output stay on `stderr`.

  Every run also writes those wire records to `reports/mutation-stream.jsonl` in human mode too, so a job that shows a readable log still produces the artifact `stryker merge-reports` rebuilds a shard's report from.

  If a script or CI step read NDJSON from a piped run without requesting it, pass `--json` (or set `STRYKER_MODE=machine`) there.

  Custom `RunEventDrain` implementations must accept a required `toStdout` argument in `drainFramed`; pass-throughs can ignore it.

### Patch Changes

- A run whose selected files produce no mutants, for example because no loaded framework claims them, now runs every test in the dry run and finishes with an empty report. With `testRunner: 'vm'` or `'vitest'` it used to fail with "No tests were executed", because the dry run only looked for tests related to those files. The dry run now relates tests only to the files that carry mutants.

- A run whose `mutate` patterns match no file now finishes successfully instead of stopping with an instrument error. It performs the dry run, writes a mutation report with no files, and passes regardless of `thresholds.break`, the same as upstream StrykerJS. A sharded run whose shard receives no file no longer fails.

  `stryker merge-reports` shows `n/a` for a package whose report has no tested mutant, instead of a score of `0.00`.

  Errors reported for the prepare, dry-run, and mutation-testing stages now carry their reason as the error message, so a printed cause no longer shows up as a bare error name.

- `stryker merge-reports` now rebuilds a package's partial report from the mutants recorded in its stream part when the run ended before writing its final report. Earlier versions recognized none of the recorded mutants and reported the package as having no report.

- Mutation runs with `testRunner: 'vm'` finish in about half the time, with the same verdicts. The engine checks mutant groups on every checker process at once, stops the checkers as soon as checking ends, hands their share of `concurrency` to the test runners, and shares a Node compile cache with every worker it starts. The Vitest runner starts the next isolated worker thread while the current test file runs, so each file still gets a fresh thread but no longer waits for one to boot. On a 319-mutant TypeScript project with the TypeScript checker, a run went from 24.9 s to 12.6 s.

- `testRunner: 'vm'` runs Vitest itself on Vitest's isolated `threads` pool instead of an in-process reimplementation, and stays the default `testRunner`. It reports the same test ids, outcomes and per-mutant verdicts as `testRunner: 'vitest'`, so a project whose Vitest config enables browser mode is refused at startup with a message naming `testRunner: 'vitest'`.

  Stryker no longer discovers test files for `vm`: Vitest selects them from your config, as it does for `testRunner: 'vitest'`. A run that loads no test files fails the dry run naming `testFiles`.

## 12.0.0

### Major Changes

- Restore `defineConfig` and `mergeConfig` on `@systemfsoftware/stryker-js/config`. `defineConfig` accepts an options object, a promise of one, or a `(env: ConfigEnv) => …` factory, as in 10.1.1, and `mergeConfig(defaults, overrides)` composes presets again. `StrykerConfig` is again the partial-options type, so `const config: StrykerConfig = defineConfig({ … })` typechecks. Config files written against the 10.1.1 `./config` surface load and typecheck without edits.

  This removes the 11.0.0 `StrykerConfig` class value. If you adopted it:

  - Replace `StrykerConfig.define(…)` with `defineConfig(…)` and `StrykerConfig.merge(…)` with `mergeConfig(…)`, imported from `@systemfsoftware/stryker-js/config`.
  - Replace `StrykerConfig.createDefaultOptions()` and `StrykerConfig.defaultOptions` with `Configuration.createDefaultOptions()` and `Configuration.defaultOptions` from the package entry point.

### Patch Changes

- A failed dry run now says which tests broke and why. The refusal names every failing test with its failure message in the error output and in the log at the default level, instead of reporting only how many failed.

- Installing `@systemfsoftware/stryker-js` on its own now works. `effect` was declared an optional peer even though Stryker imports it at runtime. Package managers never install optional peers, so a project without `effect` failed with `Failed to read config` before the run started. `effect` is now a required peer: pnpm and npm install it automatically, and a project that already uses Effect shares its own copy with Stryker.

- The packages now build on the latest `@systemfsoftware/effect-cell-types` 10.2 cell kinds, with no change to their published behavior.

  - `@systemfsoftware/stryker-test-contribution` exports its evaluator as `Judge`, `TestContribution`, and `TestContributionEvaluator`, and now depends on `effect` directly.

## 11.0.0

### Patch Changes

- A mutation run no longer stalls forever when a checker or test-runner worker stops answering its connection. Previously a request that was in flight when the worker's connection dropped kept waiting on the dead connection, freezing progress until the CI timeout killed the run. Such a request now fails with a typed connection error when its connection drops, and the worker is restarted per the existing crash policy. Only requests already sent on the dropped connection fail: the client still reconnects on its own, and requests made while it reconnects, including the first request to a worker that is still booting, wait for the connection instead of failing.

## 10.2.0

### Minor Changes

- Three opt-in mutators plant Effect concurrency faults on top of the default set, so a mutation run can check that your concurrency tests catch races. `AtomicUpdateSplit` splits read-modify-write calls on `Ref` and `SynchronizedRef` into a separate read, a yield, and a separate write. `SynchronizationRemoval` removes semaphore permits, `Effect.uninterruptible`, and `Effect.uninterruptibleMask`. `FinalizerEscape` stops `ensuring`, `onExit`, `onError`, `onInterrupt`, `acquireRelease`, and `acquireUseRelease` cleanup from running on interruption. All three are off by default. Enable any subset by listing them under `mutator: { optInMutations: [...] }` in your configuration. A name that is not an opt-in mutator fails the run, and the error lists the known names. The replacements use Effect 4 APIs, so a repository on Effect 3.x must not opt in.

## 10.1.2

### Patch Changes

- `@systemfsoftware/stryker-vm-harness` is the in-memory V8 VM test-runner harness that powers `testRunner: 'vm'`. `@systemfsoftware/stryker-js` now depends on it.

- The in-memory V8 VM runner (`testRunner: 'vm'`) now executes suites written for `vitest`, `@effect/vitest`, and `@systemfsoftware/effect-gherkin-spec` out of the box: the usual test surface — `describe`/`it`, `.skip`, `.only`, `.todo`, `.each`, `it.fails`, and hooks — behaves as it does under vitest, and each test is reported on its own with its real failure message instead of one all-tests result. Mutant runs attribute a kill to the exact test that caught the change. A suite that never finishes yields a timeout result instead of hanging the run, unhandled rejections are captured in the run report, module state is fresh on every run, and a suite that cannot compile still fails the run with a typed failure naming the file.

## 10.1.1

### Patch Changes

- Exported declarations that previously took `unknown` now take a defaulted type parameter: calls that omit the type argument are unchanged, and calls that were previously rejected for passing an unconstrained value are accepted. No runtime behaviour changes.

## 10.1.0

### Minor Changes

- A finite mutant is killed or survived from its tests. Timeout is reserved for one named nonterminating trap, detected by a hit bound rather than a wall-clock budget. A wall-clock timeout fails the run instead of being stored as a detected mutant.

## 10.0.1

### Patch Changes

- Effect moves to `4.0.0-rc.116` (with `@effect/platform-node`, `@effect/platform-node-shared`, `@effect/vitest` and `@effect/opentelemetry` on the same release), the `@systemfsoftware/*` toolchain pins move to their current releases, and `vitest` 5 with `oxc-parser` 0.150 come along. Both worker bundles (`stryker-js-typescript-checker`, `stryker-js-vitest-runner`) now inline their whole runtime rather than resolving `effect`, `@effect/*` and the sibling packages from the host's tree, so a worker runs on its own copy of the effect that built it; the project's `typescript` and `vitest` remain the only imports beside Node builtins. The filter-level `arbitrary.candidate` generators that the thresholds schemas carried are gone: v4 no longer reads them, so thresholds still reject a `low` above `high` and the property tests generate the pair from the schema again. Log calls inside `Effect.catch*` handlers moved to `Effect.tapError`/`Effect.tapCause` at the same level and message. `@systemfsoftware/stryker-ignorer-interface` re-exports the 0.150 AST, where `FormalParameterRest.decorators` is now `Array<Decorator>`.

## 10.0.0

### Major Changes

- The machine-mode event stream now tags every event document with `_tag` (previously `kind`), matching the `RunEvent` schema tags. The wire line schema `RunEventWireLine` is exported, so consumers can decode machine-mode stdout lines with the same schema the CLI encodes them with. The event stream's composition surface is now public: `makeRunEventStream`, `RunEventStream`, `RunEventDrain`, `RunEventDrainLive`, and `ResolvedModeInput`.

  Consumers parsing machine-mode stdout must read the `_tag` field instead of `kind`.

### Patch Changes

- A checker that fails now fails mutation testing with that checker's cause, instead of crashing with an empty error. The TypeScript checker type-checks each mutant, so compile errors appear in the report. Verdict counts are non-negative integers; `Metrics` is a class you can build from mutant statuses; a threshold `low` may not exceed `high`.

## 9.0.0

### Major Changes

- The incremental file now carries `incrementalVersion` (the Stryker package version). Stryker writes it on every incremental run and discards an incremental file it cannot parse or whose `incrementalVersion` differs from the running version, falling back to a full mutation testing run instead of failing. `IncrementalReportSchema` requires `incrementalVersion`, and `decodeIncrementalReport` and `IncrementalReportError` are no longer exported.

## 8.0.0

### Major Changes

- The checker request carries a plain data record, not the instrumenter's `Mutant` class. `CheckerRequest.mutants` and `CheckerService.check`/`group` now speak `CheckerMutantWire` - `id`, `fileName`, `mutatorName`, `replacement`, and `location`. A mutant that cannot be described to a checker is skipped instead of reaching it.

  With `OTEL_ENABLED=true` the CLI now exports its OpenTelemetry metrics to `OTEL_EXPORTER_OTLP_ENDPOINT`, and `OTEL_METRIC_EXPORT_INTERVAL` sets the export interval in milliseconds. Checker timings, mutant counts, and worker crashes now reach a metrics backend.

  `ConfigEnv` and `resolveExtends` are no longer exported. Import `ConfigEnv` from the config entry point of the package, and read merged options with `loadConfigCell` or `readConfig` from the package root - either performs the `extends` walk, validation and merge in order.

## 7.0.0

### Major Changes

- The built-in reporters, plugin loading and their types are no longer published
  from separate entry points on `@systemfsoftware/stryker-js`; import them from
  `@systemfsoftware/stryker-js`. The mutant vocabulary — `Mutant`, `Location`,
  `Position` and their schemas — is importable only from
  `@systemfsoftware/stryker-js-instrumenter`.

## 6.1.0

### Minor Changes

- Types that appear on the published CLI and instrumenter APIs are now exported.

### Patch Changes

- Installing the CLI no longer nests the HTML reporter, plugin-interface, plugin-runtime, instrumenter, or ignorer-interface packages. The CLI still includes the HTML reporter. Those packages remain installable on their own.

- Installing the CLI no longer depends on minimatch. mutate and ignorePatterns still accept the same glob syntax.

## 6.0.0

### Major Changes

- `testRunner`, `checkers`, and `ignorers` now carry the plugin and its options together.

  - `testRunner` is `'command'`, `'vm'`, or `{ plugin, options?, nodeArgs? }`.
  - `checkers` is `{ plugin, options?, nodeArgs? }[]`. Each checker is its own plugin.
  - `ignorers` is plugin file URLs. Every ignorer those modules export runs. There is no separate name list.
  - Put Vitest settings on `testRunner.options` (`configFile`, `dir`, `related`). There is no `vitest` block.
  - Put TypeScript checker settings on that checker's `options` (`prioritizePerformanceOverAccuracy`). There is no `typescriptChecker` block.

  Before:

  ```ts
  export default defineConfig({
    testRunner: 'vitest',
    checkers: ['typescript'],
    plugins: [
      import.meta.resolve('@systemfsoftware/stryker-js-vitest-runner'),
      import.meta.resolve('@systemfsoftware/stryker-js-typescript-checker'),
      import.meta.resolve('@systemfsoftware/stryker-ignorer-effect-schema-declarations'),
    ],
    vitest: { configFile: 'vitest.config.ts' },
    typescriptChecker: { prioritizePerformanceOverAccuracy: true },
    ignorers: ['effect-schema-declarations'],
  })
  ```

  After:

  ```ts
  export default defineConfig({
    testRunner: {
      plugin: import.meta.resolve('@systemfsoftware/stryker-js-vitest-runner'),
      options: { configFile: 'vitest.config.ts' },
    },
    checkers: [
      {
        plugin: import.meta.resolve('@systemfsoftware/stryker-js-typescript-checker'),
        options: { prioritizePerformanceOverAccuracy: true },
      },
    ],
    ignorers: [
      import.meta.resolve('@systemfsoftware/stryker-ignorer-effect-schema-declarations'),
    ],
  })
  ```

### Patch Changes

- Unix worker sockets are now owner-read-write once the worker has bound them. Named pipes are unchanged.

- Updated dependencies:
  - @systemfsoftware/stryker-js-plugin-interface@6.0.0

## 5.0.0

### Major Changes

- Plugin entries in `plugins` and `appendPlugins` are now the entrypoints
  themselves, as `file:` URLs, instead of package names Stryker resolved for you.

  Stryker resolved every specifier against its own module before, so a plugin the
  project had installed was only found when Node happened to walk to the right
  `node_modules` from Stryker's location — which is not the project's location for
  a global install, an `npx` run, or a strict isolated store. The project now
  resolves each plugin itself, in the config module where the project's own
  dependencies are visible:

  ```ts
  import { defineConfig } from '@systemfsoftware/stryker-js/config'

  export default defineConfig({
    plugins: [import.meta.resolve('@acme/stryker-runner')],
  })
  ```

  The `--plugins` and `--appendPlugins` flags take the same resolved URLs. A value
  that is not a `file:` URL is refused with the entry named.

  Stryker no longer reports an unresolved specifier as a warning it can continue
  past, because it no longer resolves one: a plugin that cannot be loaded stops
  the run and names the entry, and a plugin that loads but contributes nothing is
  still reported as before.

- The engine and the CLI are one package. `@systemfsoftware/stryker-js` now ships
  the `stryker` binary, the run engine, and the configuration surface, replacing
  `@systemfsoftware/stryker-js-cli` and `@systemfsoftware/stryker-js-engine`, which
  are discontinued.

  Two subpaths are new:

  - `./config` — `defineConfig`, `mergeConfig`, `ConfigEnv`, `StrykerConfig`. Use it
    instead of hand-typing `stryker.config.ts` against the option type.
  - `./promises` — `run`, the same run interpreted for promise callers, so an
    embedding script does not need an Effect runtime.

  Migrate by importing from `@systemfsoftware/stryker-js`. Everything the two
  discontinued packages exported — the option type, `readConfig`, the plugin
  loader, `WorkerLauncher`, and the exit classification — keeps its name and its
  behavior at the new address.

  `@systemfsoftware/stryker-js-language` is gone; it is replaced rather than
  continued. The run-event vocabulary it was carrying — `RunEvents`, `RunIdentity`,
  `RunPhase`, and the `Run*` event schemas — now ships from
  `@systemfsoftware/stryker-js`. Two consequences follow for anyone who imported
  it:

  - The mutant model, the report schemas, and the checker, evaluator and
    test-runner contracts come from `@systemfsoftware/stryker-js-instrumenter`
    and `@systemfsoftware/stryker-js-plugin-interface`. Update those imports.
  - The service identifiers `@systemfsoftware/stryker-js-language/RunEvents` and
    `@systemfsoftware/stryker-js-language/RunIdentity` are now
    `@systemfsoftware/stryker-js/RunEvents` and
    `@systemfsoftware/stryker-js/RunEvents/RunIdentity`. A program that provides or
    looks up either service by its identifier string must use the new one.

  Two more changes reach programmatic callers:

  - `testRunner: 'vm'` runs the test suite in memory. Stryker strips TypeScript from
    the test files during preparation and evaluates them in a fresh V8 context per
    mutant, so a run needs no child process and no manual bundling.
  - `readConfig` and `resolveExtends` take the invocation a configuration is being
    read for, so a `stryker.config.ts` may export a factory receiving
    `{ command, isDryRun, mode, isCi }` and compute its settings per invocation.
    Both keep working for a plain exported object; the extra argument is the
    `command` and output `mode` the loader cannot see for itself.

## 4.0.0

### Major Changes

- The machine-stream event class `MutantTested` (tag `mutant`) is renamed `RunMutantTested`.

  The reporter-protocol event class keeps the name `MutantTested`; the two classes described different events under one name. Serialized stream output is unchanged — the rename is the exported binding only. If you constructed or matched the machine-stream class, import `RunMutantTested` from `@systemfsoftware/stryker-js/Run`.

- Removed the unused `output-file` and `provided-options` entry points — neither carried vocabulary the rest of the package does not already provide.

  If you imported `output-file`, write the directory and file through your own filesystem service. If you imported the `ProvidedStrykerOptions` alias, use `StrykerOptions` from `@systemfsoftware/stryker-js/Schema` instead.

- All subpath entry points are removed; the package exports one root specifier that enumerates every published symbol exactly once.

  `@systemfsoftware/stryker-js/Checker`, `/Schema`, `/Run`, and every other concept specifier are gone. Import the same symbols from `@systemfsoftware/stryker-js` directly. Two names changed while the vocabulary merged into one surface:

  - the machine-stream result type `MutantResult` is now `RunMutantResult` (the serialized report shape keeps the name `MutantResult`);
  - the reporter barrel `./Reporter` merged into `ReporterEvent`: `ReporterFailed` now lives beside the event classes, and the unused `REPORTER_SCHEMA_VERSION` constant is deleted.

  Duplicate publications of `MutantStatus`, `Position`, `Location`, and their schema values now resolve to the report-format home, so every symbol has exactly one import path.

### Patch Changes

- The recommended oxlint set now carries `workflow-variant-constructed` and `runtime-construction-placement` at `error`, and the make-keyed workflow rules recognize the `Workflow.total` and `Workflow.andThen` constructors as lawful workflow construction.

- Updated dependencies:
  - @systemfsoftware/effect-cell-types@8.0.0

## 3.0.2

### Patch Changes

- Releases the workspace so its published versions track the shared dependency graph this change moves.

- The `@systemfsoftware/source` export condition is gone. It resolved to a package's TypeScript sources for editors and in-repo typechecks; each package now exports only its built entry. If your tsconfig sets `customConditions: ["@systemfsoftware/source"]`, or a bundler config names that condition, remove it — resolution falls back to the built entry, which is what every consumer already got.

## 3.0.1

### Patch Changes

- Updated dependencies:
  - @systemfsoftware/effect-cell-types@7.0.0

## 3.0.0

### Major Changes

- Reporter plugins are now pull-stream consumers: a reporter exports a factory
  that returns an async consumer of the four run events, instead of registering
  an Effect layer that provides the `Reporter` capability service.

  - Removed: `ReporterService`, `broadcastReporter`, `NamedReporter`, the
    `Reporter` service class, and the legacy event payload types.
  - The event protocol ships as a Standard Schema object; validate and infer it
    with `import { ReporterEventSchema, type ReporterFactory, type ReporterInit }
    from '@systemfsoftware/stryker-js/ReporterEvent'`.
  - Event payloads are narrowed: the dry-run event no longer carries the coverage
    map; the plan event carries reduced mutant descriptors instead of full run
    options; `mutantTested` drops `killedBy`, `coveredBy`, `static`,
    `testsCompleted` and `statusReason`, and renames `mutatorName` to `mutator`.
  - `ReporterFailed.event` now names the event kind being processed instead of a
    lifecycle method name; `'wrapUp'` no longer occurs.
  - An unknown reporter name now fails the run at startup instead of being
    silently ignored. A reporter that fails on the terminal report now fails the
    run; a reporter that fails earlier is logged and detached with the exit code
    unchanged.
  - `@systemfsoftware/stryker-js-engine/builtin-reporters` no longer exports
    `strykerPlugins`; call `makeBuiltinReporterFactories({ fileSystem, path })`.
  - The built-in json and clear-text reporters write their notices directly to
    stdout and stderr instead of the Effect logger, and the html reporter no
    longer depends on `@effect/platform-node`.

- Remove the --llms command manifest: the CLI no longer accepts --llms and the Run stream no longer carries a manifest terminal event.

## 2.0.0

### Major Changes

- The packages are renamed. `plugin-api` is now `@systemfsoftware/stryker-js`, the
  language every plugin is written against. `mutation-run` is split: the run
  itself is `@systemfsoftware/stryker-js-engine`
  (host-neutral, no Node on its manifest) and the Node process entries are
  `@systemfsoftware/stryker-js-cli`, which owns the worker files and the runtime
  gate. `mutation-report` is now `@systemfsoftware/stryker-js-html-reporter`.
  `@systemfsoftware/stryker-js-platform-node` is never published — do not install
  it. Install the new names and change your imports.

  Options types moved. `StrykerOptions`, `PartialStrykerOptions` and `LogLevel` are
  imported from the `Schema` export; `Mutant`, `MutantStatus`, `Position` and
  `Location` from the `Mutant` export. Point a config's `extends` at the language
  package's `Schema` export.

  `MutantStatus` accepts one spelling per outcome: `Killed`, `Survived`,
  `NoCoverage`, `Timeout`, `CompileError`, `RuntimeError`, `Ignored` and `Pending`.
  The lowercase and abbreviated forms — `killed`, `timedOut`, `noCoverage` and the
  rest — are gone. A comparison against a removed spelling never matched the value
  the reporter actually produced, so check any status comparison you wrote.

  Statuses, plugin kinds, exit classes and AST formats are string literal unions
  rather than enums, so read them as their string values. Member access such as
  `ExitClass.VerdictFail` no longer resolves.

  A plugin no longer receives a logger, and the logger port is gone. Plugins log
  through Effect, and the host decides where that output goes.

  The bundled base preset is gone. A config inherits from the language package's
  `Schema` export and states the thresholds, reporters and plugins it wants; you no
  longer silently inherit a package manager, a plugin list or a break threshold.

- An evaluator now answers with the verdict it reached instead of failing to
  report one.

  `Evaluator.evaluate` returns `ExitClass | null` on the success channel: the
  class the run should end in, or `null` for nothing to report. `ExitClass` is
  exported from `@systemfsoftware/stryker-js/evaluate`. The error
  channel is for the evaluator itself breaking — a report it cannot read, a
  decision it cannot reach.

  Previously the only way to report a failed gate was to fail, which a caller
  could not tell apart from the evaluator crashing, so neither the exit code nor
  the message could distinguish them. If you wrote an evaluator that failed to
  signal a verdict, return the class instead.

  A run's verdict is now the most severe class anyone reported — the score against
  your `break` threshold, plus every evaluator's answer.

- Plugins are written against Effect instead of Promise.

  `Checker`, `TestRunner`, `Reporter`, `Ignorer` and `Evaluator` are capability services whose operations return an `Effect`. Provide your plugin as a `Layer` through `declarePlugin`; the class, factory and value declarations are gone, along with the `typed-inject` dependency. Implement the operations that were optional — return `Effect.void` where there is nothing to do, and one group per mutant from `group` if you have no grouping opinion.

  Each capability fails with a tagged error. Outcomes are not failures: a killed mutant, a survivor and a compile error in the code under test are successful results.

  Read the sandbox path from `SandboxDirectory`. `commonTokens`, `tokens` and the plugin context types are removed. `determineHitLimitReached` returns an `Option`.

### Minor Changes

- `RENDERED_OPTION_DEFAULTS` is exported from the `core` entry point. It carries
  the four option defaults that appear in human-readable help text, so a tool
  printing "the default is X" reads the same value the option schema applies
  instead of restating it.

- The shared helpers package is gone. Nothing installs it any more, and the
  handful of helpers worth sharing now live in the plugin contract next to the
  types they serve:

  - `strykerReportBugUrl`, `normalizeFileName`, `propertyPath`, `errorToString`
    and `isErrnoException` from `@systemfsoftware/stryker-js/core`
  - `noopLogger` from `@systemfsoftware/stryker-js/logging`
  - `testFilesProvided` from `@systemfsoftware/stryker-js/test-runner`

  If you imported any of those, change the specifier. Everything else it exported
  had no consumer and is removed: use `Predicate.isNotNullish` from Effect in place
  of `notEmpty`, and `RegExp.escape` in place of `escapeRegExp`.

- Checker and test-runner workers now talk over Effect's own worker RPC, and every
  call they exchange is a declared operation with a declared result.

  Before, the parent and its workers spoke a protocol written by hand: messages were
  newline-delimited JSON, arguments were typed as "any JSON value", and each method
  was reached by name through a proxy. Nothing checked that a payload was one the far
  end could serve, so a value it could not read was refused after it arrived, and a
  call whose message never landed was waited on anyway.

  The six operations that cross that boundary — a checker's `check` and `group`, a
  runner's `capabilities`, `dryRun` and `mutantRun` — now each name what they take
  and what they return, and the options a worker starts from are sent once when it
  starts rather than as a first method call. A payload that does not fit is refused
  where it is built, and a worker that cannot answer fails the call that was waiting.

  The two worker entry points are no longer importable subpaths of this package.
  They were only ever spawned as processes, and the paths resolved to TypeScript
  sources that could not be executed.

### Patch Changes

- A mutation run that is killed mid-way keeps every completed mutant: the JSONL progress stream is flushed after each result, and incremental mode writes remembered verdicts as they finish so the next run continues instead of starting over.

  Remembered killed mutants still name the tests that killed them, so a resumed run's report matches a complete run.

  The progress stream path is progressStreamFile (default reports/mutation-stream.jsonl) and can be set in config or with --progressStreamFile.

- New version is published through npm trusted publishing, so it carries a provenance attestation you can verify.

- Peer Effect requirement advances to 4.0.0-rc.112. No API changes.

- An oversized message between the runner and a worker now fails the run with a
  reason instead of exhausting memory. Each side of the connection reads frames
  up to 16 MiB, which leaves headroom over the largest legitimate payload — a dry
  run carrying per-test coverage — and a frame past the limit fails the calls
  waiting on it rather than growing until the process dies.

- Each of these packages now has a README, so its registry page says what the package is, how
  to install it, and what to import or register — previously the page was blank. The lint
  plugins show the configuration line that enables what they recommend.

  `@systemfsoftware/stryker-js-html-reporter` also carries its licence text

- These packages no longer install dependencies they never imported, so installing them pulls less into your tree.

  `tslib` is gone from all six. The mutation runner additionally stops installing `lodash.groupby`, `semver` and `source-map`, and the command line interface stops installing `@effect/platform-node-shared`. Nothing exported changes.

- Published packages no longer carry build artifacts left over from earlier builds. One package was shipping about a megabyte of bundled test-runner internals this way.

- The closing verdict line carries its findings again. It had shrunk to the score alone, so a consumer reading the stream could no longer see the score limits the run was held to, where the report was written, or which mutants survived — the survivors were reported while the run was in flight and then absent from the summary that closes it.

  The verdict now states the thresholds, the report path, and every surviving mutant with its file, position, mutator and replacement.

## 1.0.0

### Major Changes

- The console log threshold is now scoped to the run that set it. Two runs in one
  process no longer share it, so a run that lowers its own level can no longer
  quieten another run happening alongside it.

  `setEngineLogLevel` is removed. The level travels with the run.

- `runMutationTest` now requires the run-identity services to be provided by the caller; the effect names them in its requirements channel.

- The public Run subpath's shouldKeepTempDir now accepts any failure channel instead of only S.SchemaError; the runMutationTest signature and event surface are unchanged

### Patch Changes

- Updated dependencies:
  - @systemfsoftware/effect-cell-types@6.0.0

## 0.2.0

### Minor Changes

- Plugin code can now ask for the module-loader service instead of touching the host module API: it exposes the same `createRequire`/`isBuiltin` surface as the host module module, and the Node engine supplies it automatically. Plugins that declare their environment through the engine's plugin declaration get the service without extra wiring; upgrades should move the engine and its plugins in the same release.

### Patch Changes

- Refreshed builds on the platform-services dependency graph; the packages no longer reach for host builtins directly. No CLI flags or option names change.

## 0.1.1

### Patch Changes

- Re-published against the oxc-based instrumenter: workspace dependency ranges move to the new instrumenter major; no package's own behavior changes in this release.

## 0.1.0

### Major Changes

- Three packages are renamed. `plugin-api` is now `@systemfsoftware/stryker-js`, the
  language every plugin is written against. `mutation-run` is now
  `@systemfsoftware/stryker-js-platform-node`, the Node host that runs a mutation
  test. `mutation-report` is now `@systemfsoftware/stryker-js-html-reporter`.
  Install the new names and change your imports.

  Options types moved. `StrykerOptions`, `PartialStrykerOptions` and `LogLevel` are
  imported from the `Schema` export; `Mutant`, `MutantStatus`, `Position` and
  `Location` from the `Mutant` export. Point a config's `extends` at the language
  package's `Schema` export.

  `MutantStatus` accepts one spelling per outcome: `Killed`, `Survived`,
  `NoCoverage`, `Timeout`, `CompileError`, `RuntimeError`, `Ignored` and `Pending`.
  The lowercase and abbreviated forms — `killed`, `timedOut`, `noCoverage` and the
  rest — are gone. A comparison against a removed spelling never matched the value
  the reporter actually produced, so check any status comparison you wrote.

  Statuses, plugin kinds, exit classes and AST formats are string literal unions
  rather than enums, so read them as their string values. Member access such as
  `ExitClass.VerdictFail` no longer resolves.

  A plugin no longer receives a logger, and the logger port is gone. Plugins log
  through Effect, and the host decides where that output goes.

  The bundled base preset is gone. A config inherits from the language package's
  `Schema` export and states the thresholds, reporters and plugins it wants; you no
  longer silently inherit a package manager, a plugin list or a break threshold.

- An evaluator now answers with the verdict it reached instead of failing to
  report one.

  `Evaluator.evaluate` returns `ExitClass | null` on the success channel: the
  class the run should end in, or `null` for nothing to report. `ExitClass` is
  exported from `@systemfsoftware/stryker-js/evaluate`. The error
  channel is for the evaluator itself breaking — a report it cannot read, a
  decision it cannot reach.

  Previously the only way to report a failed gate was to fail, which a caller
  could not tell apart from the evaluator crashing, so neither the exit code nor
  the message could distinguish them. If you wrote an evaluator that failed to
  signal a verdict, return the class instead.

  A run's verdict is now the most severe class anyone reported — the score against
  your `break` threshold, plus every evaluator's answer.

- Plugins are written against Effect instead of Promise.

  `Checker`, `TestRunner`, `Reporter`, `Ignorer` and `Evaluator` are capability services whose operations return an `Effect`. Provide your plugin as a `Layer` through `declarePlugin`; the class, factory and value declarations are gone, along with the `typed-inject` dependency. Implement the operations that were optional — return `Effect.void` where there is nothing to do, and one group per mutant from `group` if you have no grouping opinion.

  Each capability fails with a tagged error. Outcomes are not failures: a killed mutant, a survivor and a compile error in the code under test are successful results.

  Read the sandbox path from `SandboxDirectory`. `commonTokens`, `tokens` and the plugin context types are removed. `determineHitLimitReached` returns an `Option`.

### Minor Changes

- `RENDERED_OPTION_DEFAULTS` is exported from the `core` entry point. It carries
  the four option defaults that appear in human-readable help text, so a tool
  printing "the default is X" reads the same value the option schema applies
  instead of restating it.

- The shared helpers package is gone. Nothing installs it any more, and the
  handful of helpers worth sharing now live in the plugin contract next to the
  types they serve:

  - `strykerReportBugUrl`, `normalizeFileName`, `propertyPath`, `errorToString`
    and `isErrnoException` from `@systemfsoftware/stryker-js/core`
  - `noopLogger` from `@systemfsoftware/stryker-js/logging`
  - `testFilesProvided` from `@systemfsoftware/stryker-js/test-runner`

  If you imported any of those, change the specifier. Everything else it exported
  had no consumer and is removed: use `Predicate.isNotNullish` from Effect in place
  of `notEmpty`, and `RegExp.escape` in place of `escapeRegExp`.

- Checker and test-runner workers now talk over Effect's own worker RPC, and every
  call they exchange is a declared operation with a declared result.

  Before, the parent and its workers spoke a protocol written by hand: messages were
  newline-delimited JSON, arguments were typed as "any JSON value", and each method
  was reached by name through a proxy. Nothing checked that a payload was one the far
  end could serve, so a value it could not read was refused after it arrived, and a
  call whose message never landed was waited on anyway.

  The six operations that cross that boundary — a checker's `check` and `group`, a
  runner's `capabilities`, `dryRun` and `mutantRun` — now each name what they take
  and what they return, and the options a worker starts from are sent once when it
  starts rather than as a first method call. A payload that does not fit is refused
  where it is built, and a worker that cannot answer fails the call that was waiting.

  The two worker entry points are no longer importable subpaths of this package.
  They were only ever spawned as processes, and the paths resolved to TypeScript
  sources that could not be executed.

### Patch Changes

- New version is published through npm trusted publishing, so it carries a provenance attestation you can verify.

- An oversized message between the runner and a worker now fails the run with a
  reason instead of exhausting memory. Each side of the connection reads frames
  up to 16 MiB, which leaves headroom over the largest legitimate payload — a dry
  run carrying per-test coverage — and a frame past the limit fails the calls
  waiting on it rather than growing until the process dies.

- Each of these packages now has a README, so its registry page says what the package is, how
  to install it, and what to import or register — previously the page was blank. The lint
  plugins show the configuration line that enables what they recommend.

  `@systemfsoftware/stryker-js-html-reporter` also carries its licence text

- These packages no longer install dependencies they never imported, so installing them pulls less into your tree.

  `tslib` is gone from all six. The mutation runner additionally stops installing `lodash.groupby`, `semver` and `source-map`, and the command line interface stops installing `@effect/platform-node-shared`. Nothing exported changes.

- Published packages no longer carry build artifacts left over from earlier builds. One package was shipping about a megabyte of bundled test-runner internals this way.

- The closing verdict line carries its findings again. It had shrunk to the score alone, so a consumer reading the stream could no longer see the score limits the run was held to, where the report was written, or which mutants survived — the survivors were reported while the run was in flight and then absent from the summary that closes it.

  The verdict now states the thresholds, the report path, and every surviving mutant with its file, position, mutator and replacement.

- Updated dependencies:
  - @systemfsoftware/effect-cell-types@5.0.0
