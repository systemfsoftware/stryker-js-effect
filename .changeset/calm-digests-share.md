---
"@systemfsoftware/stryker-js": major
"@systemfsoftware/stryker-js-instrumenter": major
"@systemfsoftware/stryker-js-typescript-checker": major
"@systemfsoftware/stryker-js-vitest-runner": patch
---

Hash and draw random bytes through Effect's `Digest` and `SecureRandom` services instead of `@noble/hashes` or Node's crypto module. Digests stay byte for byte identical, so saved reports and incremental cache keys remain valid. Public functions and layers that hash now require `Digest`; `Engine.nodePlatformLayer` and the CLI provide it. A run whose checker cannot compute its program digest now fails with that error instead of finishing without some verdicts.
