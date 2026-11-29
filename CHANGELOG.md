# Changelog

Entries are never rewritten. The numbering is a proposal.

## 1.0.0

First consolidated version. Two earlier sets of gates are merged into one library with one schema.

- 103 gates: 59 from the earlier registry plus 44 from the gate library on genspec.dev. Seven ids existed in both and the earlier registry's version was kept.
- One schema (`schema.json`), a validator and a generated `index.json`.
- Finance gates (simulation and trading systems) moved to `domains/finance/`.
- Evidence from field use was rewritten as anonymous patterns in six gates. Internal ticket ids and project names were removed.
- References to a retired tool were replaced with neutral names (`gates.config.yaml`, `.gs/`).
- Licenses added: CC BY 4.0 for texts, MIT for scripts.
- Normalised values: status `ready` became `proposed`. Values of `gsProperty` outside the seven GS properties were reassigned (`accountable` to `auditable`, `convergence` to `bounded`) and a maintainer should review them.
- Gates that came from the genspec.dev library were converted to the same fields. Their `evidence` is empty and the validator reports it as a warning.
