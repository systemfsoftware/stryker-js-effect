---
"@systemfsoftware/stryker-js": minor
---

Export every public type its four typed entry points name: the AST and plugin-interface types, configuration and worker schemas, implementation ports and TypeId symbols. The library entries now load `@systemfsoftware/stryker-framework-interface`, `@systemfsoftware/stryker-ignorer-interface`, `@systemfsoftware/stryker-js-cli-contract`, `@systemfsoftware/stryker-js-html-reporter`, `@systemfsoftware/stryker-js-instrumenter`, `@systemfsoftware/stryker-js-plugin-interface` and `@systemfsoftware/stryker-js-plugin-runtime` as dependencies instead of carrying copies, so installing `stryker-js` installs them. The command line is unchanged.
