import fs from 'node:fs';
import path from 'node:path';
import type { TurathDataset } from '../schema/graph.js';
import { compileToSqlite } from './sqlite.js';
import { computeDatasetStats, type DatasetStats } from './validator.js';

export interface ExportArtifacts {
  sqlitePath: string;
  graphmlPath: string;
  jsonldPath: string;
  jsonPath: string;
  webJsonPath?: string;
  webExportsDir?: string;
  stats: DatasetStats;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Serialize the dataset to valid GraphML 1.0 XML with typed node and edge keys.
 */
export function buildGraphMl(dataset: TurathDataset): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<graphml xmlns="http://graphml.graphdrawing.org/xmlns"',
    '  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"',
    '  xsi:schemaLocation="http://graphml.graphdrawing.org/xmlns http://graphml.graphdrawing.org/xmlns/1.0/graphml.xsd">',
    '  <key id="d_type" for="node" attr.name="node_type" attr.type="string"/>',
    '  <key id="d_label" for="node" attr.name="label" attr.type="string"/>',
    '  <key id="d_label_ar" for="node" attr.name="label_ar" attr.type="string"/>',
    '  <key id="d_madhhab" for="node" attr.name="madhhab" attr.type="string"/>',
    '  <key id="d_book_type" for="node" attr.name="book_type" attr.type="string"/>',
    '  <key id="d_death_ah" for="node" attr.name="death_ah" attr.type="int"/>',
    '  <key id="d_century_ah" for="node" attr.name="century_ah" attr.type="int"/>',
    '  <key id="d_epistemic_rank" for="node" attr.name="epistemic_rank" attr.type="string"/>',
    '  <key id="e_type" for="edge" attr.name="edge_type" attr.type="string"/>',
    '  <key id="e_note" for="edge" attr.name="note" attr.type="string"/>',
    '  <graph id="turath-graph" edgedefault="directed">'
  ];

  const externalNodes = new Set<string>();

  for (const a of dataset.authors) {
    lines.push(`    <node id="${escapeXml(a.uri)}">`);
    lines.push(`      <data key="d_type">author</data>`);
    lines.push(`      <data key="d_label">${escapeXml(a.name)}</data>`);
    lines.push(`      <data key="d_label_ar">${escapeXml(a.name_ar)}</data>`);
    lines.push(`      <data key="d_madhhab">${escapeXml(a.madhhab)}</data>`);
    lines.push(`      <data key="d_death_ah">${a.death_ah}</data>`);
    lines.push(`      <data key="d_century_ah">${a.century_ah}</data>`);
    lines.push('    </node>');
  }

  for (const b of dataset.books) {
    lines.push(`    <node id="${escapeXml(b.uri)}">`);
    lines.push(`      <data key="d_type">book</data>`);
    lines.push(`      <data key="d_label">${escapeXml(b.title)}</data>`);
    lines.push(`      <data key="d_label_ar">${escapeXml(b.title_ar)}</data>`);
    lines.push(`      <data key="d_madhhab">${escapeXml(b.madhhab)}</data>`);
    lines.push(`      <data key="d_book_type">${escapeXml(b.book_type)}</data>`);
    lines.push(`      <data key="d_century_ah">${b.century_ah}</data>`);
    lines.push('    </node>');
  }

  for (const t of dataset.topics) {
    lines.push(`    <node id="${escapeXml(t.uri)}">`);
    lines.push(`      <data key="d_type">topic</data>`);
    lines.push(`      <data key="d_label">${escapeXml(t.name)}</data>`);
    lines.push(`      <data key="d_label_ar">${escapeXml(t.name_ar)}</data>`);
    lines.push('    </node>');
  }

  for (const m of dataset.masalah) {
    lines.push(`    <node id="${escapeXml(m.uri)}">`);
    lines.push(`      <data key="d_type">masalah</data>`);
    lines.push(`      <data key="d_label">${escapeXml(m.title)}</data>`);
    lines.push(`      <data key="d_label_ar">${escapeXml(m.title_ar)}</data>`);
    lines.push(`      <data key="d_madhhab">comparative</data>`);
    lines.push('    </node>');
  }

  for (const r of dataset.rulings) {
    lines.push(`    <node id="${escapeXml(r.uri)}">`);
    lines.push(`      <data key="d_type">ruling_position</data>`);
    lines.push(`      <data key="d_label">${escapeXml(r.slug)}</data>`);
    lines.push(`      <data key="d_madhhab">${escapeXml(r.madhhab)}</data>`);
    lines.push(`      <data key="d_epistemic_rank">${escapeXml(r.epistemic_rank)}</data>`);
    lines.push('    </node>');
  }

  for (const e of dataset.edges) {
    if (e.type === 'CITES_DALIL' && !externalNodes.has(e.target)) {
      externalNodes.add(e.target);
      lines.push(`    <node id="${escapeXml(e.target)}">`);
      lines.push(`      <data key="d_type">dalil_ref</data>`);
      lines.push(`      <data key="d_label">${escapeXml(e.target)}</data>`);
      lines.push('    </node>');
    }
    lines.push(
      `    <edge id="${escapeXml(e.id)}" source="${escapeXml(e.source)}" target="${escapeXml(e.target)}">`
    );
    lines.push(`      <data key="e_type">${escapeXml(e.type)}</data>`);
    if (e.note) {
      lines.push(`      <data key="e_note">${escapeXml(e.note)}</data>`);
    }
    lines.push('    </edge>');
  }

  lines.push('  </graph>');
  lines.push('</graphml>');
  return lines.join('\n') + '\n';
}

/**
 * Build a JSON-LD 1.1 document preserving canonical `turath:`, `shamela:`, `quran:`,
 * `hadith:`, and `fatwa:` prefixes alongside Schema.org and SKOS mappings.
 */
