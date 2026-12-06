import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRawDataset } from '../src/data/loader.js';
import { validateDataset } from '../src/engine/validator.js';
import {
  DagEdgeTypes,
  type BookNode,
  type GraphEdge,
  type MasalahNode,
  type RulingPositionNode,
  type SourceCitation
} from '../src/schema/graph.js';

const CURATED_EDGE_TYPES = new Set<string>(DagEdgeTypes);

function pad3(n: number): string {
  return String(n).padStart(3, '0');
}

function readJsonArray<T>(filePath: string): T[] {
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T[];
}

function mergeSources(existing: SourceCitation[], incoming: SourceCitation[]): SourceCitation[] {
  const seen = new Set(existing.map((s) => `${s.bib_id}:${s.locator ?? ''}:${s.note ?? ''}`));
  const merged = [...existing];
  for (const s of incoming) {
    const key = `${s.bib_id}:${s.locator ?? ''}:${s.note ?? ''}`;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(s);
    }
  }
  return merged;
}

const here = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(here, '..');
const dataDir = path.join(rootDir, 'data', 'graph');

const books = readJsonArray<BookNode>(path.join(dataDir, 'books.json'));
const masalah = readJsonArray<MasalahNode>(path.join(dataDir, 'masalah.json'));
const rulings = readJsonArray<RulingPositionNode>(path.join(dataDir, 'rulings.json'));
const existingEdges = readJsonArray<GraphEdge>(path.join(dataDir, 'edges.json'));

// 1. Preserve all manually curated book-to-book lineage and tarjih edges in order
const curatedEdges = existingEdges.filter((e) => CURATED_EDGE_TYPES.has(e.type));

// 2. Deterministically regenerate AUTHORED_BY edges from books.json
const authoredEdges: GraphEdge[] = [];
let authIdx = 1;
for (const book of books) {
  for (const authorUri of book.author_uris) {
    authoredEdges.push({
      id: `e-auth-${pad3(authIdx++)}`,
      type: 'AUTHORED_BY',
      source: book.uri,
      target: authorUri,
      sources: book.sources
    });
  }
}

// 3. Deterministically regenerate ADDRESSES_MASALAH edges from rulings.json
const addressesEdges: GraphEdge[] = [];
const bookMasalahMap = new Map<string, GraphEdge>();
let addrIdx = 1;

for (const r of rulings) {
  addressesEdges.push({
    id: `e-ruling-masalah-${pad3(addrIdx++)}`,
    type: 'ADDRESSES_MASALAH',
    source: r.uri,
    target: r.masalah_uri,
    sources: r.sources
  });

  for (const bookUri of r.primary_book_uris) {
    const pairKey = `${bookUri}=>${r.masalah_uri}`;
    const existing = bookMasalahMap.get(pairKey);
    if (existing) {
      existing.sources = mergeSources(existing.sources, r.sources);
    } else {
      const edge: GraphEdge = {
        id: `e-book-masalah-${pad3(addrIdx++)}`,
        type: 'ADDRESSES_MASALAH',
        source: bookUri,
        target: r.masalah_uri,
        sources: [...r.sources]
      };
      bookMasalahMap.set(pairKey, edge);
      addressesEdges.push(edge);
    }
  }
}

// 4. Deterministically regenerate CITES_DALIL edges from masalah.json and rulings.json
const dalilEdges: GraphEdge[] = [];
const dalilSeen = new Set<string>();
let dalilIdx = 1;

for (const m of masalah) {
  for (const dalil of m.dalil_uris) {
    const pairKey = `${m.uri}=>${dalil}`;
    if (dalilSeen.has(pairKey)) continue;
    dalilSeen.add(pairKey);
    dalilEdges.push({
      id: `e-dalil-${pad3(dalilIdx++)}`,
      type: 'CITES_DALIL',
      source: m.uri,
      target: dalil,
      sources: m.sources
    });
  }
}

for (const r of rulings) {
  for (const dalil of r.dalil_uris) {
    const pairKey = `${r.uri}=>${dalil}`;
    if (dalilSeen.has(pairKey)) continue;
    dalilSeen.add(pairKey);
    dalilEdges.push({
      id: `e-dalil-${pad3(dalilIdx++)}`,
      type: 'CITES_DALIL',
      source: r.uri,
      target: dalil,
      sources: r.sources
    });
  }
}

const nextEdges: GraphEdge[] = [
  ...curatedEdges,
  ...authoredEdges,
  ...addressesEdges,
  ...dalilEdges
];

const edgesPath = path.join(dataDir, 'edges.json');
fs.writeFileSync(edgesPath, JSON.stringify(nextEdges, null, 2) + '\n', 'utf8');

const raw = loadRawDataset(dataDir);
const validation = validateDataset(raw);

if (!validation.valid) {
  console.error('Derived edge sync failed dataset validation:');
  for (const err of validation.errors) {
    console.error(`  [${err.code}] ${err.message}`);
  }
  process.exit(1);
}

console.log(
  `Synced ${nextEdges.length} edges (curated=${curatedEdges.length}, authored=${authoredEdges.length}, addresses=${addressesEdges.length}, dalil=${dalilEdges.length}) with 0 validation errors.`
);
