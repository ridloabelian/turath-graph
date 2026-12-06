import { DatabaseSync } from 'node:sqlite';
import type { TurathDataset } from '../schema/graph.js';
import { normalizeSearchText } from './normalize.js';

export interface SqliteSearchOptions {
  type?: 'author' | 'book' | 'topic' | 'masalah' | 'ruling_position';
  madhhab?: 'hanafi' | 'maliki' | 'shafii' | 'hanbali' | 'comparative';
  limit?: number;
}

export interface SqliteSearchHit {
  uri: string;
  type: string;
  slug: string;
  title: string;
  title_ar: string | null;
  madhhab: string | null;
  sub_type: string | null;
  summary: string;
  rank: number;
}

/**
 * Strip FTS5 special punctuation/operators (hyphens, apostrophes, colons, quotes)
 * and convert user queries into safe FTS5 prefix terms.
 */
export function buildSafeFtsMatchQuery(rawQuery: string, operator: 'AND' | 'OR' = 'AND'): string | null {
  const tokens = rawQuery
    .normalize('NFKC')
    .match(/[\p{L}\p{N}]+/gu);

  if (!tokens || tokens.length === 0) {
    return null;
  }

  const sanitized = tokens
    .map((t) => t.replace(/"/g, '').trim())
    .filter((t) => t.length > 0)
    .map((t) => `"${t}"*`);

  if (sanitized.length === 0) {
    return null;
  }

  return sanitized.join(` ${operator} `);
}

/**
 * Compile a validated `TurathDataset` into a SQLite property graph + FTS5 index.
 */
export function compileToSqlite(dataset: TurathDataset, dbPath = ':memory:'): DatabaseSync {
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = DELETE;
    PRAGMA foreign_keys = OFF;

    CREATE TABLE nodes (
      uri TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      title_ar TEXT,
      madhhab TEXT,
      sub_type TEXT,
      century_ah INTEGER,
      death_ah INTEGER,
      summary TEXT NOT NULL,
      payload_json TEXT NOT NULL
    );

    CREATE INDEX idx_nodes_type ON nodes(type);
    CREATE INDEX idx_nodes_madhhab ON nodes(madhhab);
    CREATE INDEX idx_nodes_slug ON nodes(slug);

    CREATE TABLE edges (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      source TEXT NOT NULL,
      target TEXT NOT NULL,
      note TEXT,
      payload_json TEXT NOT NULL
    );

    CREATE INDEX idx_edges_source ON edges(source);
    CREATE INDEX idx_edges_target ON edges(target);
    CREATE INDEX idx_edges_type ON edges(type);

    CREATE VIRTUAL TABLE nodes_fts USING fts5(
      uri UNINDEXED,
      type UNINDEXED,
      madhhab UNINDEXED,
      title,
      title_ar,
      alt_titles,
      summary,
      search_norm,
      tokenize = 'unicode61 remove_diacritics 2'
    );

    CREATE TABLE tarjih_hierarchies (
      madhhab TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE bibliography (
      id TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL
    );
  `);

  const authorMap = new Map(dataset.authors.map((a) => [a.uri, a]));
  const masalahMap = new Map(dataset.masalah.map((m) => [m.uri, m]));

  const insertNode = db.prepare(`
    INSERT INTO nodes (uri, type, slug, title, title_ar, madhhab, sub_type, century_ah, death_ah, summary, payload_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertFts = db.prepare(`
    INSERT INTO nodes_fts (uri, type, madhhab, title, title_ar, alt_titles, summary, search_norm)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertEdge = db.prepare(`
    INSERT INTO edges (id, type, source, target, note, payload_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertTarjih = db.prepare(`
    INSERT INTO tarjih_hierarchies (madhhab, payload_json)
    VALUES (?, ?)
  `);

  const insertBib = db.prepare(`
    INSERT INTO bibliography (id, payload_json)
    VALUES (?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const b of dataset.bibliography) {
      insertBib.run(b.id, JSON.stringify(b));
    }

    for (const a of dataset.authors) {
      const altText = `${a.full_name} ${a.slug.replace(/-/g, ' ')} ${a.tabaqah} ${a.region} ${a.madhhab}`;
      insertNode.run(
        a.uri,
        a.type,
        a.slug,
        a.name,
        a.name_ar,
        a.madhhab,
        a.rank_in_madhhab,
        a.century_ah,
        a.death_ah,
        a.verified_summary,
        JSON.stringify(a)
      );
      insertFts.run(
        a.uri,
        a.type,
        a.madhhab,
        a.name,
        a.name_ar,
        altText,
        a.verified_summary,
        normalizeSearchText(`${a.name} ${a.name_ar} ${altText} ${a.verified_summary}`)
      );
    }

    for (const b of dataset.books) {
      const authorNames = b.author_uris
        .map((uri) => {
          const auth = authorMap.get(uri);
          return auth ? `${auth.name} ${auth.name_ar} ${auth.full_name}` : uri;
        })
        .join(' ');
      const altText = `${b.alternate_titles.join(' ')} ${b.slug.replace(/-/g, ' ')} ${b.book_type} ${b.madhhab} ${authorNames}`;
      insertNode.run(
        b.uri,
        b.type,
        b.slug,
        b.title,
        b.title_ar,
        b.madhhab,
        b.book_type,
        b.century_ah,
        null,
        b.verified_summary,
        JSON.stringify(b)
      );
      insertFts.run(
        b.uri,
        b.type,
        b.madhhab,
        b.title,
        b.title_ar,
        altText,
        b.verified_summary,
        normalizeSearchText(`${b.title} ${b.title_ar} ${altText} ${b.verified_summary}`)
      );
    }

    for (const t of dataset.topics) {
      const altText = `${t.name_id} ${t.slug.replace(/-/g, ' ')}`;
      insertNode.run(
        t.uri,
        t.type,
        t.slug,
        t.name,
        t.name_ar,
        null,
        'topic',
        null,
        null,
        t.description,
        JSON.stringify(t)
      );
      insertFts.run(
        t.uri,
        t.type,
        '',
        t.name,
        t.name_ar,
        altText,
        t.description,
        normalizeSearchText(`${t.name} ${t.name_ar} ${altText} ${t.description}`)
      );
    }

    for (const m of dataset.masalah) {
      const altText = `${m.title_id} ${m.slug.replace(/-/g, ' ')} ${m.question_id}`;
      const summaryText = `${m.question} ${m.consensus_note}`;
      insertNode.run(
        m.uri,
        m.type,
        m.slug,
        m.title,
        m.title_ar,
        'comparative',
        'masalah',
        null,
        null,
        m.question,
        JSON.stringify(m)
      );
      insertFts.run(
        m.uri,
        m.type,
        'comparative',
        m.title,
        m.title_ar,
        altText,
        summaryText,
        normalizeSearchText(`${m.title} ${m.title_ar} ${altText} ${summaryText}`)
      );
    }

    for (const r of dataset.rulings) {
      const parentMasalah = masalahMap.get(r.masalah_uri);
      const title = `${parentMasalah?.title ?? r.masalah_uri} — ${r.madhhab} (${r.epistemic_rank})`;
      const titleAr = parentMasalah?.title_ar ?? '';
      const altText = `${r.madhhab_term} ${r.summary_id} ${r.slug.replace(/-/g, ' ')} ${r.madhhab}`;
      insertNode.run(
        r.uri,
        r.type,
        r.slug,
        title,
        parentMasalah?.title_ar ?? null,
        r.madhhab,
        r.epistemic_rank,
        null,
        null,
        r.summary,
        JSON.stringify(r)
      );
      insertFts.run(
        r.uri,
        r.type,
        r.madhhab,
        title,
        titleAr,
        altText,
        r.summary,
        normalizeSearchText(`${title} ${titleAr} ${altText} ${r.summary}`)
      );
    }

    for (const e of dataset.edges) {
      insertEdge.run(e.id, e.type, e.source, e.target, e.note ?? null, JSON.stringify(e));
    }

    for (const th of dataset.tarjih_hierarchies) {
      insertTarjih.run(th.madhhab, JSON.stringify(th));
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return db;
}

/**
 * Search the compiled SQLite FTS5 index safely with optional `type` and `madhhab` filters,
 * supporting normalized Arabic orthography and Latin transliteration variants.
 */
export function searchSqliteFts(
  db: DatabaseSync,
  rawQuery: string,
  opts: SqliteSearchOptions = {}
): SqliteSearchHit[] {
  const limit = Math.max(1, Math.min(100, opts.limit ?? 20));

  const runMatch = (matchExpr: string, fetchLimit = limit): SqliteSearchHit[] => {
    const filters: string[] = ['nodes_fts MATCH ?'];
    const params: (string | number)[] = [matchExpr];

    if (opts.type) {
      filters.push('n.type = ?');
      params.push(opts.type);
    }
    if (opts.madhhab) {
      filters.push('n.madhhab = ?');
      params.push(opts.madhhab);
    }
    params.push(fetchLimit);

    const sql = `
      SELECT
        n.uri,
        n.type,
        n.slug,
        n.title,
        n.title_ar,
        n.madhhab,
        n.sub_type,
        n.summary,
        bm25(nodes_fts, 10.0, 10.0, 4.0, 2.0, 3.0) AS rank
      FROM nodes_fts
      JOIN nodes n ON n.uri = nodes_fts.uri
      WHERE ${filters.join(' AND ')}
      ORDER BY rank ASC, n.type ASC, n.title ASC
      LIMIT ?
    `;

    return db.prepare(sql).all(...params) as unknown as SqliteSearchHit[];
  };

  const andQuery = buildSafeFtsMatchQuery(rawQuery, 'AND');
  const normQueryText = normalizeSearchText(rawQuery);
  const normAndQuery = buildSafeFtsMatchQuery(normQueryText, 'AND');

  if (!andQuery && !normAndQuery) {
    // Empty/punctuation-only query returns filtered browse slice
    const filters: string[] = ['1=1'];
    const params: (string | number)[] = [];
    if (opts.type) {
      filters.push('type = ?');
      params.push(opts.type);
    }
    if (opts.madhhab) {
      filters.push('madhhab = ?');
      params.push(opts.madhhab);
    }
    params.push(limit);
    return db
      .prepare(
        `SELECT uri, type, slug, title, title_ar, madhhab, sub_type, summary, 0.0 AS rank
         FROM nodes WHERE ${filters.join(' AND ')} ORDER BY type, title LIMIT ?`
      )
      .all(...params) as unknown as SqliteSearchHit[];
  }

  const mergeHits = (primary: SqliteSearchHit[], secondary: SqliteSearchHit[]): SqliteSearchHit[] => {
    const byUri = new Map<string, SqliteSearchHit>();
    for (const h of primary) {
      byUri.set(h.uri, h);
    }
    for (const h of secondary) {
      const existing = byUri.get(h.uri);
      if (!existing || h.rank < existing.rank) {
        byUri.set(h.uri, h);
      }
    }
    return [...byUri.values()]
      .sort((a, b) => a.rank - b.rank || a.type.localeCompare(b.type) || a.title.localeCompare(b.title))
      .slice(0, limit);
  };

  const rawHits = andQuery ? runMatch(andQuery) : [];
  const normHits =
    normAndQuery && normAndQuery.toLowerCase() !== (andQuery ?? '').toLowerCase()
      ? runMatch(normAndQuery)
      : [];

  const combinedAndHits = mergeHits(rawHits, normHits);
  if (combinedAndHits.length > 0) {
    return combinedAndHits;
  }

  const normOrQuery = buildSafeFtsMatchQuery(normQueryText, 'OR');
  const rawOrQuery = buildSafeFtsMatchQuery(rawQuery, 'OR');
  const orHits = normOrQuery ? runMatch(normOrQuery) : [];
  const rawOrHits =
    rawOrQuery && rawOrQuery.toLowerCase() !== (normOrQuery ?? '').toLowerCase()
      ? runMatch(rawOrQuery)
      : [];

  return mergeHits(orHits, rawOrHits);
}