export function buildJsonLd(dataset: TurathDataset): Record<string, unknown> {
  const graph: Array<Record<string, unknown>> = [];

  for (const a of dataset.authors) {
    graph.push({
      '@id': a.uri,
      '@type': 'turath:Author',
      name: a.name,
      nameArabic: a.name_ar,
      fullName: a.full_name,
      deathAH: a.death_ah,
      centuryAH: a.century_ah,
      madhhab: a.madhhab,
      tabaqah: a.tabaqah,
      rankInMadhhab: a.rank_in_madhhab,
      region: a.region,
      description: a.verified_summary
    });
  }

  for (const b of dataset.books) {
    graph.push({
      '@id': b.uri,
      '@type': 'turath:Book',
      name: b.title,
      nameArabic: b.title_ar,
      alternateName: b.alternate_titles,
      bookType: b.book_type,
      madhhab: b.madhhab,
      isComparative: b.is_comparative,
      centuryAH: b.century_ah,
      tarjihTier: b.tarjih_tier ?? null,
      author: b.author_uris.map((u) => ({ '@id': u })),
      shamelaUri: b.external_uris.shamela,
      openitiUri: b.external_uris.openiti,
      description: b.verified_summary
    });
  }

  for (const t of dataset.topics) {
    graph.push({
      '@id': t.uri,
      '@type': 'turath:Topic',
      name: t.name,
      nameArabic: t.name_ar,
      nameIndonesian: t.name_id,
      order: t.order,
      description: t.description
    });
  }

  for (const m of dataset.masalah) {
    graph.push({
      '@id': m.uri,
      '@type': 'turath:Masalah',
      name: m.title,
      nameArabic: m.title_ar,
      nameIndonesian: m.title_id,
      topic: { '@id': m.topic_uri },
      question: m.question,
      dalilUris: m.dalil_uris.map((d) => ({ '@id': d })),
      consensusNote: m.consensus_note
    });
  }

  for (const r of dataset.rulings) {
    graph.push({
      '@id': r.uri,
      '@type': 'turath:RulingPosition',
      masalah: { '@id': r.masalah_uri },
      madhhab: r.madhhab,
      epistemicRank: r.epistemic_rank,
      madhhabTerm: r.madhhab_term,
      summary: r.summary,
      summaryIndonesian: r.summary_id,
      primaryBooks: r.primary_book_uris.map((u) => ({ '@id': u })),
      dalilUris: r.dalil_uris.map((d) => ({ '@id': d }))
    });
  }

  for (const e of dataset.edges) {
    graph.push({
      '@id': `turath:edge:${e.id}`,
      '@type': `turath:${e.type}`,
      source: { '@id': e.source },
      target: { '@id': e.target },
      ...(e.note ? { note: e.note } : {})
    });
  }

  return {
    '@context': {
      schema: 'https://schema.org/',
      turath: 'https://github.com/ridloabelian/turath-graph/ns/',
      shamela: 'https://shamela.ws/book/',
      quran: 'https://quran.uno/',
      hadith: 'urn:hadith:',
      fatwa: 'urn:fatwa:',
      name: 'schema:name',
      alternateName: 'schema:alternateName',
      description: 'schema:description',
      author: 'schema:author'
    },
    '@id': `turath:dataset:v${dataset.metadata.version}`,
    licenseCode: dataset.metadata.license_code,
    licenseData: dataset.metadata.license_data,
    '@graph': graph
  };
}

/**
 * Compile and write all open graph exports (SQLite, GraphML, JSON-LD, JSON bundle)
 * plus optional `web/public/turath-graph.json` and `web/public/exports/`.
 */
export function exportAll(
  dataset: TurathDataset,
  outDir: string,
  webPublicPath?: string,
  webExportsDir?: string
): ExportArtifacts {
  fs.mkdirSync(outDir, { recursive: true });

  const sqlitePath = path.join(outDir, 'turath-graph.sqlite');
  if (fs.existsSync(sqlitePath)) {
    fs.unlinkSync(sqlitePath);
  }
  const db = compileToSqlite(dataset, sqlitePath);
  db.close();

  const graphmlPath = path.join(outDir, 'turath-graph.graphml');
  fs.writeFileSync(graphmlPath, buildGraphMl(dataset), 'utf8');

  const jsonldPath = path.join(outDir, 'turath-graph.jsonld');
  fs.writeFileSync(jsonldPath, JSON.stringify(buildJsonLd(dataset), null, 2) + '\n', 'utf8');

  const stats = computeDatasetStats(dataset);
  const webBundle = JSON.stringify({ ...dataset, stats }, null, 2) + '\n';

  const jsonPath = path.join(outDir, 'turath-graph.json');
  fs.writeFileSync(jsonPath, webBundle, 'utf8');

  if (webPublicPath) {
    fs.mkdirSync(path.dirname(webPublicPath), { recursive: true });
    fs.writeFileSync(webPublicPath, webBundle, 'utf8');
  }

  if (webExportsDir) {
    fs.mkdirSync(webExportsDir, { recursive: true });
    for (const fileName of [
      'turath-graph.sqlite',
      'turath-graph.graphml',
      'turath-graph.jsonld',
      'turath-graph.json'
    ]) {
      fs.copyFileSync(path.join(outDir, fileName), path.join(webExportsDir, fileName));
    }
  }

  return {
    sqlitePath,
    graphmlPath,
    jsonldPath,
    jsonPath,
    ...(webPublicPath ? { webJsonPath: webPublicPath } : {}),
    ...(webExportsDir ? { webExportsDir } : {}),
    stats
  };
}
