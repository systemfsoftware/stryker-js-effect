---
"@systemfsoftware/stryker-js": minor
---

Export every public type its four typed entry points name: the AST and plugin-interface types, configuration and worker schemas, implementation ports and TypeId symbols. Workspace interface packages now remain external imports in the built declarations instead of being copied into them, with no change to runtime behaviour.
