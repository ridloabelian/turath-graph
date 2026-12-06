import type { DatabaseSync } from 'node:sqlite';
import { loadDataset } from '../data/loader.js';
import {
  DagEdgeTypes,
  LineageEdgeTypes,
  type AuthorNode,
  type BibliographyEntry,
  type BookNode,
  type BookType,
  type EdgeType,
  type FourMadhhab,
  type GraphEdge,
  type Madhhab,
  type MasalahNode,
  type RulingPositionNode,
  type SourceCitation,
  type TarjihHierarchy,
  type TopicNode,
  type TurathDataset
} from '../schema/graph.js';
import { compileToSqlite, searchSqliteFts, type SqliteSearchHit, type SqliteSearchOptions } from './sqlite.js';
import { computeDatasetStats, validateDataset, type DatasetStats } from './validator.js';

const LINEAGE_SET = new Set<string>(LineageEdgeTypes);
const DAG_SET = new Set<string>(DagEdgeTypes);

export interface ResolvedAuthorSummary {
  uri: string;
  slug: string;
  name: string;
  name_ar: string;
  death_ah: number;
  madhhab: string;
  tabaqah: string;
  rank_in_madhhab: string;
}

export interface ResolvedSource {
  bib_id: string;
  title: string;
  author: string;
  category: string;
  locator?: string;
  note?: string;
}

export interface LineageTreeNode {
  book: {
    uri: string;
    slug: string;
    title: string;
    title_ar: string;
    book_type: string;
    madhhab: string;
    century_ah: number;
    tarjih_tier?: number;
    external_uris: { shamela: string | null; openiti: string | null };
    authors: ResolvedAuthorSummary[];
  };
  via_edge?: {
    id: string;
    type: EdgeType;
    note?: string;
  };
  children: LineageTreeNode[];
}

export interface BookLineageResult {
  book: BookNode;
  authors: ResolvedAuthorSummary[];
  ancestors: LineageTreeNode[];
  descendants: LineageTreeNode[];
  tarjih_relations: {
    supersedes: Array<{ edge: GraphEdge; target_book: BookNode }>;
    superseded_by: Array<{ edge: GraphEdge; source_book: BookNode }>;
  };
  addresses_masalah: MasalahNode[];
  sources: ResolvedSource[];
}

export interface TarjihHierarchyResult {
  madhhab: FourMadhhab;
  hierarchy: TarjihHierarchy;
  tiers: Array<{
    rank: number;
    label: string;
    label_ar: string;
    description: string;
    books: Array<BookNode & { authors: ResolvedAuthorSummary[] }>;
  }>;
  matched_regional_convention: TarjihHierarchy['regional_conventions'][number] | null;
  supersedes_rules: Array<{
    edge: GraphEdge;
    preferred_book: BookNode;
    superseded_book: BookNode;
  }>;
  sources: ResolvedSource[];
}

export interface ResolvedRuling {
  ruling: RulingPositionNode;
  primary_books: Array<{
    uri: string;
    slug: string;
    title: string;
    title_ar: string;
    book_type: string;
    madhhab: string;
  }>;
  sources: ResolvedSource[];
}

export interface CompareMadhahibResult {
  masalah: MasalahNode;
  topic: TopicNode | null;
  madhahib: Record<
    FourMadhhab,
    {
      mutamad: ResolvedRuling[];
      secondary: ResolvedRuling[];
    }
  >;
  sources: ResolvedSource[];
}

export interface AuthorNetworkResult {
  author: AuthorNode;
  authored_books: Array<BookNode & {
    based_on: Array<{ edge_type: EdgeType; book: BookNode; authors: ResolvedAuthorSummary[] }>;
    commented_by: Array<{ edge_type: EdgeType; book: BookNode; authors: ResolvedAuthorSummary[] }>;
  }>;
  sources: ResolvedSource[];
}

export interface LineagePathStep {
  direction: 'upstream' | 'downstream';
  edge: GraphEdge;
  from_book: LineageTreeNode['book'];
  to_book: LineageTreeNode['book'];
}

export interface CommonAncestorInfo {
  book: LineageTreeNode['book'];
  from_distance: number;
  to_distance: number;
}

