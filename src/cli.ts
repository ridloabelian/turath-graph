#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRawDataset, resolveDefaultDataDir } from './data/loader.js';
import { exportAll } from './engine/exporter.js';
import { TurathGraphEngine, type LineageTreeNode } from './engine/query.js';
import { validateDataset } from './engine/validator.js';
import { FourMadhhabSchema, type FourMadhhab } from './schema/graph.js';
import { TURATH_GRAPH_VERSION } from './version.js';

interface ParsedArgs {
  positional: string[];
  flags: Record<string, string | boolean>;
}

function parseCliArgs(argv: string[]): ParsedArgs {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg) continue;
    if (arg.startsWith('--')) {
      const eqIdx = arg.indexOf('=');
      if (eqIdx !== -1) {
        const key = arg.slice(2, eqIdx);
        const val = arg.slice(eqIdx + 1);
        flags[key] = val;
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith('-')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (arg === '-h') {
      flags['help'] = true;
    } else if (arg === '-v') {
      flags['version'] = true;
    } else {
      positional.push(arg);
    }
  }

  return { positional, flags };
}

function printUsage(): void {
  console.log(`turath-graph v${TURATH_GRAPH_VERSION} — Open Epistemic Knowledge Graph for Sunni Fiqh

Usage:
  turath-graph validate [--json]
  turath-graph lineage <book_slug_or_uri> [--depth <n>] [--json]
  turath-graph path <book_a> <book_b> [--json]
  turath-graph authority <book_slug_or_uri> [--region <name>] [--json]
  turath-graph tarjih <hanafi|maliki|shafii|hanbali> [--region <name>] [--json]
  turath-graph compare <masalah_slug_or_uri> [--mutamad-only] [--json]
  turath-graph compare --list [--json]
  turath-graph search <query> [--type <node_type>] [--madhhab <madhhab>] [--limit <n>] [--json]
  turath-graph author <author_slug_or_uri> [--json]
  turath-graph stats [--json]
  turath-graph build-exports
`);
}

function renderTree(nodes: LineageTreeNode[], prefix = ''): void {
  nodes.forEach((node, idx) => {
    const isLast = idx === nodes.length - 1;
    const branch = isLast ? '└── ' : '├── ';
    const nextPrefix = prefix + (isLast ? '    ' : '│   ');
    const authors = node.book.authors
      .map((a) => `${a.name} (d. ${a.death_ah} AH)`)
      .join(', ');
    const edgeLabel = node.via_edge ? `[${node.via_edge.type}] ` : '';
    console.log(
      `${prefix}${branch}${edgeLabel}${node.book.title} [${node.book.book_type}] — ${authors} (${node.book.uri})`
    );
    if (node.children.length > 0) {
      renderTree(node.children, nextPrefix);
    }
  });
}

function resolvePackageRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidate = path.resolve(here, '..');
  if (fs.existsSync(path.join(candidate, 'package.json'))) {
    return candidate;
  }
  return process.cwd();
}

