---
"@systemfsoftware/stryker-js-instrumenter": minor
---

Export the types the public API names: the AST and format-hook contracts (Format.Ast and its script/embedded variants, ScriptHooks, ParserContext, PrinterContext, ParseFailed, PrintFailed, AstTransformer, TransformerContext, TransformerOptions), Mutator.InstrumenterMutant, Mutator.MutantCollector, Mutator.MutantTuple, Mutator.MutatorOptions and Instrument.InstrumenterOptionsSchema. The built declarations now import @systemfsoftware/stryker-ignorer-interface instead of inlining syntax tree copies, shrinking index.d.mts from 64 KB to 17 KB. instrument() returns the public InstrumentResult interface.
