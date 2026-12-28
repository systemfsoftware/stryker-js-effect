---
"@systemfsoftware/stryker-js": patch
---

Reuse one engine identity digest for the whole process and compute it with the platform's SHA-256 implementation, reducing startup CPU. The digest is unchanged, so incremental reports written earlier remain reusable.
