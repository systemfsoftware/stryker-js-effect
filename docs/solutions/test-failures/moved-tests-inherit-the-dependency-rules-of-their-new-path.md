---
title: A moved test inherits the dependency rules of its new path
date: 2026-12-29
category: test-failures
module: ignorer-kit, stryker-js-cli-contract, stryker-js-plugin-interface
problem_type: dependency boundary changed by test placement
input_shape: solution
subject: Moving tests beside their source or into application packages changes which dependency-cruiser rules see them
applies_when:
  - moving a test from a package-level tests directory into src
  - moving a package test into an application test package
  - a dependency-cruiser check reports package-reaches-no-other-package-internals or ignorer-kit-root-reaches-no-parser after a test move
---

# A moved test inherits the dependency rules of its new path

## The wrong assumption

That a test keeps its dependency permissions when it moves. Dependency-cruiser
rules match importers by path, not by whether the file is a test. Moving a test
under a package's source tree or into an application package gives it the edges
and zone rules of its new location.

## How to spot it

- `package-reaches-no-other-package-internals` fires when an application test
  imports another workspace package's generator script by relative path. A
  script is not a published export; the fix is to rebuild the expected artifact
  from public schemas and exports (`MutantStatusSchema`,
  `SpanTaxonomy.spanMembers`, `StockCatalog.StockCatalog`, `RunEvent.RunEvent`)
  or from the pinned upstream document.
- `ignorer-kit-root-reaches-no-parser` fires when a test of `testIgnorer` sits
  outside the exempt `src/tester/` subtree and reaches the parser through the
  tester. The test belongs inside the tester subtree's `__tests__` directory,
  which shares the exemption and still satisfies the unit-test convention.
- The commit hook formats, lints and typechecks moved files; dependency-cruiser
  runs at push, so a locally green move can still be refused on its new edges.

## What would have caught it

Reading the `from.path` and `pathNot` conditions of the dependency rules before
choosing the destination. A test's destination is chosen for the rules it will
be governed by, not only for where its source lives. The pre-push
dependency-cruiser check names the offending importer and target; treat that
output as a placement error rather than an import to suppress.
