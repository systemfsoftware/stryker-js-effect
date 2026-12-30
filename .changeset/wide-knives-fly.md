---
"@systemfsoftware/stryker-js": patch
"@systemfsoftware/stryker-js-vitest-runner": patch
---

Reuse decisions treat only a missing file as absent, record no closure digest when analysis fails instead of reusing a digest from other inputs, and keep Vitest workers isolated so each test file's module evidence is its own.
