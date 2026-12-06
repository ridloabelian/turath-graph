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

  it('normalizes Arabic orthographic variants and Latin transliterations in FTS5 search', () => {
    expect(engine.search('الام').some((h) => h.slug === 'al-umm')).toBe(true);
    expect(engine.search('الاقناع').some((h) => h.slug === 'al-iqna-sharbini')).toBe(true);
    expect(engine.search('تحفه المحتاج').some((h) => h.slug === 'tuhfat-al-muhtaj')).toBe(true);
    expect(engine.search('مختصر المزنى').some((h) => h.slug === 'mukhtashar-al-muzani')).toBe(true);

    expect(engine.search('syafii').some((h) => h.slug === 'al-shafii')).toBe(true);
    expect(engine.search('hasyiyah bajuri').some((h) => h.slug === 'hashiyat-al-bajuri')).toBe(true);
  });

  it('finds shortest lineage paths and common ancestors between books', () => {
    const chain = engine.findLineagePath('tuhfat-al-muhtaj', 'al-umm');
    expect(chain.connected).toBe(true);
    expect(chain.distance).toBeGreaterThanOrEqual(5);
    expect(chain.steps.some((s) => s.to_book.slug === 'mukhtashar-al-muzani')).toBe(true);

    const throughMinhaj = engine.findLineagePath('hashiyat-al-syarwani', 'al-muharrar');
    expect(throughMinhaj.connected).toBe(true);
    expect(throughMinhaj.steps.some((s) => s.to_book.slug === 'minhaj-al-talibin')).toBe(true);

    const siblings = engine.findLineagePath('tuhfat-al-muhtaj', 'nihayat-al-muhtaj');
    expect(siblings.connected).toBe(true);
    expect(siblings.distance).toBe(2);
    expect(siblings.common_ancestors[0]?.book.slug).toBe('minhaj-al-talibin');

    const disconnected = engine.findLineagePath('tuhfat-al-muhtaj', 'radd-al-muhtar');
    expect(disconnected.connected).toBe(false);
    expect(disconnected.distance).toBeNull();
    expect(disconnected.steps).toEqual([]);
  });

  it('evaluates book authority tiers and regional preferences accurately', () => {
    const tuhfahNusantara = engine.checkBookAuthority('tuhfat-al-muhtaj', 'Nusantara');
    expect(tuhfahNusantara.matching_tiers.some((t) => t.rank === 3)).toBe(true);
    expect(tuhfahNusantara.is_preferred_in_matched_region).toBe(true);
    expect(tuhfahNusantara.lineage_root_matans.some((m) => m.slug === 'al-umm')).toBe(true);

    const tuhfahEgypt = engine.checkBookAuthority('tuhfat-al-muhtaj', 'Egypt');
    expect(tuhfahEgypt.matched_regional_convention?.preferred_authority).toContain('al-Ramli');
    expect(tuhfahEgypt.is_preferred_in_matched_region).toBe(false);

    const muntaha = engine.checkBookAuthority('muntaha-al-iradat');
    expect(muntaha.matching_tiers.some((t) => t.rank === 1)).toBe(true);
    expect(muntaha.supersedes.some((s) => s.target_book.slug === 'al-iqna-hajjawi')).toBe(true);
  });

  it('compares newly added comparative fiqh mas\'alah across all 4 madhahib', () => {
    for (const slug of [
      'wakaf-uang-tunai',
      'hukum-umrah',
      'waris-kakek-bersama-saudara',
      'air-mustamal-untuk-bersuci'
    ]) {
      const cmp = engine.compareMadhahib(slug);
      for (const m of ['hanafi', 'maliki', 'shafii', 'hanbali'] as const) {
        expect(cmp.madhahib[m].mutamad.length).toBeGreaterThanOrEqual(1);
      }
    }

    const wakaf = engine.compareMadhahib('wakaf-uang-tunai');
    expect(wakaf.madhahib.hanafi.secondary.some((r) => r.ruling.epistemic_rank === 'marjuh')).toBe(true);
    expect(wakaf.madhahib.hanbali.secondary.some((r) => r.ruling.epistemic_rank === 'khilaf_ali')).toBe(true);

    const mustamal = engine.compareMadhahib('air-mustamal-untuk-bersuci');
    expect(mustamal.madhahib.shafii.secondary.some((r) => r.ruling.epistemic_rank === 'qadim')).toBe(true);
  });
});
