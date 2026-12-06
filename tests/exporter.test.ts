import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { loadDataset } from '../src/data/loader.js';
import { exportAll } from '../src/engine/exporter.js';
import { searchSqliteFts } from '../src/engine/sqlite.js';

describe('Open Graph Exporters (SQLite, GraphML, JSON-LD, JSON)', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const d of tempDirs) {
      fs.rmSync(d, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it('exports queryable SQLite, well-formed GraphML, valid JSON-LD, and webExportsDir copies', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'turath-export-'));
    tempDirs.push(tmp);
    const outDir = path.join(tmp, 'exports');
    const webPublic = path.join(tmp, 'web', 'turath-graph.json');
    const webExports = path.join(tmp, 'web', 'exports');

    const dataset = loadDataset();
    const artifacts = exportAll(dataset, outDir, webPublic, webExports);

    // 1. SQLite verification
    expect(fs.existsSync(artifacts.sqlitePath)).toBe(true);
    const db = new DatabaseSync(artifacts.sqlitePath);
    try {
      const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM nodes').get() as { cnt: number };
      expect(countRow.cnt).toBe(
        dataset.authors.length +
          dataset.books.length +
          dataset.topics.length +
          dataset.masalah.length +
          dataset.rulings.length
      );
      const hits = searchSqliteFts(db, 'Muntaha al-Iradat');
      expect(hits.some((h) => h.slug === 'muntaha-al-iradat')).toBe(true);
      const arabicNormHits = searchSqliteFts(db, 'الام');
      expect(arabicNormHits.some((h) => h.slug === 'al-umm')).toBe(true);
    } finally {
      db.close();
    }

    // 2. GraphML verification
    const graphml = fs.readFileSync(artifacts.graphmlPath, 'utf8');
    expect(graphml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(graphml).toContain('<graphml ');
    expect(graphml).toContain('id="turath:minhaj-al-talibin"');
    expect(graphml).toContain('</graphml>');

    // 3. JSON-LD verification
    const jsonld = JSON.parse(fs.readFileSync(artifacts.jsonldPath, 'utf8')) as {
      '@id': string;
      '@context': Record<string, string>;
      '@graph': Array<Record<string, unknown>>;
    };
    expect(jsonld['@id']).toBe('turath:dataset:v0.2.0');
    expect(jsonld['@context']?.turath).toBeDefined();
    expect(jsonld['@context']?.shamela).toBeDefined();
    expect(jsonld['@graph'].length).toBeGreaterThan(dataset.books.length + dataset.edges.length);

    // 4. JSON bundle & webExportsDir verification
    const jsonBundle = JSON.parse(fs.readFileSync(artifacts.jsonPath, 'utf8')) as {
      books: unknown[];
      stats: { books: number };
    };
    expect(jsonBundle.books.length).toBe(jsonBundle.stats.books);
    expect(fs.existsSync(webPublic)).toBe(true);
    for (const fileName of [
      'turath-graph.sqlite',
      'turath-graph.graphml',
      'turath-graph.jsonld',
      'turath-graph.json'
    ]) {
      expect(fs.existsSync(path.join(webExports, fileName))).toBe(true);
    }
  });
});
