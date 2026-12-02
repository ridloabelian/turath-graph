#!/usr/bin/env node
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { TurathGraphEngine } from './engine/query.js';
import { FourMadhhabSchema, MadhhabSchema } from './schema/graph.js';

/**
 * Create a configured `McpServer` exposing the 5 epistemic graph tools.
 * Never logs to stdout to preserve clean JSON-RPC stdio framing.
 */
export function createTurathMcpServer(engine: TurathGraphEngine = TurathGraphEngine.fromDataDir()): {
  server: McpServer;
  engine: TurathGraphEngine;
} {
  const server = new McpServer({
    name: 'turath-graph',
    version: '0.1.0'
  });

  server.registerTool(
    'get_book_lineage',
    {
      description:
        'Retrieve the verified Matan -> Sharh -> Hashiyah -> Taqrirat -> Nazm -> Mukhtashar lineage tree (both ancestors and descendants) for an Islamic jurisprudence book, including author death dates (death_ah), tarjih relations, and bibliographic provenance.',
      inputSchema: {
        book: z
          .string()
          .min(1)
          .describe('Book slug (e.g. "minhaj-al-talibin") or canonical URI (e.g. "turath:minhaj-al-talibin")'),
        max_depth: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .describe('Maximum traversal depth (default 10)')
      }
    },
    async ({ book, max_depth }) => {
      try {
        const result = engine.getBookLineage(book, max_depth ?? 10);
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }]
        };
      } catch (err) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: err instanceof Error ? err.message : String(err)
            }
          ]
        };
      }
    }
  );

  server.registerTool(
    'resolve_mutamad_hierarchy',
    {
      description:
        'Resolve the official tarjih and mu\'tamad authority hierarchy for a Sunni madhhab (hanafi, maliki, shafii, hanbali), including ranked book tiers, tie-breaking rules, and optional regional fatwa preference (e.g. Hijaz/Nusantara vs Egypt).',
      inputSchema: {
        madhhab: FourMadhhabSchema.describe('Target Sunni madhhab: hanafi | maliki | shafii | hanbali'),
        region: z
          .string()
          .optional()
          .describe('Optional scholarly region (e.g. "Nusantara", "Egypt", "Hijaz", "Maghrib", "South Asia")')
      }
    },
    async ({ madhhab, region }) => {
      try {
        const result = engine.resolveMutamadHierarchy(madhhab, region);
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }]
        };
      } catch (err) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: err instanceof Error ? err.message : String(err)
            }
          ]
        };
      }
    }
  );

  server.registerTool(
    'compare_madhahib',
    {
      description:
        'Compare rulings across the 4 Sunni madhahib on a specific comparative fiqh mas\'alah, cleanly separating each school\'s official mu\'tamad position from recorded qadim, marjuh, or external khilaf_ali opinions, with primary book citations and canonical dalil URIs.',
      inputSchema: {
        masalah: z
          .string()
          .min(1)
          .describe('Masalah slug (e.g. "nikah-tanpa-wali") or canonical URI (e.g. "turath:masalah:nikah-tanpa-wali")'),
        include_non_mutamad: z
          .boolean()
          .optional()
          .describe('Include recorded qadim/marjuh/khilaf_ali opinions alongside mu\'tamad (default true)')
      }
    },
    async ({ masalah, include_non_mutamad }) => {
      try {
        const result = engine.compareMadhahib(masalah, include_non_mutamad ?? true);
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }]
        };
      } catch (err) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: err instanceof Error ? err.message : String(err)
            }
          ]
        };
      }
    }
  );

  server.registerTool(
    'search_turath_graph',
    {
      description:
        'Full-text search (SQLite FTS5) over all books, authors, topics, mas\'alah, and rulings in the turath-graph knowledge base (supports Arabic, Latin transliteration, Indonesian terms, and optional type/madhhab filters).',
      inputSchema: {
        query: z.string().describe('Search text (Arabic or Latin/Indonesian)'),
        type: z
          .enum(['author', 'book', 'topic', 'masalah', 'ruling_position'])
          .optional()
          .describe('Optional node type filter'),
        madhhab: MadhhabSchema.optional().describe('Optional madhhab filter'),
        limit: z.number().int().min(1).max(50).optional().describe('Maximum hits (default 15)')
      }
    },
    async ({ query, type, madhhab, limit }) => {
      const hits = engine.search(query, {
        ...(type ? { type } : {}),
        ...(madhhab ? { madhhab } : {}),
        limit: limit ?? 15
      });
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ query, count: hits.length, hits }, null, 2)
          }
        ]
      };
    }
  );

  server.registerTool(
    'get_author_network',
    {
      description:
        'Retrieve a jurist\'s verified biographical metadata (death_ah, tabaqah, rank_in_madhhab), authored books, upstream base texts they commented on, and downstream commentators/glossators who built upon their works.',
      inputSchema: {
        author: z
          .string()
          .min(1)
          .describe('Author slug (e.g. "al-nawawi") or canonical URI (e.g. "turath:author:al-nawawi")')
      }
    },
    async ({ author }) => {
      try {
        const result = engine.getAuthorNetwork(author);
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }]
        };
      } catch (err) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: err instanceof Error ? err.message : String(err)
            }
          ]
        };
      }
    }
  );

  return { server, engine };
}

async function runStdio(): Promise<void> {
  const { server, engine } = createTurathMcpServer();
  const transport = new StdioServerTransport();

  const cleanup = () => {
    try {
      engine.close();
    } catch {
      // ignore close errors during shutdown
    }
  };

  process.once('SIGINT', cleanup);
  process.once('SIGTERM', cleanup);

  await server.connect(transport);
}

const isEntrypoint = (() => {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(process.argv[1]);
  } catch {
    return false;
  }
})();

if (isEntrypoint) {
  runStdio().catch((err) => {
    process.stderr.write(`turath-graph-mcp error: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
}
