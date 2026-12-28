---
"@systemfsoftware/stryker-js-plugin-runtime": major
---

`RuntimeTrace.TraceContextPartsFromEffectSpan` now decodes only: encoding through it fails, because an Effect span keeps just the sampled flag and could not give the same parts back.
