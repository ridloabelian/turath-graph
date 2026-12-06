import { describe, expect, it } from 'vitest';
import {
  DalilUriSchema,
  EdgeSchema,
  FatwaUriSchema,
  HadithUriSchema,
  QuranUriSchema,
  ShamelaUriSchema,
  SlugSchema,
  TurathUriSchema,
  authorUri,
  bookUri,
  extractSlug,
  masalahUri,
  normalizeSearchText
} from '../src/index.js';

describe('Canonical URI & Schema Validation', () => {
  it('validates canonical turath URIs and helpers', () => {
    expect(TurathUriSchema.safeParse('turath:minhaj-al-talibin').success).toBe(true);
    expect(TurathUriSchema.safeParse('turath:minhaj-al-talibin:b1-n2').success).toBe(true);
    expect(bookUri('minhaj-al-talibin')).toBe('turath:minhaj-al-talibin');
    expect(authorUri('al-nawawi')).toBe('turath:author:al-nawawi');
    expect(masalahUri('nikah-tanpa-wali')).toBe('turath:masalah:nikah-tanpa-wali');
    expect(extractSlug('turath:minhaj-al-talibin')).toBe('minhaj-al-talibin');
    expect(extractSlug('turath:author:al-nawawi')).toBe('al-nawawi');

    expect(TurathUriSchema.safeParse('shamela:1234').success).toBe(false);
    expect(TurathUriSchema.safeParse('turath:UPPERCASE').success).toBe(false);
    expect(SlugSchema.safeParse('bad_slug').success).toBe(false);
  });

  it('validates shamela, quran, hadith, and fatwa external URIs strictly', () => {
    expect(ShamelaUriSchema.safeParse('shamela:21750').success).toBe(true);
    expect(ShamelaUriSchema.safeParse('shamela:21750:1:45').success).toBe(true);
    expect(ShamelaUriSchema.nullable().safeParse(null).success).toBe(true);
    expect(ShamelaUriSchema.safeParse('shamela:abc').success).toBe(false);

    expect(QuranUriSchema.safeParse('quran:5:6').success).toBe(true);
    expect(QuranUriSchema.safeParse('quran:114:6').success).toBe(true);
    expect(QuranUriSchema.safeParse('quran:0:1').success).toBe(false);
    expect(QuranUriSchema.safeParse('quran:115:1').success).toBe(false);

    expect(HadithUriSchema.safeParse('hadith:bukhari:756').success).toBe(true);
    expect(HadithUriSchema.safeParse('hadith:abudawud:2083').success).toBe(true);
    expect(HadithUriSchema.safeParse('hadith:bukhari:nonum').success).toBe(false);

    expect(FatwaUriSchema.safeParse('fatwa:mui:12-2024').success).toBe(true);
    expect(DalilUriSchema.safeParse('quran:2:275').success).toBe(true);
    expect(DalilUriSchema.safeParse('hadith:muslim:1587').success).toBe(true);
  });

  it('rejects malformed edges', () => {
    const res = EdgeSchema.safeParse({
      id: 'bad',
      type: 'INVENTED_RELATION',
      source: 'turath:al-umm',
      target: 'turath:al-majmu'
    });
    expect(res.success).toBe(false);
  });

  it('normalizes Arabic orthography and Latin transliteration variants deterministically', () => {
    expect(normalizeSearchText('الأُمّ')).toBe('الام');
    expect(normalizeSearchText('الإِقْناع')).toBe('الاقناع');
    expect(normalizeSearchText('تحفة المحتاج')).toBe('تحفه المحتاج');
    expect(normalizeSearchText('مختصر المزنى')).toBe('مختصر المزني');
    expect(normalizeSearchText("Imam al-Syafi'i")).toBe('imam al-shafi');
    expect(normalizeSearchText('Al-Furuʿ wa al-Tsawab')).toBe('al-furu wa al-thawab');
    expect(normalizeSearchText('al-Dzakhiirah')).toBe('al-dhakhirah');
  });
});
