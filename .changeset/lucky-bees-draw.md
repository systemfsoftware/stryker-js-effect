---
"@systemfsoftware/stryker-js": patch
---

Incremental runs read the dependency closure from a pnpm 12 lockfile again. pnpm 12 writes its own environment lockfile as a first YAML document, which made every run report `LockfileUnparseable` and re-test whenever any part of the lockfile changed.
