---
"@systemfsoftware/stryker-js-typescript-checker": major
---

Require TypeScript 7.1 and use its snapshot API. Installing the published checker 10.x alongside TypeScript 7.1 crashed at startup because it imported a TypeScript entry point that 7.1 removed; this release runs on TypeScript 7.1 and fixes that crash.
