---
"@systemfsoftware/stryker-js": patch
"@systemfsoftware/stryker-js-instrumenter": patch
"@systemfsoftware/stryker-js-plugin-interface": minor
---

Keep instrumented files, report sources, project paths and canonical file names aligned on Windows through one platform-aware conversion, refuse a POSIX file name holding a backslash at the instrumenter and rerun boundaries, fix the dry-run and mutation-test-plan file lookups, and open progress streams without truncating an append handle on Windows.