export interface LineagePathResult {
  from_book: BookNode;
  to_book: BookNode;
  connected: boolean;
  distance: number | null;
  steps: LineagePathStep[];
  common_ancestors: CommonAncestorInfo[];
}

export interface AuthorityTierMatch {
  rank: number;
  label: string;
  label_ar: string;
  description: string;
  matched_via: 'key_book' | 'tarjih_tier';
}

export interface BookAuthorityResult {
  book: BookNode;
  authors: ResolvedAuthorSummary[];
  is_comparative: boolean;
  tarjih_hierarchy_title: string | null;
  explicit_tarjih_tier: number | null;
  matching_tiers: AuthorityTierMatch[];
  preferred_regions: TarjihHierarchy['regional_conventions'];
  matched_regional_convention: TarjihHierarchy['regional_conventions'][number] | null;
  is_preferred_in_matched_region: boolean;
  supersedes: Array<{ edge: GraphEdge; target_book: BookNode }>;
  superseded_by: Array<{ edge: GraphEdge; source_book: BookNode }>;
  lineage_root_matans: LineageTreeNode['book'][];
  authority_summary: string;
  sources: ResolvedSource[];
}

export class TurathGraphEngine {
  readonly dataset: TurathDataset;
  readonly stats: DatasetStats;
  private readonly db: DatabaseSync;

  private readonly bibById = new Map<string, BibliographyEntry>();
  private readonly authorByUri = new Map<string, AuthorNode>();
  private readonly authorBySlug = new Map<string, AuthorNode>();
  private readonly bookByUri = new Map<string, BookNode>();
  private readonly bookBySlug = new Map<string, BookNode>();
  private readonly topicByUri = new Map<string, TopicNode>();
  private readonly topicBySlug = new Map<string, TopicNode>();
  private readonly masalahByUri = new Map<string, MasalahNode>();
  private readonly masalahBySlug = new Map<string, MasalahNode>();
  private readonly rulingsByMasalah = new Map<string, RulingPositionNode[]>();
  private readonly tarjihByMadhhab = new Map<FourMadhhab, TarjihHierarchy>();
  private readonly edgesOut = new Map<string, GraphEdge[]>();
  private readonly edgesIn = new Map<string, GraphEdge[]>();

  constructor(dataset: TurathDataset) {
    const validation = validateDataset(dataset);
    if (!validation.valid) {
      const summary = validation.errors
        .slice(0, 5)
        .map((e) => `[${e.code}] ${e.message}`)
        .join('; ');
      throw new Error(`Invalid TurathDataset: ${summary}`);
    }

    this.dataset = dataset;
    this.stats = computeDatasetStats(dataset);
    this.db = compileToSqlite(dataset, ':memory:');

    for (const b of dataset.bibliography) {
      this.bibById.set(b.id, b);
    }
    for (const a of dataset.authors) {
      this.authorByUri.set(a.uri, a);
      this.authorBySlug.set(a.slug, a);
    }
    for (const book of dataset.books) {
      this.bookByUri.set(book.uri, book);
      this.bookBySlug.set(book.slug, book);
    }
    for (const topic of dataset.topics) {
      this.topicByUri.set(topic.uri, topic);
      this.topicBySlug.set(topic.slug, topic);
    }
    for (const m of dataset.masalah) {
      this.masalahByUri.set(m.uri, m);
      this.masalahBySlug.set(m.slug, m);
    }
    for (const r of dataset.rulings) {
      const list = this.rulingsByMasalah.get(r.masalah_uri) ?? [];
      list.push(r);
      this.rulingsByMasalah.set(r.masalah_uri, list);
    }
    for (const th of dataset.tarjih_hierarchies) {
      this.tarjihByMadhhab.set(th.madhhab, th);
    }
    for (const edge of dataset.edges) {
      const outList = this.edgesOut.get(edge.source) ?? [];
      outList.push(edge);
      this.edgesOut.set(edge.source, outList);

      const inList = this.edgesIn.get(edge.target) ?? [];
      inList.push(edge);
      this.edgesIn.set(edge.target, inList);
    }
  }

  static fromDataDir(dataDir?: string): TurathGraphEngine {
    const dataset = loadDataset(dataDir);
    return new TurathGraphEngine(dataset);
  }

  close(): void {
    this.db.close();
  }

  getStats(): DatasetStats {
    return this.stats;
  }

