import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDataset } from '../src/data/loader.js';
import { exportAll } from '../src/engine/exporter.js';
import { validateDataset } from '../src/engine/validator.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(here, '..');
const outDir = path.join(rootDir, 'dist', 'exports');
const webPublicPath = path.join(rootDir, 'web', 'public', 'turath-graph.json');
const webExportsDir = path.join(rootDir, 'web', 'public', 'exports');

const dataset = loadDataset(path.join(rootDir, 'data', 'graph'));
const validation = validateDataset(dataset);

if (!validation.valid) {
  console.error('Validation failed before export:');
  for (const err of validation.errors) {
    console.error(`  [${err.code}] ${err.message}`);
  }
  process.exit(1);
}

const artifacts = exportAll(dataset, outDir, webPublicPath, webExportsDir);
console.log(
  `Built exports (${artifacts.stats.books} books, ${artifacts.stats.authors} authors, ${artifacts.stats.masalah} masalah, ${artifacts.stats.edges} edges):`
);
console.log(`  SQLite : ${artifacts.sqlitePath}`);
console.log(`  GraphML: ${artifacts.graphmlPath}`);
console.log(`  JSON-LD: ${artifacts.jsonldPath}`);
console.log(`  JSON   : ${artifacts.jsonPath}`);
if (artifacts.webJsonPath) {
  console.log(`  Web    : ${artifacts.webJsonPath}`);
}
if (artifacts.webExportsDir) {
  console.log(`  WebExp : ${artifacts.webExportsDir}`);
}
