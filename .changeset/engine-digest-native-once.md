---
"@systemfsoftware/stryker-js": patch
---

Hash the engine's own files with the platform's SHA-256 implementation instead of in JavaScript, reducing startup CPU. The digest is unchanged, so incremental reports written earlier remain reusable.
