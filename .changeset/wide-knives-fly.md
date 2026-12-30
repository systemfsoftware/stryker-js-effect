---
"@systemfsoftware/stryker-js": patch
"@systemfsoftware/stryker-js-vitest-runner": patch
---

Reuse decisions treat only a missing file as absent, record no closure digest when analysis fails instead of reusing a digest from other inputs, and the Vitest runner now ignores a project's `isolate: false` setting and runs each test file in an isolated worker, costing per-file worker startup so each file's module evidence is its own.