  resolveBook(slugOrUri: string): BookNode | undefined {
    const clean = slugOrUri.trim();
    return this.bookByUri.get(clean) ?? this.bookBySlug.get(clean);
  }

  resolveAuthor(slugOrUri: string): AuthorNode | undefined {
    const clean = slugOrUri.trim();
    return this.authorByUri.get(clean) ?? this.authorBySlug.get(clean);
  }

  resolveMasalah(slugOrUri: string): MasalahNode | undefined {
    const clean = slugOrUri.trim();
    return this.masalahByUri.get(clean) ?? this.masalahBySlug.get(clean);
  }

  listMasalah(topicSlugOrUri?: string): MasalahNode[] {
    if (!topicSlugOrUri) {
      return [...this.dataset.masalah];
    }
    const topic =
      this.topicByUri.get(topicSlugOrUri.trim()) ??
      this.topicBySlug.get(topicSlugOrUri.trim());
    if (!topic) {
      return [];
    }
    return this.dataset.masalah.filter((m) => m.topic_uri === topic.uri);
  }

  listTopics(): TopicNode[] {
    return [...this.dataset.topics].sort((a, b) => a.order - b.order);
  }

  listAuthors(madhhab?: Madhhab): AuthorNode[] {
    const filtered = madhhab
      ? this.dataset.authors.filter((a) => a.madhhab === madhhab)
      : [...this.dataset.authors];
    return filtered.sort((a, b) => a.death_ah - b.death_ah || a.name.localeCompare(b.name));
  }

  listBooks(opts?: { madhhab?: Madhhab; book_type?: BookType }): BookNode[] {
    return this.dataset.books
      .filter((b) => {
        if (opts?.madhhab && b.madhhab !== opts.madhhab) return false;
        if (opts?.book_type && b.book_type !== opts.book_type) return false;
        return true;
      })
      .sort((a, b) => a.century_ah - b.century_ah || a.title.localeCompare(b.title));
  }

  private resolveAuthorSummaries(uris: string[]): ResolvedAuthorSummary[] {
    return uris
      .map((uri) => this.authorByUri.get(uri))
      .filter((a): a is AuthorNode => Boolean(a))
      .map((a) => ({
        uri: a.uri,
        slug: a.slug,
        name: a.name,
        name_ar: a.name_ar,
        death_ah: a.death_ah,
        madhhab: a.madhhab,
        tabaqah: a.tabaqah,
        rank_in_madhhab: a.rank_in_madhhab
      }));
  }

