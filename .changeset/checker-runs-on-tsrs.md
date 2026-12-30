---
"@systemfsoftware/stryker-js-typescript-checker": minor
"@systemfsoftware/stryker-js": none
---

Add a `typescriptChecker.compiler` option, `typescript` (default) or `tsrs`. Selecting `tsrs` runs the checker's compiler process, compilation checks and type queries on the optional `tsrs` peer. An unknown compiler option and a selected `tsrs` that is not installed fail with typed configuration errors; the missing-compiler error carries the install command.
