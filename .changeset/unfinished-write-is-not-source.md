---
"@systemfsoftware/stryker-js": patch
---

A run killed while it saves its incremental file no longer makes the next run start over. The unfinished temporary file was counted as a changed project file. Completed runs also stop leaving empty `main.json.*` folders beside the report.