  private resolveSources(citations: SourceCitation[]): ResolvedSource[] {
    const seen = new Set<string>();
    const resolved: ResolvedSource[] = [];
    for (const c of citations) {
      const key = `${c.bib_id}:${c.locator ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const entry = this.bibById.get(c.bib_id);
      if (entry) {
        resolved.push({
          bib_id: entry.id,
          title: entry.title,
          author: entry.author,
          category: entry.category,
          ...(c.locator ? { locator: c.locator } : {}),
          ...(c.note ? { note: c.note } : {})
        });
      }
    }
    return resolved;
  }

  private formatTreeBook(book: BookNode): LineageTreeNode['book'] {
    return {
      uri: book.uri,
      slug: book.slug,
      title: book.title,
      title_ar: book.title_ar,
      book_type: book.book_type,
      madhhab: book.madhhab,
      century_ah: book.century_ah,
      ...(book.tarjih_tier !== undefined ? { tarjih_tier: book.tarjih_tier } : {}),
      external_uris: book.external_uris,
      authors: this.resolveAuthorSummaries(book.author_uris)
    };
  }

  /**
   * Retrieve both upstream ancestors (matan / base texts this book derives from)
   * and downstream descendants (sharh / hashiyah / nazm / mukhtashar / taqrirat built on it).
   */
  getBookLineage(slugOrUri: string, maxDepth = 10): BookLineageResult {
    const book = this.resolveBook(slugOrUri);
    if (!book) {
      throw new Error(`Book not found: '${slugOrUri}'`);
    }

    const walkAncestors = (uri: string, depth: number, visited: Set<string>): LineageTreeNode[] => {
      if (depth >= maxDepth) return [];
      const outgoing = (this.edgesOut.get(uri) ?? []).filter((e) => LINEAGE_SET.has(e.type));
      const nodes: LineageTreeNode[] = [];
      for (const edge of outgoing) {
        if (visited.has(edge.target)) continue;
        const targetBook = this.bookByUri.get(edge.target);
        if (!targetBook) continue;
        const nextVisited = new Set(visited);
        nextVisited.add(edge.target);
        nodes.push({
          book: this.formatTreeBook(targetBook),
          via_edge: {
            id: edge.id,
            type: edge.type,
            ...(edge.note ? { note: edge.note } : {})
          },
          children: walkAncestors(targetBook.uri, depth + 1, nextVisited)
        });
      }
      return nodes;
    };

    const walkDescendants = (uri: string, depth: number, visited: Set<string>): LineageTreeNode[] => {
      if (depth >= maxDepth) return [];
      const incoming = (this.edgesIn.get(uri) ?? []).filter((e) => LINEAGE_SET.has(e.type));
      const nodes: LineageTreeNode[] = [];
      for (const edge of incoming) {
        if (visited.has(edge.source)) continue;
        const sourceBook = this.bookByUri.get(edge.source);
        if (!sourceBook) continue;
        const nextVisited = new Set(visited);
        nextVisited.add(edge.source);
        nodes.push({
          book: this.formatTreeBook(sourceBook),
          via_edge: {
            id: edge.id,
            type: edge.type,
            ...(edge.note ? { note: edge.note } : {})
          },
          children: walkDescendants(sourceBook.uri, depth + 1, nextVisited)
        });
      }
      return nodes;
    };

    const supersedes = (this.edgesOut.get(book.uri) ?? [])
      .filter((e) => e.type === 'SUPERSEDES_IN_TARJIH')
      .map((edge) => {
        const target = this.bookByUri.get(edge.target);
        return target ? { edge, target_book: target } : null;
      })
      .filter((x): x is { edge: GraphEdge; target_book: BookNode } => x !== null);

    const supersededBy = (this.edgesIn.get(book.uri) ?? [])
      .filter((e) => e.type === 'SUPERSEDES_IN_TARJIH')
      .map((edge) => {
        const source = this.bookByUri.get(edge.source);
        return source ? { edge, source_book: source } : null;
      })
      .filter((x): x is { edge: GraphEdge; source_book: BookNode } => x !== null);

    const addressedMasalah = (this.edgesOut.get(book.uri) ?? [])
      .filter((e) => e.type === 'ADDRESSES_MASALAH')
      .map((e) => this.masalahByUri.get(e.target))
      .filter((m): m is MasalahNode => Boolean(m));

    return {
      book,
      authors: this.resolveAuthorSummaries(book.author_uris),
      ancestors: walkAncestors(book.uri, 0, new Set([book.uri])),
      descendants: walkDescendants(book.uri, 0, new Set([book.uri])),
      tarjih_relations: {
        supersedes,
        superseded_by: supersededBy
      },
      addresses_masalah: addressedMasalah,
      sources: this.resolveSources(book.sources)
    };
  }

  /**
   * Resolve the ranked mu'tamad authority tiers and regional preferences for a madhhab.
   */
  resolveMutamadHierarchy(madhhab: FourMadhhab, region?: string): TarjihHierarchyResult {
    const hierarchy = this.tarjihByMadhhab.get(madhhab);
    if (!hierarchy) {
      throw new Error(`Tarjih hierarchy not found for madhhab '${madhhab}'`);
    }

    const tiers = [...hierarchy.tiers]
      .sort((a, b) => a.rank - b.rank)
      .map((tier) => ({
        rank: tier.rank,
        label: tier.label,
        label_ar: tier.label_ar,
        description: tier.description,
        books: tier.key_book_uris
          .map((uri) => this.bookByUri.get(uri))
          .filter((b): b is BookNode => Boolean(b))
          .map((b) => ({
            ...b,
            authors: this.resolveAuthorSummaries(b.author_uris)
          }))
      }));

    let matchedRegional: TarjihHierarchy['regional_conventions'][number] | null = null;
    if (region && region.trim().length > 0) {
      const needle = region.trim().toLowerCase();
      matchedRegional =
        hierarchy.regional_conventions.find(
          (rc) =>
            rc.region.toLowerCase().includes(needle) ||
            rc.preferred_authority.toLowerCase().includes(needle) ||
            rc.note.toLowerCase().includes(needle)
        ) ?? null;
    }

    const supersedesRules = this.dataset.edges
      .filter((e) => e.type === 'SUPERSEDES_IN_TARJIH')
      .map((edge) => {
        const preferred = this.bookByUri.get(edge.source);
        const superseded = this.bookByUri.get(edge.target);
        if (!preferred || !superseded || preferred.madhhab !== madhhab) {
          return null;
        }
        return { edge, preferred_book: preferred, superseded_book: superseded };
      })
      .filter(
        (x): x is { edge: GraphEdge; preferred_book: BookNode; superseded_book: BookNode } =>
          x !== null
      );

    return {
      madhhab,
      hierarchy,
      tiers,
      matched_regional_convention: matchedRegional,
      supersedes_rules: supersedesRules,
      sources: this.resolveSources(hierarchy.sources)
    };
  }

  /**
   * Compare all 4 madhahib on a mas'alah, clearly separating mu'tamad positions
   * from recorded qadim, marjuh, or external khilaf_ali positions.
   */
  compareMadhahib(masalahSlugOrUri: string, includeNonMutamad = true): CompareMadhahibResult {
    const masalah = this.resolveMasalah(masalahSlugOrUri);
    if (!masalah) {
      throw new Error(`Masalah not found: '${masalahSlugOrUri}'`);
    }

    const topic = this.topicByUri.get(masalah.topic_uri) ?? null;
    const rawRulings = this.rulingsByMasalah.get(masalah.uri) ?? [];

    const madhahib: CompareMadhahibResult['madhahib'] = {
      hanafi: { mutamad: [], secondary: [] },
      maliki: { mutamad: [], secondary: [] },
      shafii: { mutamad: [], secondary: [] },
      hanbali: { mutamad: [], secondary: [] }
    };

    for (const r of rawRulings) {
      const isMutamad = r.epistemic_rank === 'mutamad';
      if (!isMutamad && !includeNonMutamad) continue;
      const resolved: ResolvedRuling = {
        ruling: r,
        primary_books: r.primary_book_uris
          .map((uri) => this.bookByUri.get(uri))
          .filter((b): b is BookNode => Boolean(b))
          .map((b) => ({
            uri: b.uri,
            slug: b.slug,
            title: b.title,
            title_ar: b.title_ar,
            book_type: b.book_type,
            madhhab: b.madhhab
          })),
        sources: this.resolveSources(r.sources)
      };

      if (isMutamad) {
        madhahib[r.madhhab].mutamad.push(resolved);
      } else {
        madhahib[r.madhhab].secondary.push(resolved);
      }
    }

    return {
      masalah,
      topic,
      madhahib,
      sources: this.resolveSources(masalah.sources)
    };
  }

  search(query: string, opts: SqliteSearchOptions = {}): SqliteSearchHit[] {
    return searchSqliteFts(this.db, query, opts);
  }

  /**
   * Inspect an author's works alongside upstream base texts they commented on
   * and downstream commentators/glossators who built upon their works.
   */
  getAuthorNetwork(slugOrUri: string): AuthorNetworkResult {
    const author = this.resolveAuthor(slugOrUri);
    if (!author) {
      throw new Error(`Author not found: '${slugOrUri}'`);
    }

    const authored = this.dataset.books.filter((b) => b.author_uris.includes(author.uri));
    const authoredBooks = authored.map((book) => {
      const basedOn = (this.edgesOut.get(book.uri) ?? [])
        .filter((e) => LINEAGE_SET.has(e.type))
        .map((edge) => {
          const target = this.bookByUri.get(edge.target);
          return target
            ? {
                edge_type: edge.type,
                book: target,
                authors: this.resolveAuthorSummaries(target.author_uris)
              }
            : null;
        })
        .filter(
          (x): x is { edge_type: EdgeType; book: BookNode; authors: ResolvedAuthorSummary[] } =>
            x !== null
        );

      const commentedBy = (this.edgesIn.get(book.uri) ?? [])
        .filter((e) => LINEAGE_SET.has(e.type))
        .map((edge) => {
          const source = this.bookByUri.get(edge.source);
          return source
            ? {
                edge_type: edge.type,
                book: source,
                authors: this.resolveAuthorSummaries(source.author_uris)
              }
            : null;
        })
        .filter(
          (x): x is { edge_type: EdgeType; book: BookNode; authors: ResolvedAuthorSummary[] } =>
            x !== null
        );

      return {
        ...book,
        based_on: basedOn,
        commented_by: commentedBy
      };
    });

    return {
      author,
      authored_books: authoredBooks,
      sources: this.resolveSources(author.sources)
    };
  }

  /**
   * Find the shortest undirected path between two books across lineage and tarjih edges,
   * along with any shared upstream ancestor matans.
   */
  findLineagePath(fromSlugOrUri: string, toSlugOrUri: string): LineagePathResult {
    const fromBook = this.resolveBook(fromSlugOrUri);
    if (!fromBook) {
      throw new Error(`Book not found: '${fromSlugOrUri}'`);
    }
    const toBook = this.resolveBook(toSlugOrUri);
    if (!toBook) {
      throw new Error(`Book not found: '${toSlugOrUri}'`);
    }

    const computeUpstreamDistances = (startUri: string): Map<string, number> => {
      const dist = new Map<string, number>([[startUri, 0]]);
      const q: string[] = [startUri];
      let head = 0;
      while (head < q.length) {
        const curr = q[head++]!;
        const d = dist.get(curr) ?? 0;
        const outgoing = (this.edgesOut.get(curr) ?? [])
          .filter((e) => LINEAGE_SET.has(e.type))
          .sort((a, b) => a.id.localeCompare(b.id));
        for (const edge of outgoing) {
          if (!this.bookByUri.has(edge.target)) continue;
          if (!dist.has(edge.target)) {
            dist.set(edge.target, d + 1);
            q.push(edge.target);
          }
        }
      }
      return dist;
    };

    const fromAncestors = computeUpstreamDistances(fromBook.uri);
    const toAncestors = computeUpstreamDistances(toBook.uri);
    const commonAncestors: CommonAncestorInfo[] = [];

    for (const [uri, fDist] of fromAncestors.entries()) {
      const tDist = toAncestors.get(uri);
      if (tDist === undefined) continue;
      const ancestorBook = this.bookByUri.get(uri);
      if (!ancestorBook) continue;
      commonAncestors.push({
        book: this.formatTreeBook(ancestorBook),
        from_distance: fDist,
        to_distance: tDist
      });
    }

    commonAncestors.sort(
      (a, b) =>
        a.from_distance + a.to_distance - (b.from_distance + b.to_distance) ||
        a.book.century_ah - b.book.century_ah ||
        a.book.title.localeCompare(b.book.title)
    );

    if (fromBook.uri === toBook.uri) {
      return {
        from_book: fromBook,
        to_book: toBook,
        connected: true,
        distance: 0,
        steps: [],
        common_ancestors: commonAncestors
      };
    }

    type BfsStep = {
      prevUri: string;
      direction: 'upstream' | 'downstream';
      edge: GraphEdge;
    };

    const parent = new Map<string, BfsStep>();
    const visited = new Set<string>([fromBook.uri]);
    const queue: string[] = [fromBook.uri];
    let head = 0;
    let found = false;

    while (head < queue.length && !found) {
      const curr = queue[head++]!;
      const neighbors: Array<{ nextUri: string; direction: 'upstream' | 'downstream'; edge: GraphEdge }> = [];

      for (const edge of (this.edgesOut.get(curr) ?? []).filter((e) => DAG_SET.has(e.type))) {
        if (this.bookByUri.has(edge.target)) {
          neighbors.push({ nextUri: edge.target, direction: 'upstream', edge });
        }
      }
      for (const edge of (this.edgesIn.get(curr) ?? []).filter((e) => DAG_SET.has(e.type))) {
        if (this.bookByUri.has(edge.source)) {
          neighbors.push({ nextUri: edge.source, direction: 'downstream', edge });
        }
      }
      neighbors.sort((a, b) => a.edge.id.localeCompare(b.edge.id));

      for (const nb of neighbors) {
        if (visited.has(nb.nextUri)) continue;
        visited.add(nb.nextUri);
        parent.set(nb.nextUri, {
          prevUri: curr,
          direction: nb.direction,
          edge: nb.edge
        });
        if (nb.nextUri === toBook.uri) {
          found = true;
          break;
        }
        queue.push(nb.nextUri);
      }
    }

    if (!found) {
      return {
        from_book: fromBook,
        to_book: toBook,
        connected: false,
        distance: null,
        steps: [],
        common_ancestors: commonAncestors
      };
    }

    const steps: LineagePathStep[] = [];
    let cursor = toBook.uri;
    while (cursor !== fromBook.uri) {
      const link = parent.get(cursor);
      if (!link) break;
      const stepFrom = this.bookByUri.get(link.prevUri);
      const stepTo = this.bookByUri.get(cursor);
      if (stepFrom && stepTo) {
        steps.push({
          direction: link.direction,
          edge: link.edge,
          from_book: this.formatTreeBook(stepFrom),
          to_book: this.formatTreeBook(stepTo)
        });
      }
      cursor = link.prevUri;
    }
    steps.reverse();

    return {
      from_book: fromBook,
      to_book: toBook,
      connected: true,
      distance: steps.length,
      steps,
      common_ancestors: commonAncestors
    };
  }

  /**
   * Assess a book's epistemic authority within its madhhab's tarjih hierarchy,
   * regional fatwa preferences, supersession relations, and root matan origins.
   */
  checkBookAuthority(bookSlugOrUri: string, region?: string): BookAuthorityResult {
    const book = this.resolveBook(bookSlugOrUri);
    if (!book) {
      throw new Error(`Book not found: '${bookSlugOrUri}'`);
    }

    const authors = this.resolveAuthorSummaries(book.author_uris);

    const supersedes = (this.edgesOut.get(book.uri) ?? [])
      .filter((e) => e.type === 'SUPERSEDES_IN_TARJIH')
      .map((edge) => {
        const target = this.bookByUri.get(edge.target);
        return target ? { edge, target_book: target } : null;
      })
      .filter((x): x is { edge: GraphEdge; target_book: BookNode } => x !== null);

    const supersededBy = (this.edgesIn.get(book.uri) ?? [])
      .filter((e) => e.type === 'SUPERSEDES_IN_TARJIH')
      .map((edge) => {
        const source = this.bookByUri.get(edge.source);
        return source ? { edge, source_book: source } : null;
      })
      .filter((x): x is { edge: GraphEdge; source_book: BookNode } => x !== null);

    // Find upstream root matan nodes (books reachable via LINEAGE_SET with 0 outgoing LINEAGE_SET edges)
    const rootMap = new Map<string, LineageTreeNode['book']>();
    const visited = new Set<string>([book.uri]);
    const walkRoots = (currUri: string) => {
      const outgoing = (this.edgesOut.get(currUri) ?? []).filter(
        (e) => LINEAGE_SET.has(e.type) && this.bookByUri.has(e.target)
      );
      if (outgoing.length === 0) {
        if (currUri !== book.uri) {
          const rootBook = this.bookByUri.get(currUri);
          if (rootBook) {
            rootMap.set(currUri, this.formatTreeBook(rootBook));
          }
        }
        return;
      }
      for (const edge of outgoing) {
        if (!visited.has(edge.target)) {
          visited.add(edge.target);
          walkRoots(edge.target);
        }
      }
    };
    walkRoots(book.uri);
    const lineageRootMatans = [...rootMap.values()].sort(
      (a, b) => a.century_ah - b.century_ah || a.title.localeCompare(b.title)
    );

    if (book.madhhab === 'comparative') {
      return {
        book,
        authors,
        is_comparative: true,
        tarjih_hierarchy_title: null,
        explicit_tarjih_tier: book.tarjih_tier ?? null,
        matching_tiers: [],
        preferred_regions: [],
        matched_regional_convention: null,
        is_preferred_in_matched_region: false,
        supersedes,
        superseded_by: supersededBy,
        lineage_root_matans: lineageRootMatans,
        authority_summary: `${book.title} is a comparative jurisprudence (fiqh muqaran) reference summarizing cross-school rulings rather than serving as a single-madhhab mu'tamad manual.`,
        sources: this.resolveSources(book.sources)
      };
    }

