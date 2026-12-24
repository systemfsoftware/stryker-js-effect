---
"@systemfsoftware/stryker-js-plugin-runtime": major
---

Require `effect` 4.2.1 or newer. `RuntimeTrace.TraceContextPartsFromEffectSpan` now decodes only: encoding through it fails, because an Effect span keeps just the sampled flag and could not give the same parts back.
