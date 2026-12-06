#!/usr/bin/env node
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { TurathGraphEngine } from './engine/query.js';
import { FourMadhhabSchema, MadhhabSchema } from './schema/graph.js';
import { TURATH_GRAPH_VERSION } from './version.js';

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
    version: TURATH_GRAPH_VERSION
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

  server.registerTool(
    'find_lineage_path',
    {
      description:
        'Find the shortest lineage/tarjih connection path between two Islamic jurisprudence books and compute shared upstream ancestor matans.',
      inputSchema: {
        from_book: z
          .string()
          .min(1)
          .describe('Starting book slug or URI (e.g. "tuhfat-al-muhtaj")'),
        to_book: z
          .string()
          .min(1)
          .describe('Target book slug or URI (e.g. "nihayat-al-muhtaj" or "al-umm")')
      }
    },
    async ({ from_book, to_book }) => {
      try {
        const result = engine.findLineagePath(from_book, to_book);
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
    'check_book_authority',
    {
      description:
        'Evaluate a book\'s epistemic tarjih authority rank within its madhhab, regional fatwa preference (e.g. Nusantara vs Egypt), supersession relations, and root matan origins.',
      inputSchema: {
        book: z
          .string()
          .min(1)
          .describe('Book slug or canonical URI (e.g. "tuhfat-al-muhtaj")'),
        region: z
          .string()
          .optional()
          .describe('Optional scholarly region (e.g. "Nusantara", "Egypt", "Hijaz", "Maghrib", "South Asia")')
      }
    },
    async ({ book, region }) => {
      try {
        const result = engine.checkBookAuthority(book, region);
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

  server.registerResource(
    'dataset-stats',
    'turath://stats',
    {
      title: 'Dataset Statistics',
      description: 'Live verified counts and coverage breakdown of the turath-graph knowledge base.',
      mimeType: 'application/json'
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(engine.getStats(), null, 2)
        }
      ]
    })
  );

  server.registerResource(
    'masalah-index',
    'turath://masalah',
    {
      title: "Comparative Mas'alah Index",
      description: "Complete index of fiqh topics (bab) and comparative mas'alah entries.",
      mimeType: 'application/json'
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(
            {
              topics: engine.listTopics(),
              masalah: engine.listMasalah()
            },
            null,
            2
          )
        }
      ]
    })
  );

  server.registerResource(
    'tarjih-hierarchy',
    new ResourceTemplate('turath://tarjih/{madhhab}', {
      list: async () => ({
        resources: (['hanafi', 'maliki', 'shafii', 'hanbali'] as const).map((m) => ({
          uri: `turath://tarjih/${m}`,
          name: `Tarjih Hierarchy (${m})`,
          mimeType: 'application/json'
        }))
      }),
      complete: {
        madhhab: () => ['hanafi', 'maliki', 'shafii', 'hanbali']
      }
    }),
    {
      title: 'Madhhab Tarjih Hierarchy',
      description: "Official tarjih and mu'tamad book authority hierarchy for a Sunni madhhab.",
      mimeType: 'application/json'
    },
    async (uri, variables) => {
      const rawMadhhab = Array.isArray(variables['madhhab'])
        ? variables['madhhab'][0]
        : variables['madhhab'];
      const parsed = FourMadhhabSchema.safeParse(rawMadhhab?.toLowerCase());
      if (!parsed.success) {
        throw new Error(`Invalid madhhab '${String(rawMadhhab)}'. Expected hanafi | maliki | shafii | hanbali`);
      }
      const res = engine.resolveMutamadHierarchy(parsed.data);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(res, null, 2)
          }
        ]
      };
    }
  );

  server.registerPrompt(
    'comparative_fiqh_brief',
    {
      title: 'Comparative Fiqh Brief',
      description:
        "Generate a structured four-madhhab comparative fiqh brief separating official mu'tamad rulings from qadim/marjuh/khilaf_ali positions.",
      argsSchema: {
        masalah: z
          .string()
          .min(1)
          .describe("Mas'alah slug or canonical URI (e.g. 'wakaf-uang-tunai')"),
        region: z
          .string()
          .optional()
          .describe('Optional scholarly region to highlight regional mufti preferences')
      }
    },
    async ({ masalah, region }) => {
      const comparison = engine.compareMadhahib(masalah, true);
      const regionalHints = region
        ? (['hanafi', 'maliki', 'shafii', 'hanbali'] as const)
            .map((m) => {
              const res = engine.resolveMutamadHierarchy(m, region);
              return res.matched_regional_convention
                ? { madhhab: m, convention: res.matched_regional_convention }
                : null;
            })
            .filter((x) => x !== null)
        : [];

      const text = [
        `Prepare an accurate comparative fiqh brief for "${comparison.masalah.title}" (${comparison.masalah.title_ar}) strictly grounded in the verified turath-graph JSON below.`,
        'Requirements:',
        "1. Distinguish each school's official mu'tamad position from any recorded qadim, marjuh, or khilaf_ali opinions.",
        '2. Cite exact primary books, canonical dalil URIs, and bibliography sources present in the payload without inventing Shamela IDs or quotes.',
        region
          ? `3. Explicitly note applicable regional fatwa conventions for "${region}".`
          : '3. Summarize the core axis of disagreement clearly.',
        '',
        'Verified JSON Payload:',
        JSON.stringify({ comparison, regional_conventions: regionalHints }, null, 2)
      ].join('\n');

      return {
        description: `Comparative fiqh brief prompt for ${comparison.masalah.slug}`,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text
            }
          }
        ]
      };
    }
  );

  server.registerPrompt(
    'kitab_lineage_study_guide',
    {
      title: 'Kitab Lineage Study Guide',
      description:
        'Generate a pedagogical study roadmap tracing a classical kitab from its root matan through sharh, hashiyah, and tarjih authority.',
      argsSchema: {
        book: z
          .string()
          .min(1)
          .describe('Book slug or canonical URI (e.g. "minhaj-al-talibin")')
      }
    },
    async ({ book }) => {
      const lineage = engine.getBookLineage(book);
      const authority = engine.checkBookAuthority(book);

      const text = [
        `Build a scholarly lineage and curriculum study guide for "${lineage.book.title}" (${lineage.book.title_ar}) strictly from the verified turath-graph JSON below.`,
        'Requirements:',
        '1. Trace upstream base texts (matan/mukhtashar) to downstream commentaries, glosses, and taqrirat with Hijri author death dates.',
        '2. Explain the text\'s tarjih authority tier, regional conventions, and any SUPERSEDES_IN_TARJIH rules.',
        '3. Do not invent external Shamela/OpenITI identifiers (preserve null where unverified).',
        '',
        'Verified JSON Payload:',
        JSON.stringify({ lineage, authority }, null, 2)
      ].join('\n');

      return {
        description: `Lineage study guide prompt for ${lineage.book.slug}`,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text
            }
          }
        ]
      };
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
