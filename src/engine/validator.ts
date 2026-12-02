import {
  DagEdgeTypes,
  DalilUriSchema,
  LineageEdgeTypes,
  TurathDatasetSchema,
  type AuthorNode,
  type BookNode,
  type EdgeType,
  type FourMadhhab,
  type GraphEdge,
  type MasalahNode,
  type RulingPositionNode,
  type SourceCitation,
  type TopicNode,
  type TurathDataset
} from '../schema/graph.js';

export interface ValidationIssue {
  code: string;
  severity: 'error' | 'warning';
  message: string;
  context?: Record<string, unknown>;
}

export interface DatasetStats {
  bibliography: number;
  authors: number;
  books: number;
  topics: number;
  masalah: number;
  rulings: number;
  edges: number;
  shamelaVerifiedBooks: number;
  booksByMadhhab: Record<string, number>;
  authorsByMadhhab: Record<string, number>;
  booksByType: Record<string, number>;
  edgesByType: Record<string, number>;
  rulingsByRank: Record<string, number>;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  stats: DatasetStats;
}

const LINEAGE_SET = new Set<string>(LineageEdgeTypes);
const DAG_SET = new Set<string>(DagEdgeTypes);
const FOUR_MADHAHIB: readonly FourMadhhab[] = ['hanafi', 'maliki', 'shafii', 'hanbali'];

function increment(map: Record<string, number>, key: string): void {
  map[key] = (map[key] ?? 0) + 1;
}

export function computeDatasetStats(dataset: TurathDataset): DatasetStats {
  const booksByMadhhab: Record<string, number> = {};
  const authorsByMadhhab: Record<string, number> = {};
  const booksByType: Record<string, number> = {};
  const edgesByType: Record<string, number> = {};
  const rulingsByRank: Record<string, number> = {};

  let shamelaVerifiedBooks = 0;
  for (const b of dataset.books) {
    increment(booksByMadhhab, b.madhhab);
    increment(booksByType, b.book_type);
    if (b.external_uris.shamela !== null) {
      shamelaVerifiedBooks += 1;
    }
  }
  for (const a of dataset.authors) {
    increment(authorsByMadhhab, a.madhhab);
  }
  for (const e of dataset.edges) {
    increment(edgesByType, e.type);
  }
  for (const r of dataset.rulings) {
    increment(rulingsByRank, r.epistemic_rank);
  }

  return {
    bibliography: dataset.bibliography.length,
    authors: dataset.authors.length,
    books: dataset.books.length,
    topics: dataset.topics.length,
    masalah: dataset.masalah.length,
    rulings: dataset.rulings.length,
    edges: dataset.edges.length,
    shamelaVerifiedBooks,
    booksByMadhhab,
    authorsByMadhhab,
    booksByType,
    edgesByType,
    rulingsByRank
  };
}

function emptyStats(): DatasetStats {
  return {
    bibliography: 0,
    authors: 0,
    books: 0,
    topics: 0,
    masalah: 0,
    rulings: 0,
    edges: 0,
    shamelaVerifiedBooks: 0,
    booksByMadhhab: {},
    authorsByMadhhab: {},
    booksByType: {},
    edgesByType: {},
    rulingsByRank: {}
  };
}

/**
 * Perform full structural, referential, DAG-acyclicity, chronological,
 * and epistemic completeness validation on a `TurathDataset`.
 */
