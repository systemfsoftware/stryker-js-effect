# Integration oracle

`@systemfsoftware/stryker-oracle` holds the pure laws and implementation-level oracle tests used by the host-process integration suite:

- annotation parsing, confirmation, matching and status-closure workflows
- fixture manifest parsing and catalog resolution
- installation-closure and placement-closure checks
- the witness registry and in-source workflow property tests

Its implementation-level tests run with:

```bash
pnpm --filter @systemfsoftware/stryker-oracle test
```
