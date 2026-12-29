---
"@systemfsoftware/stryker-js": major
---

Stryker resolves configuration discovery, relative config paths, and default prior-report paths from the run's base path instead of the process working directory. `Configuration.readConfig` callers pass `basePath` in the config invocation.
