import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TURATH_GRAPH_VERSION } from '../version.js';
import {
  TurathDatasetSchema,
  type TurathDataset
} from '../schema/graph.js';

/**
 * Resolve the default `data/graph` directory relative to this module
 * (works equally from `src/` via tsx and `dist/` via compiled JS).
 */
export function resolveDefaultDataDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidate = path.resolve(here, '..', '..', 'data', 'graph');
  if (fs.existsSync(candidate)) {
    return candidate;
  }
  const cwdCandidate = path.resolve(process.cwd(), 'data', 'graph');
  if (fs.existsSync(cwdCandidate)) {
    return cwdCandidate;
  }
  throw new Error(`Could not locate data/graph directory (checked ${candidate} and ${cwdCandidate})`);
}

function readJsonFile(filePath: string): unknown {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing required dataset file: ${filePath}`);
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw) as unknown;
}

/**
 * Load all raw JSON files from `data/graph` without throwing on semantic errors,
 * returning an object ready for Zod and epistemic validation.
 */
export function loadRawDataset(dataDir: string = resolveDefaultDataDir()): unknown {
  return {
    metadata: {
      version: TURATH_GRAPH_VERSION,
      license_code: 'MIT',
      license_data: 'CC-BY-4.0',
      generated_note: `turath-graph v${TURATH_GRAPH_VERSION} verified open epistemic dataset`
    },
    bibliography: readJsonFile(path.join(dataDir, 'bibliography.json')),
    authors: readJsonFile(path.join(dataDir, 'authors.json')),
    books: readJsonFile(path.join(dataDir, 'books.json')),
    topics: readJsonFile(path.join(dataDir, 'topics.json')),
    masalah: readJsonFile(path.join(dataDir, 'masalah.json')),
    rulings: readJsonFile(path.join(dataDir, 'rulings.json')),
    tarjih_hierarchies: readJsonFile(path.join(dataDir, 'tarjih_hierarchies.json')),
    edges: readJsonFile(path.join(dataDir, 'edges.json'))
  };
}

/**
 * Load and Zod-parse the complete `TurathDataset` from disk.
 */
export function loadDataset(dataDir: string = resolveDefaultDataDir()): TurathDataset {
  const raw = loadRawDataset(dataDir);
  return TurathDatasetSchema.parse(raw);
}
