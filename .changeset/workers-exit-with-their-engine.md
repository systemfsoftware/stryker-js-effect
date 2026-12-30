---
"@systemfsoftware/stryker-js": patch
"@systemfsoftware/stryker-js-vitest-runner": patch
"@systemfsoftware/stryker-js-typescript-checker": patch
"@systemfsoftware/stryker-js-plugin-interface": none
---

Test-runner and checker workers exit when the engine that started them is killed. A run ended by `SIGKILL` or the out-of-memory killer used to leave every worker running.
