import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { describe, expect, it } from 'vitest';

const execFileAsync = promisify(execFile);
const ROOT_DIR = path.resolve(process.cwd());
const TSX_CLI = path.join(ROOT_DIR, 'node_modules', 'tsx', 'dist', 'cli.mjs');

async function runCli(args: string[]): Promise<{ stdout: string; stderr: string }> {
  return execFileAsync(process.execPath, [TSX_CLI, 'src/cli.ts', ...args], {
    cwd: ROOT_DIR,
    env: process.env
  });
}

describe('CLI & MCP Server End-to-End', () => {
  it('runs core CLI commands cleanly and returns structured JSON', async () => {
    const valRes = await runCli(['validate', '--json']);
    const valJson = JSON.parse(valRes.stdout) as { valid: boolean; stats: { books: number } };
    expect(valJson.valid).toBe(true);
    expect(valJson.stats.books).toBeGreaterThanOrEqual(60);

    const linRes = await runCli(['lineage', 'minhaj-al-talibin', '--json']);
    const linJson = JSON.parse(linRes.stdout) as {
      book: { slug: string };
      ancestors: unknown[];
      descendants: unknown[];
    };
    expect(linJson.book.slug).toBe('minhaj-al-talibin');
    expect(linJson.ancestors.length).toBeGreaterThan(0);
    expect(linJson.descendants.length).toBeGreaterThan(0);

    const tarjihRes = await runCli(['tarjih', 'shafii', '--region', 'Nusantara', '--json']);
    const tarjihJson = JSON.parse(tarjihRes.stdout) as {
      matched_regional_convention: { preferred_authority: string } | null;
    };
    expect(tarjihJson.matched_regional_convention?.preferred_authority).toContain('Ibn Hajar');

    const cmpRes = await runCli(['compare', 'nikah-tanpa-wali', '--json']);
    const cmpJson = JSON.parse(cmpRes.stdout) as {
      madhahib: { hanafi: { mutamad: unknown[] }; shafii: { mutamad: unknown[] } };
    };
    expect(cmpJson.madhahib.hanafi.mutamad.length).toBe(1);
    expect(cmpJson.madhahib.shafii.mutamad.length).toBe(1);

    const searchRes = await runCli(['search', 'Ibn Hajar', '--json']);
    const searchHits = JSON.parse(searchRes.stdout) as Array<{ slug: string }>;
    expect(searchHits.some((h) => h.slug === 'ibn-hajar-al-haytami')).toBe(true);
  });

  it('exposes all 5 MCP tools over stdio and executes them cleanly', async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [TSX_CLI, 'src/mcp.ts'],
      cwd: ROOT_DIR,
      stderr: 'pipe'
    });
    const client = new Client({ name: 'turath-test-client', version: '0.1.0' });

    try {
      await client.connect(transport);
      const { tools } = await client.listTools();
      const toolNames = tools.map((t) => t.name).sort();
      expect(toolNames).toEqual([
        'compare_madhahib',
        'get_author_network',
        'get_book_lineage',
        'resolve_mutamad_hierarchy',
        'search_turath_graph'
      ]);

      const lineageCall = await client.callTool({
        name: 'get_book_lineage',
        arguments: { book: 'radd-al-muhtar' }
      });
      const lineageText = (lineageCall.content as Array<{ type: string; text: string }>)[0]?.text ?? '';
      const lineageData = JSON.parse(lineageText) as {
        book: { slug: string };
        descendants: Array<{ book: { slug: string } }>;
      };
      expect(lineageData.book.slug).toBe('radd-al-muhtar');
      expect(lineageData.descendants.some((d) => d.book.slug === 'taqrirat-al-rafii')).toBe(true);

      const tarjihCall = await client.callTool({
        name: 'resolve_mutamad_hierarchy',
        arguments: { madhhab: 'hanbali' }
      });
      const tarjihText = (tarjihCall.content as Array<{ type: string; text: string }>)[0]?.text ?? '';
      expect(tarjihText).toContain('Muntaha al-Iradat');

      const cmpCall = await client.callTool({
        name: 'compare_madhahib',
        arguments: { masalah: 'talak-tiga-sekaligus' }
      });
      const cmpText = (cmpCall.content as Array<{ type: string; text: string }>)[0]?.text ?? '';
      expect(cmpText).toContain('khilaf_ali');

      const searchCall = await client.callTool({
        name: 'search_turath_graph',
        arguments: { query: 'al-Dasuqi', madhhab: 'maliki' }
      });
      const searchText = (searchCall.content as Array<{ type: string; text: string }>)[0]?.text ?? '';
      expect(searchText).toContain('al-dasuqi');

      const authorCall = await client.callTool({
        name: 'get_author_network',
        arguments: { author: 'al-nawawi' }
      });
      const authorText = (authorCall.content as Array<{ type: string; text: string }>)[0]?.text ?? '';
      expect(authorText).toContain('Minhaj al-Thalibin');

      // Unknown slug returns graceful MCP tool error
      const missingCall = await client.callTool({
        name: 'get_book_lineage',
        arguments: { book: 'nonexistent-kitab' }
      });
      expect(missingCall.isError).toBe(true);
    } finally {
      await client.close();
    }
  });
});