    const hierarchy = this.tarjihByMadhhab.get(book.madhhab);
    if (!hierarchy) {
      throw new Error(`Tarjih hierarchy not found for madhhab '${book.madhhab}'`);
    }

    const matchingTiers: AuthorityTierMatch[] = [];
    for (const tier of [...hierarchy.tiers].sort((a, b) => a.rank - b.rank)) {
      if (tier.key_book_uris.includes(book.uri)) {
        matchingTiers.push({
          rank: tier.rank,
          label: tier.label,
          label_ar: tier.label_ar,
          description: tier.description,
          matched_via: 'key_book'
        });
      }
    }
    if (matchingTiers.length === 0 && book.tarjih_tier !== undefined) {
      const declaredTier = hierarchy.tiers.find((t) => t.rank === book.tarjih_tier);
      if (declaredTier) {
        matchingTiers.push({
          rank: declaredTier.rank,
          label: declaredTier.label,
          label_ar: declaredTier.label_ar,
          description: declaredTier.description,
          matched_via: 'tarjih_tier'
        });
      }
    }

    const preferredRegions = hierarchy.regional_conventions.filter((rc) =>
      rc.preferred_book_uris.includes(book.uri)
    );

    let matchedRegional: TarjihHierarchy['regional_conventions'][number] | null = null;
    if (region && region.trim().length > 0) {
      const needle = region.trim().toLowerCase();
      matchedRegional =
        hierarchy.regional_conventions.find(
          (rc) =>
            rc.region.toLowerCase().includes(needle) ||
            rc.preferred_authority.toLowerCase().includes(needle) ||
            rc.note.toLowerCase().includes(needle)
        ) ?? null;
    }