export function validateDataset(rawDataset: unknown): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  const parsed = TurathDatasetSchema.safeParse(rawDataset);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors.push({
        code: 'SCHEMA_INVALID',
        severity: 'error',
        message: `${issue.path.join('.') || '<root>'}: ${issue.message}`
      });
    }
    return { valid: false, errors, warnings, stats: emptyStats() };
  }

  const dataset = parsed.data;
  const stats = computeDatasetStats(dataset);

  // 1. Unique bibliography IDs
  const bibIds = new Set<string>();
  for (const entry of dataset.bibliography) {
    if (bibIds.has(entry.id)) {
      errors.push({
        code: 'DUPLICATE_BIB_ID',
        severity: 'error',
        message: `Duplicate bibliography id: ${entry.id}`
      });
    }
    bibIds.add(entry.id);
  }

  const checkSources = (ownerUri: string, sources: SourceCitation[]) => {
    for (const src of sources) {
      if (!bibIds.has(src.bib_id)) {
        errors.push({
          code: 'DANGLING_BIB_REF',
          severity: 'error',
          message: `Node/edge ${ownerUri} references unknown bib_id '${src.bib_id}'`
        });
      }
    }
  };

  // 2. Index all nodes & enforce global URI uniqueness + per-type slug uniqueness
  const nodeTypeByUri = new Map<string, string>();
  const authorByUri = new Map<string, AuthorNode>();
  const bookByUri = new Map<string, BookNode>();
  const topicByUri = new Map<string, TopicNode>();
  const masalahByUri = new Map<string, MasalahNode>();
  const rulingByUri = new Map<string, RulingPositionNode>();

  const registerNode = (uri: string, slug: string, kind: string, slugSet: Set<string>) => {
    if (nodeTypeByUri.has(uri)) {
      errors.push({
        code: 'DUPLICATE_URI',
        severity: 'error',
        message: `Duplicate URI '${uri}' (second occurrence as ${kind})`
      });
    }
    nodeTypeByUri.set(uri, kind);
    if (slugSet.has(slug)) {
      errors.push({
        code: 'DUPLICATE_SLUG',
        severity: 'error',
        message: `Duplicate ${kind} slug '${slug}'`
      });
    }
    slugSet.add(slug);
  };

  const authorSlugs = new Set<string>();
  for (const a of dataset.authors) {
    registerNode(a.uri, a.slug, 'author', authorSlugs);
    authorByUri.set(a.uri, a);
    checkSources(a.uri, a.sources);
  }

  const bookSlugs = new Set<string>();
  for (const b of dataset.books) {
    registerNode(b.uri, b.slug, 'book', bookSlugs);
    bookByUri.set(b.uri, b);
    checkSources(b.uri, b.sources);
    for (const aUri of b.author_uris) {
      if (!authorByUri.has(aUri)) {
        errors.push({
          code: 'DANGLING_AUTHOR_REF',
          severity: 'error',
          message: `Book ${b.uri} references unknown author '${aUri}'`
        });
      }
    }
  }

  const topicSlugs = new Set<string>();
  for (const t of dataset.topics) {
    registerNode(t.uri, t.slug, 'topic', topicSlugs);
    topicByUri.set(t.uri, t);
  }

  const masalahSlugs = new Set<string>();
  for (const m of dataset.masalah) {
    registerNode(m.uri, m.slug, 'masalah', masalahSlugs);
    masalahByUri.set(m.uri, m);
    checkSources(m.uri, m.sources);
    if (!topicByUri.has(m.topic_uri)) {
      errors.push({
        code: 'DANGLING_TOPIC_REF',
        severity: 'error',
        message: `Masalah ${m.uri} references unknown topic '${m.topic_uri}'`
      });
    }
  }

  const rulingSlugs = new Set<string>();
  for (const r of dataset.rulings) {
    registerNode(r.uri, r.slug, 'ruling_position', rulingSlugs);
    rulingByUri.set(r.uri, r);
    checkSources(r.uri, r.sources);
    if (!masalahByUri.has(r.masalah_uri)) {
      errors.push({
        code: 'DANGLING_MASALAH_REF',
        severity: 'error',
        message: `Ruling ${r.uri} references unknown masalah '${r.masalah_uri}'`
      });
    }
    for (const bUri of r.primary_book_uris) {
      if (!bookByUri.has(bUri)) {
        errors.push({
          code: 'DANGLING_BOOK_REF',
          severity: 'error',
          message: `Ruling ${r.uri} references unknown primary book '${bUri}'`
        });
      }
    }
  }

  // 3. Validate tarjih hierarchies
  const seenTarjihMadhhab = new Set<string>();
  for (const th of dataset.tarjih_hierarchies) {
    if (seenTarjihMadhhab.has(th.madhhab)) {
      errors.push({
        code: 'DUPLICATE_TARJIH_MADHHAB',
        severity: 'error',
        message: `Duplicate tarjih hierarchy for madhhab '${th.madhhab}'`
      });
    }
    seenTarjihMadhhab.add(th.madhhab);
    checkSources(`tarjih:${th.madhhab}`, th.sources);
    for (const tier of th.tiers) {
      for (const bUri of tier.key_book_uris) {
        if (!bookByUri.has(bUri)) {
          errors.push({
            code: 'DANGLING_TARJIH_BOOK',
            severity: 'error',
            message: `Tarjih ${th.madhhab} tier ${tier.rank} references unknown book '${bUri}'`
          });
        }
      }
    }
    for (const rc of th.regional_conventions) {
      for (const bUri of rc.preferred_book_uris) {
        if (!bookByUri.has(bUri)) {
          errors.push({
            code: 'DANGLING_TARJIH_BOOK',
            severity: 'error',
            message: `Tarjih ${th.madhhab} regional convention '${rc.region}' references unknown book '${bUri}'`
          });
        }
      }
    }
  }
  for (const m of FOUR_MADHAHIB) {
    if (!seenTarjihMadhhab.has(m)) {
      errors.push({
        code: 'MISSING_TARJIH_MADHHAB',
        severity: 'error',
        message: `Missing tarjih hierarchy for madhhab '${m}'`
      });
    }
  }

  // 4. Validate edges, endpoint types, dangling references, and AUTHORED_BY parity
  const edgeIds = new Set<string>();
  const authoredPairs = new Set<string>();
  const dagAdj = new Map<string, GraphEdge[]>();

  for (const edge of dataset.edges) {
    if (edgeIds.has(edge.id)) {
      errors.push({
        code: 'DUPLICATE_EDGE_ID',
        severity: 'error',
        message: `Duplicate edge id '${edge.id}'`
      });
    }
    edgeIds.add(edge.id);
    checkSources(edge.id, edge.sources);

    const srcType = nodeTypeByUri.get(edge.source);
    if (!srcType) {
      errors.push({
        code: 'DANGLING_EDGE_SOURCE',
        severity: 'error',
        message: `Edge ${edge.id} (${edge.type}) has unknown source '${edge.source}'`
      });
      continue;
    }

    if (edge.type === 'CITES_DALIL') {
      const dalilCheck = DalilUriSchema.safeParse(edge.target);
      if (!dalilCheck.success) {
        errors.push({
          code: 'INVALID_DALIL_TARGET',
          severity: 'error',
          message: `Edge ${edge.id} (CITES_DALIL) has invalid dalil URI '${edge.target}'`
        });
      }
      if (srcType !== 'masalah' && srcType !== 'ruling_position') {
        errors.push({
          code: 'INVALID_EDGE_ENDPOINT_TYPE',
          severity: 'error',
          message: `Edge ${edge.id} (CITES_DALIL) source must be masalah or ruling_position, got '${srcType}'`
        });
      }
      continue;
    }

    const tgtType = nodeTypeByUri.get(edge.target);
    if (!tgtType) {
      errors.push({
        code: 'DANGLING_EDGE_TARGET',
        severity: 'error',
        message: `Edge ${edge.id} (${edge.type}) has unknown target '${edge.target}'`
      });
      continue;
    }

    if (edge.type === 'AUTHORED_BY') {
      if (srcType !== 'book' || tgtType !== 'author') {
        errors.push({
          code: 'INVALID_EDGE_ENDPOINT_TYPE',
          severity: 'error',
          message: `Edge ${edge.id} (AUTHORED_BY) must link book -> author, got ${srcType} -> ${tgtType}`
        });
      } else {
        authoredPairs.add(`${edge.source}=>${edge.target}`);
      }
      continue;
    }

    if (edge.type === 'ADDRESSES_MASALAH') {
      if ((srcType !== 'book' && srcType !== 'ruling_position') || tgtType !== 'masalah') {
        errors.push({
          code: 'INVALID_EDGE_ENDPOINT_TYPE',
          severity: 'error',
          message: `Edge ${edge.id} (ADDRESSES_MASALAH) must link (book|ruling_position) -> masalah, got ${srcType} -> ${tgtType}`
        });
      }
      continue;
    }

    if (DAG_SET.has(edge.type)) {
      if (srcType !== 'book' || tgtType !== 'book') {
        errors.push({
          code: 'INVALID_EDGE_ENDPOINT_TYPE',
          severity: 'error',
          message: `Edge ${edge.id} (${edge.type}) must link book -> book, got ${srcType} -> ${tgtType}`
        });
      }
      if (edge.source === edge.target) {
        errors.push({
          code: 'SELF_LOOP_EDGE',
          severity: 'error',
          message: `Edge ${edge.id} (${edge.type}) forms a self-loop on '${edge.source}'`
        });
      }
      const list = dagAdj.get(edge.source) ?? [];
      list.push(edge);
      dagAdj.set(edge.source, list);

      // Chronological integrity check for lineage edges
      if (LINEAGE_SET.has(edge.type)) {
        const childBook = bookByUri.get(edge.source);
        const parentBook = bookByUri.get(edge.target);
        if (childBook && parentBook) {
          const childDeaths = childBook.author_uris
            .map((uri) => authorByUri.get(uri)?.death_ah)
            .filter((d): d is number => typeof d === 'number');
          const parentDeaths = parentBook.author_uris
            .map((uri) => authorByUri.get(uri)?.death_ah)
            .filter((d): d is number => typeof d === 'number');
          if (childDeaths.length > 0 && parentDeaths.length > 0) {
            const childMaxDeath = Math.max(...childDeaths);
            const parentMinDeath = Math.min(...parentDeaths);
            if (childMaxDeath < parentMinDeath) {
              if (edge.chronological_exception) {
                if (!bibIds.has(edge.chronological_exception.source_bib_id)) {
                  errors.push({
                    code: 'INVALID_CHRONO_EXCEPTION_SOURCE',
                    severity: 'error',
                    message: `Edge ${edge.id} chronological_exception cites unknown bib_id '${edge.chronological_exception.source_bib_id}'`
                  });
                } else {
                  warnings.push({
                    code: 'DOCUMENTED_CHRONO_EXCEPTION',
                    severity: 'warning',
                    message: `Edge ${edge.id} (${childBook.slug} d.${childMaxDeath} -> ${parentBook.slug} d.${parentMinDeath}) uses documented exception: ${edge.chronological_exception.reason}`
                  });
                }
              } else {
                errors.push({
                  code: 'CHRONOLOGICAL_VIOLATION',
                  severity: 'error',
                  message: `Chronological violation on edge ${edge.id} (${edge.type}): ${childBook.slug} (max author death_ah=${childMaxDeath}) cannot derive from ${parentBook.slug} (min author death_ah=${parentMinDeath}) without a documented chronological_exception`
                });
              }
            }
          }
        }
      }
    }
  }

  // 5. Verify exact AUTHORED_BY parity with Book.author_uris
  const expectedAuthoredPairs = new Set<string>();
  for (const book of dataset.books) {
    for (const aUri of book.author_uris) {
      const pair = `${book.uri}=>${aUri}`;
      expectedAuthoredPairs.add(pair);
      if (!authoredPairs.has(pair)) {
        errors.push({
          code: 'MISSING_AUTHORED_BY_EDGE',
          severity: 'error',
          message: `Book ${book.uri} lists author ${aUri} without a matching AUTHORED_BY edge`
        });
      }
    }
  }
  for (const pair of authoredPairs) {
    if (!expectedAuthoredPairs.has(pair)) {
      errors.push({
        code: 'EXTRA_AUTHORED_BY_EDGE',
        severity: 'error',
        message: `AUTHORED_BY edge (${pair}) is not reflected in Book.author_uris`
      });
    }
  }

  // 6. Cycle detection (3-color DFS) over all DAG edges
  const color = new Map<string, 0 | 1 | 2>(); // 0=unvisited, 1=visiting, 2=visited
  const stack: string[] = [];
  const reportedCycles = new Set<string>();

  const dfs = (node: string) => {
    color.set(node, 1);
    stack.push(node);
    const outgoing = dagAdj.get(node) ?? [];
    for (const edge of outgoing) {
      if (edge.source === edge.target) continue;
      const c = color.get(edge.target) ?? 0;
      if (c === 1) {
        const cycleStart = stack.indexOf(edge.target);
        const cyclePath = [...stack.slice(cycleStart), edge.target];
        const sig = cyclePath.join('->');
        if (!reportedCycles.has(sig)) {
          reportedCycles.add(sig);
          errors.push({
            code: 'DAG_CYCLE_DETECTED',
            severity: 'error',
            message: `Cycle detected in lineage/tarjih DAG: ${cyclePath.join(' -> ')} (via ${edge.type} ${edge.id})`,
            context: { edgeId: edge.id, edgeType: edge.type, cyclePath }
          });
        }
      } else if (c === 0) {
        dfs(edge.target);
      }
    }
    stack.pop();
    color.set(node, 2);
  };

  for (const book of dataset.books) {
    if ((color.get(book.uri) ?? 0) === 0) {
      dfs(book.uri);
    }
  }

  // 7. Masalah completeness: every masalah must have >=1 mutamad ruling for all 4 madhahib
  const mutamadByMasalah = new Map<string, Set<FourMadhhab>>();
  for (const r of dataset.rulings) {
    if (r.epistemic_rank === 'mutamad') {
      const set = mutamadByMasalah.get(r.masalah_uri) ?? new Set<FourMadhhab>();
      set.add(r.madhhab);
      mutamadByMasalah.set(r.masalah_uri, set);
    }
  }
  for (const m of dataset.masalah) {
    const present = mutamadByMasalah.get(m.uri) ?? new Set<FourMadhhab>();
    for (const madhhab of FOUR_MADHAHIB) {
      if (!present.has(madhhab)) {
        errors.push({
          code: 'MISSING_MUTAMAD_RULING',
          severity: 'error',
          message: `Masalah ${m.uri} is missing a 'mutamad' ruling for madhhab '${madhhab}'`
        });
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    stats
  };
}

export type { EdgeType };
