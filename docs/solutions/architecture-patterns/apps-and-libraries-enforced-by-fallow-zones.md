---
title: A folder move is not an import boundary until a zone check refuses the wrong direction
date: 2026-12-28
category: architecture-patterns
module: repo
problem_type: architecture_pattern
component: repository-architecture
severity: high
applies_when:
  - one workspace holds deployable applications and reusable libraries
  - a contract package must stay independent of every implementation
  - a test suite must exercise the shipped surface rather than implementation internals
retire_when: an application and its libraries no longer share one workspace
tags: [fallow, import-boundary, zones, applications, libraries, dependency-cruiser]
---

# A folder move is not an import boundary until a zone check refuses the wrong direction

## The wrong assumption

Moving the executable and the packaging composition into an applications folder was
mistaken for separating applications from libraries. A directory name does not change
the import graph. Every library could still reach the application by a relative path,
every contract could still import an implementation, one application could still import
another, tests could still reach into implementation source, and two tools still
reported overlapping parts of the same rule with different exemptions.

The same assumption reappears in miniature: treating a new directory as a new boundary,
allocating a permission for every conceivable import instead of the imports that exist,
or declaring a folder layout in several scripts and lint configurations. Each leaves a
second path around the intended design.

## How to spot it

- A reusable package imports the executable, its directory bundle, or a sibling
  package's private source file.
- A wire contract imports a library or an application, or re-exports their types.
- An application imports another application except the single composition that bundles
  both.
- An integration test imports application or plugin source instead of a contract and the
  shipped package surface.
- A module imports another module's internal file instead of its public entry, or a
  module imports the composition root.
- A zone grants an import permission that no file in that zone uses.
- A file belongs to no zone, or an unresolved or unlisted import passes because no rule
  owns it.
- A tool boundary duplicates another tool's rule: two unresolved-import checks, two
  production-dev-dependency checks, or two cycle checks with different treatment of
  type-only edges.
- The application folder name is repeated in scripts, test harnesses, lint settings and
  package tools, so moving the folder leaves stale paths behind.

## What would have caught it

- One zone declaration covers every analyzed file, and each zone lists the zones it may
  import; an unmapped file is an error rather than an exception.
- Contracts have public entry files, so importing their internals is refused; engine
  modules get the same rule before they are lifted into libraries.
- Zone permissions are reduced to imports the files actually make, so a new dependency
  crosses a reviewable boundary instead of inheriting an old blank allowance.
- Every closed zone pair is proved by planting a forbidden import and requiring the zone
  check to refuse it; a check that never fires is untested, not permissive by accident.
- Each rule has one owner. A second tool remains only for a relation the zone checker
  cannot express, such as package-internal paths while several packages share a zone or
  transitive reachability from one entry inside a package.
- The folder layout is stated once and consumed by the scripts, test harness and lint
  configuration that need it, so a folder change cannot leave a second hard-coded copy.

## Architectural invariants

- An application is one composition root. It may import module public entries and
  contracts; it holds no reusable implementation and no second policy.
- A library may import contracts and no application. A contract imports neither a
  library nor an application.
- One application does not import another; the packaging composition is the only
  exception because its job is to bundle them.
- A module imports another module only through its public entry file. Concrete
  implementations are wired at the composition root.
- Tests live on the test side. Integration tests use the shipped surface and contracts,
  never implementation source.
- The check that owns a relation is the only check that decides it. Duplicate rules are
  deleted together with their probes; a rule kept in a second tool has a named relation
  the first tool cannot express.

## Why this works

An import boundary is a property of the graph, not of the directory tree. A zone
configuration makes the allowed graph explicit, assigns every source file to a zone, and
turns each wrong direction into a failing finding. Public entry files make the boundary
fine-grained enough that one module cannot reach past another's contract. Closing
permissions to observed imports keeps the allowed graph from growing silently, and
proving each closed pair shows the check can actually refuse.

Keeping one owner per relation matters because two checkers with different exemptions
eventually disagree: one passes a forbidden import and the other reports it, so the
passing one is disabled or ignored. The remaining check should name the relation it
alone can see and no more.

## Limits

A zone checker assigns files to groups by path and cannot express a prohibition that
depends on package boundaries inside one group or on transitive reachability from one
entry point inside a package. Those relations remain with a second checker until the
zone layout is split or the check gains a per-package or reachability rule. Tool settings
and generated inputs that live outside the language's module resolver need an explicit
ignore with its reason; an unlisted exemption without a named reason is the same wrong
assumption returning as configuration.