    const isPreferredInMatchedRegion = Boolean(
      matchedRegional && matchedRegional.preferred_book_uris.includes(book.uri)
    );

    const summaryParts: string[] = [];
    if (matchingTiers.length > 0) {
      const tierNames = matchingTiers.map((t) => `Rank ${t.rank} (${t.label})`).join('; ');
      summaryParts.push(`${book.title} holds ${tierNames} in ${hierarchy.title}.`);
    } else {
      summaryParts.push(
        `${book.title} is a ${book.madhhab} ${book.book_type} text outside the four primary tarjih tier lists${lineageRootMatans.length > 0 ? ` tracing back to ${lineageRootMatans.map((r) => r.title).join(', ')}` : ''}.`
      );
    }

    if (matchedRegional) {
      summaryParts.push(
        isPreferredInMatchedRegion
          ? `Preferred authority in ${matchedRegional.region} (${matchedRegional.preferred_authority}).`
          : `For ${matchedRegional.region}, regional preference goes to ${matchedRegional.preferred_authority} rather than ${book.title}.`
      );
    } else if (preferredRegions.length > 0) {
      summaryParts.push(
        `Regionally prioritized in: ${preferredRegions.map((rc) => rc.region).join('; ')}.`
      );
    }

    if (supersedes.length > 0) {
      summaryParts.push(
        `Supersedes in tarjih: ${supersedes.map((s) => s.target_book.title).join(', ')}.`
      );
    }
    if (supersededBy.length > 0) {
      summaryParts.push(
        `Superseded in tarjih by: ${supersededBy.map((s) => s.source_book.title).join(', ')}.`
      );
    }

    const mergedSources = [
      ...this.resolveSources(book.sources),
      ...this.resolveSources(hierarchy.sources)
    ];
    const dedupSources: ResolvedSource[] = [];
    const seenSrc = new Set<string>();
    for (const s of mergedSources) {
      const key = `${s.bib_id}:${s.locator ?? ''}`;
      if (!seenSrc.has(key)) {
        seenSrc.add(key);
        dedupSources.push(s);
      }
    }

    return {
      book,
      authors,
      is_comparative: false,
      tarjih_hierarchy_title: hierarchy.title,
      explicit_tarjih_tier: book.tarjih_tier ?? null,
      matching_tiers: matchingTiers,
      preferred_regions: preferredRegions,
      matched_regional_convention: matchedRegional,
      is_preferred_in_matched_region: isPreferredInMatchedRegion,
      supersedes,
      superseded_by: supersededBy,
      lineage_root_matans: lineageRootMatans,
      authority_summary: summaryParts.join(' '),
      sources: dedupSources
    };
  }
}
