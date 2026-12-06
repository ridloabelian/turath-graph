# `turath-graph` Open Dataset (`data/graph/`)

All structured JSON files in `data/graph/` and compiled exports (`*.sqlite`, `*.graphml`, `*.jsonld`, `*.json`) are licensed under **Creative Commons Attribution 4.0 International (`CC-BY-4.0`)** — see [`../LICENSE-DATA`](../LICENSE-DATA).

## Zero-Hallucination & Provenance Policy

1. **Historical Verification Required:** Every jurist (`death_ah`, `madhhab`, `tabaqah`, `rank_in_madhhab`), book genre (`matan`, `sharh`, `hashiyah`, `taqrirat`, `mukhtashar`, `nazm`, `fatwa_collection`, `comparative_fiqh`), lineage relation (`SHARH_OF`, `HASHIYAH_OF`, `TAQRIRAT_OF`, `MUKHTASHAR_OF`, `NAZM_OF`, `DEPENDS_ON`, `SUPERSEDES_IN_TARJIH`), and *mu'tamad* status MUST be verified against classical *madkhal*, *tarjih*, *tabaqat*, or comparative *fiqh* references listed in `bibliography.json`.
2. **Separation of Fact vs. Citation:** Every verified node stores its factual attributes separately from its `sources: [{ bib_id, locator?, note? }]` references.
3. **External Shamela & OpenITI URIs (`null` Policy):** In `v0.2.0`, `external_uris.shamela` and `external_uris.openiti` are strictly set to `null` across all `122` books because individual Shamela v4 book IDs were not directly scraped during initial curation. **Never guess or synthesize a `shamela:<id>` identifier.** Only add `shamela:<book_id>` after verifying the exact edition ID on `shamela.ws`.
4. **Chronological & DAG Integrity:** Any new lineage edge `child -> parent` is automatically checked by `npm run validate`:
   - Must not introduce cycles in the lineage/*tarjih* DAG.
   - Child book's maximum author `death_ah` must be `>=` parent book's minimum author `death_ah`, unless an explicit `chronological_exception` with a valid `source_bib_id` documents historical co-editing or posthumous redaction.

## Contributing Verified Additions

1. Add or update entries in `data/graph/*.json` citing valid `bib_id` records from `bibliography.json`.
2. Run `npm run sync:edges` to deterministically regenerate derived `AUTHORED_BY`, `ADDRESSES_MASALAH`, and `CITES_DALIL` edges.
3. Run `npm run typecheck && npm test && npm run validate && npm run build`.
4. Open a pull request describing the primary source verification used.