function main(): void {
  const { positional, flags } = parseCliArgs(process.argv.slice(2));
  const asJson = flags['json'] === true;

  if (flags['version'] === true) {
    console.log(TURATH_GRAPH_VERSION);
    return;
  }

  if (flags['help'] === true || positional.length === 0) {
    printUsage();
    return;
  }

  const command = positional[0];
  const dataDir = typeof flags['data-dir'] === 'string' ? flags['data-dir'] : resolveDefaultDataDir();

  if (command === 'validate') {
    const raw = loadRawDataset(dataDir);
    const res = validateDataset(raw);
    if (asJson) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.log(`Validation: ${res.valid ? 'VALID' : 'INVALID'}`);
      console.log(
        `Counts: ${res.stats.books} books, ${res.stats.authors} authors, ${res.stats.topics} topics, ${res.stats.masalah} masalah, ${res.stats.rulings} rulings, ${res.stats.edges} edges, ${res.stats.bibliography} sources`
      );
      console.log(`Shamela verified IDs: ${res.stats.shamelaVerifiedBooks}/${res.stats.books}`);
      if (res.warnings.length > 0) {
        console.log(`\nWarnings (${res.warnings.length}):`);
        for (const w of res.warnings) {
          console.log(`  [${w.code}] ${w.message}`);
        }
      }
      if (res.errors.length > 0) {
        console.error(`\nErrors (${res.errors.length}):`);
        for (const e of res.errors) {
          console.error(`  [${e.code}] ${e.message}`);
        }
      }
    }
    if (!res.valid) {
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'build-exports') {
    const rootDir = resolvePackageRoot();
    const raw = loadRawDataset(dataDir);
    const res = validateDataset(raw);
    if (!res.valid) {
      console.error('Validation failed before export.');
      for (const e of res.errors) {
        console.error(`  [${e.code}] ${e.message}`);
      }
      process.exitCode = 1;
      return;
    }
    const engine = TurathGraphEngine.fromDataDir(dataDir);
    try {
      const outDir = path.join(rootDir, 'dist', 'exports');
      const webJson = path.join(rootDir, 'web', 'public', 'turath-graph.json');
      const webExportsDir = path.join(rootDir, 'web', 'public', 'exports');
      const artifacts = exportAll(engine.dataset, outDir, webJson, webExportsDir);
      console.log(JSON.stringify(artifacts, null, 2));
    } finally {
      engine.close();
    }
    return;
  }

  const engine = TurathGraphEngine.fromDataDir(dataDir);
  try {
    if (command === 'stats') {
      const stats = engine.getStats();
      if (asJson) {
        console.log(JSON.stringify(stats, null, 2));
      } else {
        console.log('turath-graph Dataset Statistics');
        console.log(`  Books        : ${stats.books}`);
        console.log(`  Authors      : ${stats.authors}`);
        console.log(`  Topics       : ${stats.topics}`);
        console.log(`  Masalah      : ${stats.masalah}`);
        console.log(`  Rulings      : ${stats.rulings}`);
        console.log(`  Edges        : ${stats.edges}`);
        console.log(`  Bibliography : ${stats.bibliography}`);
        console.log(`  Shamela IDs  : ${stats.shamelaVerifiedBooks} verified (null = unverified)`);
        console.log('  Books by Madhhab:', stats.booksByMadhhab);
        console.log('  Books by Type   :', stats.booksByType);
        console.log('  Edges by Type   :', stats.edgesByType);
      }
      return;
    }

    if (command === 'lineage') {
      const target = positional[1];
      if (!target) {
        throw new Error('Missing <book_slug_or_uri>. Example: turath-graph lineage minhaj-al-talibin');
      }
      const depth = typeof flags['depth'] === 'string' ? Number(flags['depth']) : 10;
      const result = engine.getBookLineage(target, Number.isFinite(depth) ? depth : 10);
      if (asJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        const authors = result.authors.map((a) => `${a.name} (d. ${a.death_ah} AH)`).join(', ');
        console.log(`${result.book.title} (${result.book.title_ar})`);
        console.log(
          `  URI: ${result.book.uri} | Madhhab: ${result.book.madhhab} | Type: ${result.book.book_type} | Century: ${result.book.century_ah} AH`
        );
        console.log(`  Author(s): ${authors}`);
        console.log(`  Shamela: ${result.book.external_uris.shamela ?? 'null (unverified)'}`);
        console.log(`  Fact: ${result.book.verified_summary}`);
        console.log(`  Sources: ${result.sources.map((s) => s.title).join('; ')}`);

        console.log('\nAncestors (Matan / Base Texts):');
        if (result.ancestors.length === 0) {
          console.log('  (root matan / no upstream lineage edges)');
        } else {
          renderTree(result.ancestors);
        }

        console.log('\nDescendants (Sharh / Hashiyah / Mukhtashar / Nazm / Taqrirat):');
        if (result.descendants.length === 0) {
          console.log('  (leaf node / no downstream derivatives)');
        } else {
          renderTree(result.descendants);
        }

        if (result.tarjih_relations.supersedes.length > 0 || result.tarjih_relations.superseded_by.length > 0) {
          console.log('\nTarjih Supersession Links:');
          for (const s of result.tarjih_relations.supersedes) {
            console.log(`  SUPERSEDES -> ${s.target_book.title} (${s.edge.note ?? ''})`);
          }
          for (const s of result.tarjih_relations.superseded_by) {
            console.log(`  SUPERSEDED BY <- ${s.source_book.title} (${s.edge.note ?? ''})`);
          }
        }
      }
      return;
    }

    if (command === 'path') {
      const fromArg = positional[1];
      const toArg = positional[2];
      if (!fromArg || !toArg) {
        throw new Error('Missing <book_a> <book_b>. Example: turath-graph path tuhfat-al-muhtaj al-umm');
      }
      const res = engine.findLineagePath(fromArg, toArg);
      if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`Path: ${res.from_book.title} <-> ${res.to_book.title}`);
        console.log(`  Connected: ${res.connected ? `yes (distance ${res.distance})` : 'no'}`);
        if (res.steps.length > 0) {
          console.log('\nSteps:');
          res.steps.forEach((s, idx) => {
            const arrow = s.direction === 'upstream' ? '-> (base)' : '<- (derivative)';
            console.log(
              `  ${idx + 1}. ${s.from_book.title} ${arrow} [${s.edge.type}] ${s.to_book.title}`
            );
          });
        }
        if (res.common_ancestors.length > 0) {
          console.log('\nShared Ancestors:');
          for (const anc of res.common_ancestors.slice(0, 8)) {
            console.log(
              `  - ${anc.book.title} (distances: ${anc.from_distance} + ${anc.to_distance})`
            );
          }
        }
      }
      return;
    }

    if (command === 'authority') {
      const target = positional[1];
      if (!target) {
        throw new Error('Missing <book_slug_or_uri>. Example: turath-graph authority tuhfat-al-muhtaj --region Nusantara');
      }
      const region = typeof flags['region'] === 'string' ? flags['region'] : undefined;
      const res = engine.checkBookAuthority(target, region);
      if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`${res.book.title} (${res.book.title_ar}) — ${res.book.madhhab.toUpperCase()} [${res.book.book_type}]`);
        console.log(`  Summary: ${res.authority_summary}`);
        if (res.matching_tiers.length > 0) {
          console.log('  Tarjih Tiers:');
          for (const t of res.matching_tiers) {
            console.log(`    - Rank ${t.rank}: ${t.label} (${t.matched_via})`);
          }
        }
        if (res.matched_regional_convention) {
          console.log(
            `  Region Check (${res.matched_regional_convention.region}): ${res.is_preferred_in_matched_region ? 'PREFERRED' : 'NOT PRIMARY'} — ${res.matched_regional_convention.preferred_authority}`
          );
        }
        if (res.lineage_root_matans.length > 0) {
          console.log(
            `  Root Matans: ${res.lineage_root_matans.map((m) => `${m.title} (${m.uri})`).join(', ')}`
          );
        }
      }
      return;
    }

    if (command === 'tarjih') {
      const rawMadhhab = positional[1]?.toLowerCase();
      const parsedMadhhab = FourMadhhabSchema.safeParse(rawMadhhab);
      if (!parsedMadhhab.success) {
        throw new Error('Specify a valid madhhab: hanafi | maliki | shafii | hanbali');
      }
      const region = typeof flags['region'] === 'string' ? flags['region'] : undefined;
      const res = engine.resolveMutamadHierarchy(parsedMadhhab.data as FourMadhhab, region);
      if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(res.hierarchy.title);
        console.log(`  ${res.hierarchy.summary}\n`);
        for (const tier of res.tiers) {
          console.log(`[Rank ${tier.rank}] ${tier.label} (${tier.label_ar})`);
          console.log(`  ${tier.description}`);
          for (const b of tier.books) {
            const authors = b.authors.map((a) => `${a.name} d.${a.death_ah}`).join(', ');
            console.log(`    - ${b.title} [${b.book_type}] — ${authors} (${b.uri})`);
          }
        }
        if (res.matched_regional_convention) {
          const rc = res.matched_regional_convention;
          console.log(`\nMatched Regional Convention (${rc.region}): ${rc.preferred_authority}`);
          console.log(`  ${rc.note}`);
        } else if (res.hierarchy.regional_conventions.length > 0) {
          console.log('\nRegional Conventions:');
          for (const rc of res.hierarchy.regional_conventions) {
            console.log(`  - ${rc.region}: ${rc.preferred_authority}`);
          }
        }
        console.log('\nTie-Breaking Rules:');
        for (const rule of res.hierarchy.tie_breaking_rules) {
          console.log(`  * ${rule}`);
        }
      }
      return;
    }

    if (command === 'compare') {
      if (flags['list'] === true) {
        const list = engine.listMasalah();
        if (asJson) {
          console.log(JSON.stringify(list, null, 2));
        } else {
          console.log(`Comparative Mas'alah (${list.length}):`);
          for (const m of list) {
            console.log(`  - ${m.slug}: ${m.title} (${m.title_ar})`);
          }
        }
        return;
      }
      const target = positional[1];
      if (!target) {
        throw new Error('Missing <masalah_slug_or_uri>. Try `turath-graph compare --list`');
      }
      const mutamadOnly = flags['mutamad-only'] === true;
      const res = engine.compareMadhahib(target, !mutamadOnly);
      if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`${res.masalah.title} (${res.masalah.title_ar})`);
        console.log(`  ID: ${res.masalah.title_id}`);
        console.log(`  Topic: ${res.topic?.name ?? res.masalah.topic_uri}`);
        console.log(`  Question: ${res.masalah.question}`);
        if (res.masalah.dalil_uris.length > 0) {
          console.log(`  Dalil URIs: ${res.masalah.dalil_uris.join(', ')}`);
        }
        console.log(`  Consensus Note: ${res.masalah.consensus_note}\n`);
        for (const m of ['hanafi', 'maliki', 'shafii', 'hanbali'] as const) {
          const group = res.madhahib[m];
          console.log(`=== ${m.toUpperCase()} ===`);
          for (const item of group.mutamad) {
            console.log(`  [MUTAMAD — ${item.ruling.madhhab_term}] ${item.ruling.summary}`);
            console.log(`    ID: ${item.ruling.summary_id}`);
            console.log(`    Books: ${item.primary_books.map((b) => b.title).join(', ')}`);
          }
          for (const item of group.secondary) {
            console.log(
              `  [${item.ruling.epistemic_rank.toUpperCase()} — ${item.ruling.madhhab_term}] ${item.ruling.summary}`
            );
            console.log(`    Books: ${item.primary_books.map((b) => b.title).join(', ')}`);
          }
          console.log('');
        }
      }
      return;
    }

    if (command === 'search') {
      const q = positional.slice(1).join(' ');
      const typeFlag = typeof flags['type'] === 'string' ? flags['type'] : undefined;
      const madhhabFlag = typeof flags['madhhab'] === 'string' ? flags['madhhab'] : undefined;
      const limitFlag = typeof flags['limit'] === 'string' ? Number(flags['limit']) : 15;
      const hits = engine.search(q, {
        ...(typeFlag ? { type: typeFlag as 'author' | 'book' | 'topic' | 'masalah' | 'ruling_position' } : {}),
        ...(madhhabFlag ? { madhhab: madhhabFlag as 'hanafi' | 'maliki' | 'shafii' | 'hanbali' | 'comparative' } : {}),
        limit: Number.isFinite(limitFlag) ? limitFlag : 15
      });
      if (asJson) {
        console.log(JSON.stringify(hits, null, 2));
      } else {
        console.log(`Search results (${hits.length}) for "${q}":`);
        for (const h of hits) {
          console.log(`  [${h.type}${h.madhhab ? `/${h.madhhab}` : ''}] ${h.title} (${h.uri})`);
        }
      }
      return;
    }

    if (command === 'author') {
      const target = positional[1];
      if (!target) {
        throw new Error('Missing <author_slug_or_uri>. Example: turath-graph author al-nawawi');
      }
      const res = engine.getAuthorNetwork(target);
      if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`${res.author.name} (${res.author.name_ar}) — d. ${res.author.death_ah} AH`);
        console.log(`  Full Name: ${res.author.full_name}`);
        console.log(`  Madhhab: ${res.author.madhhab} | Tabaqah: ${res.author.tabaqah} | Region: ${res.author.region}`);
        console.log(`  Summary: ${res.author.verified_summary}`);
        console.log(`\nAuthored Books (${res.authored_books.length}):`);
        for (const b of res.authored_books) {
          console.log(`  - ${b.title} [${b.book_type}] (${b.uri})`);
          for (const parent of b.based_on) {
            console.log(`      <- ${parent.edge_type}: ${parent.book.title}`);
          }
          for (const child of b.commented_by) {
            const auths = child.authors.map((a) => a.name).join(', ');
            console.log(`      -> ${child.edge_type} by ${auths}: ${child.book.title}`);
          }
        }
      }
      return;
    }

    throw new Error(`Unknown command '${command}'. Run with --help for usage.`);
  } finally {
    engine.close();
  }
}

try {
  main();
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
}
