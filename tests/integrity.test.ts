import { describe, expect, it } from 'vitest';
import { loadDataset } from '../src/data/loader.js';
import { validateDataset } from '../src/engine/validator.js';
import { ShamelaUriSchema, type TurathDataset } from '../src/schema/graph.js';

function cloneDataset(ds: TurathDataset): TurathDataset {
  return structuredClone(ds);
}

describe('Dataset Epistemic & Chronological Integrity', () => {
  const dataset = loadDataset();

  it('validates the live seed graph with zero errors and meets v0.2.0 coverage floors', () => {
    const res = validateDataset(dataset);
    expect(res.errors).toEqual([]);
    expect(res.valid).toBe(true);

    expect(dataset.books.length).toBeGreaterThanOrEqual(120);
    expect(dataset.authors.length).toBeGreaterThanOrEqual(95);
    expect(dataset.topics.length).toBeGreaterThanOrEqual(9);
    expect(dataset.masalah.length).toBeGreaterThanOrEqual(26);
    const nonMutamadCount = dataset.rulings.filter((r) => r.epistemic_rank !== 'mutamad').length;
    expect(nonMutamadCount).toBeGreaterThanOrEqual(8);
    expect(Object.keys(res.stats.booksByMadhhab).sort()).toEqual([
      'comparative',
      'hanafi',
      'hanbali',
      'maliki',
      'shafii'
    ]);
    expect(Object.keys(res.stats.booksByType)).toHaveLength(8);
    expect(Object.keys(res.stats.edgesByType)).toHaveLength(10);

    // Every book shamela URI must be either verified regex or explicitly null (zero hallucination)
    for (const book of dataset.books) {
      expect(ShamelaUriSchema.nullable().safeParse(book.external_uris.shamela).success).toBe(true);
    }
  });

  it('detects and rejects cycles in the lineage/tarjih DAG', () => {
    const mutated = cloneDataset(dataset);
    // Inject reverse edge al-umm -> minhaj-al-talibin creating a cycle through al-muharrar/al-wajiz/...
    mutated.edges.push({
      id: 'synthetic-cycle-edge',
      type: 'SHARH_OF',
      source: 'turath:al-umm',
      target: 'turath:minhaj-al-talibin',
      sources: [{ bib_id: 'qawasimi-madkhal-shafii' }]
    });

    const res = validateDataset(mutated);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.code === 'DAG_CYCLE_DETECTED')).toBe(true);
  });

  it('rejects chronological violations unless explicitly documented with a valid source', () => {
    const mutated = cloneDataset(dataset);
    // al-umm (al-Shafi'i d. 204 AH) cannot be a SHARH_OF safinat-al-naja (Salim ibn Sumayr d. 1271 AH)
    mutated.edges.push({
      id: 'synthetic-chrono-violation',
      type: 'SHARH_OF',
      source: 'turath:al-umm',
      target: 'turath:safinat-al-naja',
      sources: [{ bib_id: 'qawasimi-madkhal-shafii' }]
    });

    const failed = validateDataset(mutated);
    expect(failed.valid).toBe(false);
    expect(failed.errors.some((e) => e.code === 'CHRONOLOGICAL_VIOLATION')).toBe(true);

    // When documented with chronological_exception citing valid bib_id, emits warning instead of error
    const lastEdge = mutated.edges[mutated.edges.length - 1]!;
    lastEdge.chronological_exception = {
      reason: 'Synthetic test documented exception',
      source_bib_id: 'qawasimi-madkhal-shafii'
    };

    const allowed = validateDataset(mutated);
    expect(allowed.valid).toBe(true);
    expect(allowed.warnings.some((w) => w.code === 'DOCUMENTED_CHRONO_EXCEPTION')).toBe(true);
  });

  it('rejects dangling edges pointing to non-existent URIs', () => {
    const mutated = cloneDataset(dataset);
    mutated.edges.push({
      id: 'synthetic-dangling',
      type: 'SHARH_OF',
      source: 'turath:minhaj-al-talibin',
      target: 'turath:nonexistent-kitab',
      sources: [{ bib_id: 'qawasimi-madkhal-shafii' }]
    });

    const res = validateDataset(mutated);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.code === 'DANGLING_EDGE_TARGET')).toBe(true);
  });
});
