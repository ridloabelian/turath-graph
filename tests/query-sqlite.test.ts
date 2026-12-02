import { afterAll, describe, expect, it } from 'vitest';
import { TurathGraphEngine, type LineageTreeNode } from '../src/engine/query.js';

function flattenSlugs(nodes: LineageTreeNode[]): string[] {
  const out: string[] = [];
  for (const n of nodes) {
    out.push(n.book.slug);
    out.push(...flattenSlugs(n.children));
  }
  return out;
}

describe('TurathGraphEngine & SQLite FTS5 Queries', () => {
  const engine = TurathGraphEngine.fromDataDir();

  afterAll(() => {
    engine.close();
  });

  it('resolves complete Shafi\'i ancestors and descendants for Minhaj al-Thalibin', () => {
    const res = engine.getBookLineage('minhaj-al-talibin');
    expect(res.book.title).toContain('Minhaj al-Thalibin');
    const ancestors = flattenSlugs(res.ancestors);
    const descendants = flattenSlugs(res.descendants);

    expect(ancestors).toEqual(
      expect.arrayContaining(['al-muharrar', 'al-wajiz', 'al-wasith', 'al-basith', 'nihayat-al-mathlab', 'mukhtashar-al-muzani', 'al-umm'])
    );
    expect(descendants).toEqual(
      expect.arrayContaining([
        'tuhfat-al-muhtaj',
        'nihayat-al-muhtaj',
        'mughni-al-muhtaj',
        'hashiyat-al-syarwani',
        'hashiyat-al-syabramallisi',
        'fath-al-muin',
        'ianat-al-talibin'
      ])
    );
  });

  it('resolves Matan Abi Syuja\' lineage through Fath al-Qarib, al-Bajuri, Kifayat al-Akhyar, and al-Iqna\'', () => {
    const res = engine.getBookLineage('matan-abi-syuja');
    const descendants = flattenSlugs(res.descendants);
    expect(descendants).toEqual(
      expect.arrayContaining([
        'fath-al-qarib',
        'hashiyat-al-bajuri',
        'kifayat-al-akhyar',
        'al-iqna-sharbini',
        'hashiyat-al-bujairimi-ala-al-iqna'
      ])
    );
  });

  it('resolves tarjih hierarchies for all 4 madhahib including regional Shafi\'i guidance', () => {
    for (const m of ['hanafi', 'maliki', 'shafii', 'hanbali'] as const) {
      const res = engine.resolveMutamadHierarchy(m);
      expect(res.tiers.length).toBeGreaterThanOrEqual(4);
      expect(res.sources.length).toBeGreaterThanOrEqual(1);
    }

    const nusantara = engine.resolveMutamadHierarchy('shafii', 'Nusantara');
    expect(nusantara.matched_regional_convention?.preferred_authority).toContain('Ibn Hajar');

    const egypt = engine.resolveMutamadHierarchy('shafii', 'Egypt');
    expect(egypt.matched_regional_convention?.preferred_authority).toContain('al-Ramli');
  });

  it('compares madhahib and isolates mu\'tamad vs qadim / marjuh / khilaf_ali', () => {
    const fatihah = engine.compareMadhahib('bacaan-alfatihah-makmum');
    expect(fatihah.madhahib.shafii.mutamad).toHaveLength(1);
    expect(fatihah.madhahib.shafii.secondary).toHaveLength(1);
    expect(fatihah.madhahib.shafii.secondary[0]?.ruling.epistemic_rank).toBe('qadim');

    const talak = engine.compareMadhahib('talak-tiga-sekaligus');
    for (const m of ['hanafi', 'maliki', 'shafii', 'hanbali'] as const) {
      expect(talak.madhahib[m].mutamad).toHaveLength(1);
    }
    expect(talak.madhahib.hanbali.secondary).toHaveLength(1);
    expect(talak.madhahib.hanbali.secondary[0]?.ruling.epistemic_rank).toBe('khilaf_ali');
  });

  it('handles SQLite FTS5 searches across Arabic, hyphenated Latin, and apostrophes safely', () => {
    const arabicHits = engine.search('تحفة المحتاج');
    expect(arabicHits.some((h) => h.slug === 'tuhfat-al-muhtaj')).toBe(true);

    const hyphenHits = engine.search('al-Nawawi');
    expect(hyphenHits.some((h) => h.slug === 'al-nawawi')).toBe(true);

    const apostropheHits = engine.search("Abi Syuja'");
    expect(apostropheHits.some((h) => h.slug === 'matan-abi-syuja')).toBe(true);

    const filteredHits = engine.search('Radd', { type: 'book', madhhab: 'hanafi' });
    expect(filteredHits[0]?.slug).toBe('radd-al-muhtar');
  });

  it('retrieves author publication and commentary networks', () => {
    const nawawi = engine.getAuthorNetwork('al-nawawi');
    expect(nawawi.authored_books.length).toBe(3);
    const minhaj = nawawi.authored_books.find((b) => b.slug === 'minhaj-al-talibin');
    expect(minhaj?.commented_by.length).toBeGreaterThanOrEqual(5);

    const qudamah = engine.getAuthorNetwork('ibn-qudamah');
    expect(qudamah.authored_books.length).toBe(4);
  });
});
