/**
 * Pure, browser-safe search normalization for Arabic script and Latin transliteration.
 * Zero Node.js built-ins so both SQLite FTS5 indexing and the Vite Web Explorer share identical rules.
 */
export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    // Strip Arabic diacritics (harakat/tanwin/shaddah/superscript alif) and tatweel
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    // Normalize Arabic orthographic variants
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    // Strip apostrophes, ayn, and hamza transliteration punctuation
    .replace(/['’‘`ʿʾ]/g, '')
    // Fold common Indonesian/English transliteration digraphs and doubled vowels
    .replace(/sy/g, 'sh')
    .replace(/ts/g, 'th')
    .replace(/dz/g, 'dh')
    .replace(/aa/g, 'a')
    .replace(/ii/g, 'i')
    .replace(/uu/g, 'u')
    .replace(/\s+/g, ' ')
    .trim();
}
