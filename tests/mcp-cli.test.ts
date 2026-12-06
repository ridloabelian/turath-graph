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

    const pathRes = await runCli(['path', 'tuhfat-al-muhtaj', 'nihayat-al-muhtaj', '--json']);
    const pathJson = JSON.parse(pathRes.stdout) as {
      connected: boolean;
      distance: number;
      common_ancestors: Array<{ book: { slug: string } }>;
    };
    expect(pathJson.connected).toBe(true);
    expect(pathJson.distance).toBe(2);
    expect(pathJson.common_ancestors[0]?.book.slug).toBe('minhaj-al-talibin');

    const authRes = await runCli(['authority', 'tuhfat-al-muhtaj', '--region', 'Nusantara', '--json']);
    const authJson = JSON.parse(authRes.stdout) as {
      is_preferred_in_matched_region: boolean;
      matching_tiers: Array<{ rank: number }>;
    };
    expect(authJson.is_preferred_in_matched_region).toBe(true);
    expect(authJson.matching_tiers.some((t) => t.rank === 3)).toBe(true);

    const verRes = await runCli(['--version']);
    expect(verRes.stdout.trim()).toBe('0.2.0');
  });

  it('exposes all 7 MCP tools, 3 resources, and 2 prompts over stdio cleanly', async () => {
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
        'check_book_authority',
        'compare_madhahib',
        'find_lineage_path',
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

      // New v0.2.0 MCP tools
      const pathCall = await client.callTool({
        name: 'find_lineage_path',
        arguments: { from_book: 'tuhfat-al-muhtaj', to_book: 'nihayat-al-muhtaj' }
      });
      const pathText = (pathCall.content as Array<{ type: string; text: string }>)[0]?.text ?? '';
      const pathData = JSON.parse(pathText) as { connected: boolean; distance: number };
      expect(pathData.connected).toBe(true);
      expect(pathData.distance).toBe(2);

      const authCall = await client.callTool({
        name: 'check_book_authority',
        arguments: { book: 'tuhfat-al-muhtaj', region: 'Nusantara' }
      });
      const authText = (authCall.content as Array<{ type: string; text: string }>)[0]?.text ?? '';
      const authData = JSON.parse(authText) as { is_preferred_in_matched_region: boolean };
      expect(authData.is_preferred_in_matched_region).toBe(true);

      // MCP Resources
      const { resources } = await client.listResources();
      const resourceUris = resources.map((r) => r.uri);
      expect(resourceUris).toEqual(
        expect.arrayContaining(['turath://stats', 'turath://masalah', 'turath://tarjih/shafii'])
      );

      const { resourceTemplates } = await client.listResourceTemplates();
      expect(resourceTemplates.some((rt) => rt.uriTemplate === 'turath://tarjih/{madhhab}')).toBe(true);

      const statsRes = await client.readResource({ uri: 'turath://stats' });
      const statsJson = JSON.parse((statsRes.contents[0] as { text: string }).text) as { books: number };
      expect(statsJson.books).toBeGreaterThanOrEqual(120);

      const masalahRes = await client.readResource({ uri: 'turath://masalah' });
      const masalahJson = JSON.parse((masalahRes.contents[0] as { text: string }).text) as {
        topics: unknown[];
        masalah: unknown[];
      };
      expect(masalahJson.topics.length).toBeGreaterThanOrEqual(9);
      expect(masalahJson.masalah.length).toBeGreaterThanOrEqual(26);

      const tarjihRes = await client.readResource({ uri: 'turath://tarjih/shafii' });
      expect((tarjihRes.contents[0] as { text: string }).text).toContain('Ibn Hajar');

      // MCP Prompts
      const { prompts } = await client.listPrompts();
      expect(prompts.map((p) => p.name).sort()).toEqual([
        'comparative_fiqh_brief',
        'kitab_lineage_study_guide'
      ]);

      const briefPrompt = await client.getPrompt({
        name: 'comparative_fiqh_brief',
        arguments: { masalah: 'wakaf-uang-tunai', region: 'Nusantara' }
      });
      const briefText = (briefPrompt.messages[0]?.content as { text: string }).text;
      expect(briefText).toContain('wakaf-uang-tunai');

      const studyPrompt = await client.getPrompt({
        name: 'kitab_lineage_study_guide',
        arguments: { book: 'minhaj-al-talibin' }
      });
      const studyText = (studyPrompt.messages[0]?.content as { text: string }).text;
      expect(studyText).toContain('Minhaj al-Thalibin');
    } finally {
      await client.close();
    }
  });
});
