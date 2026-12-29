---
"@systemfsoftware/stryker-js": major
---

Stryker resolves configuration discovery, relative config paths, default prior-report paths, and the relative option paths for incremental inputs, the progress stream, reporters, and the temp directory from the run's base path instead of the process working directory, and `Configuration.readConfig` callers pass `basePath` in the config invocation.
