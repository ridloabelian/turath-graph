import { z } from 'zod';

/**
 * Canonical lowercase hyphenated slug used for books, authors, topics, and mas'alah.
 */
export const SlugSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase alphanumeric with single hyphens');

/**
 * Canonical turath URI:
 * - Books: `turath:<book_slug>`
 * - Typed entities / subnodes: `turath:<kind_or_book_slug>:<node_id>`
 */
export const TurathUriSchema = z
  .string()
  .regex(/^turath:[a-z0-9-]+(?::[a-z0-9-]+)?$/, 'Invalid canonical turath URI');

/**
 * Verified Shamela URI (`shamela:<book_id>` or `shamela:<book_id>:<vol>:<page>`).
 * Strictly `null` on Book nodes unless the Shamela book ID has been live-verified.
 */
export const ShamelaUriSchema = z
  .string()
  .regex(/^shamela:\d+(?::\d+:\d+)?$/, 'Invalid shamela URI (expected shamela:<id> or shamela:<id>:<vol>:<page>)');

/**
 * Canonical Qur'an reference URI (`quran:<surah>:<ayah>`, surah 1..114).
 */
export const QuranUriSchema = z
  .string()
  .regex(/^quran:(?:[1-9]|[1-9]\d|10\d|11[0-4]):[1-9]\d{0,2}$/, 'Invalid quran URI (expected quran:<1..114>:<ayah>)');

/**
 * Canonical Hadith reference URI (`hadith:<collection>:<number>`).
 */
export const HadithUriSchema = z
  .string()
  .regex(/^hadith:[a-z0-9_-]+:[0-9]+[a-z]?$/, 'Invalid hadith URI (expected hadith:<collection>:<number>)');

/**
 * Canonical Fatwa reference URI (`fatwa:<authority>:<id>`).
 */
export const FatwaUriSchema = z
  .string()
  .regex(/^fatwa:[a-z0-9_-]+:[a-z0-9_.-]+$/, 'Invalid fatwa URI (expected fatwa:<authority>:<id>)');

/**
 * Union of canonical textual/legal dalil URIs.
 */
export const DalilUriSchema = z.union([QuranUriSchema, HadithUriSchema, FatwaUriSchema]);

export type Slug = z.infer<typeof SlugSchema>;
export type TurathUri = z.infer<typeof TurathUriSchema>;
export type ShamelaUri = z.infer<typeof ShamelaUriSchema>;
export type QuranUri = z.infer<typeof QuranUriSchema>;
export type HadithUri = z.infer<typeof HadithUriSchema>;
export type FatwaUri = z.infer<typeof FatwaUriSchema>;
export type DalilUri = z.infer<typeof DalilUriSchema>;

/** Construct canonical Book URI: `turath:<book_slug>`. */
export function bookUri(slug: string): TurathUri {
  const parsed = SlugSchema.parse(slug);
  return `turath:${parsed}`;
}

/** Construct canonical Author URI: `turath:author:<slug>`. */
export function authorUri(slug: string): TurathUri {
  const parsed = SlugSchema.parse(slug);
  return `turath:author:${parsed}`;
}

/** Construct canonical Topic URI: `turath:topic:<slug>`. */
export function topicUri(slug: string): TurathUri {
  const parsed = SlugSchema.parse(slug);
  return `turath:topic:${parsed}`;
}

/** Construct canonical Masalah URI: `turath:masalah:<slug>`. */
export function masalahUri(slug: string): TurathUri {
  const parsed = SlugSchema.parse(slug);
  return `turath:masalah:${parsed}`;
}

/** Construct canonical RulingPosition URI: `turath:ruling:<slug>`. */
export function rulingUri(slug: string): TurathUri {
  const parsed = SlugSchema.parse(slug);
  return `turath:ruling:${parsed}`;
}

/**
 * Extract the trailing slug from any canonical `turath:` URI.
 * For `turath:<book_slug>` returns `<book_slug>`.
 * For `turath:<kind>:<slug>` returns `<slug>`.
 */
export function extractSlug(uri: string): string {
  const parsed = TurathUriSchema.parse(uri);
  const parts = parsed.split(':');
  return parts[parts.length - 1] ?? parsed;
}
