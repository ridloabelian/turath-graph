import { z } from 'zod';
import { DalilUriSchema, ShamelaUriSchema, SlugSchema, TurathUriSchema } from './uris.js';

export const MadhhabSchema = z.enum(['hanafi', 'maliki', 'shafii', 'hanbali', 'comparative']);
export const FourMadhhabSchema = z.enum(['hanafi', 'maliki', 'shafii', 'hanbali']);

export const BookTypeSchema = z.enum([
  'matan',
  'sharh',
  'hashiyah',
  'taqrirat',
  'mukhtashar',
  'nazm',
  'fatwa_collection',
  'comparative_fiqh'
]);

export const EpistemicRankSchema = z.enum([
  'mutamad',
  'ashah',
  'sahih',
  'rajih',
  'qadim',
  'marjuh',
  'syadz',
  'khilaf_ali'
]);

export const AuthorRankSchema = z.enum([
  'founder',
  'mujtahid_muntasib',
  'mujtahid_madhhab',
  'mujtahid_tarjih',
  'mujtahid_fatwa',
  'muhaqqiq',
  'muhashshi',
  'contemporary_comparative'
]);

export const SourceCitationSchema = z.object({
  bib_id: SlugSchema,
  locator: z.string().min(1).optional(),
  note: z.string().min(1).optional()
});

export const BibliographyEntrySchema = z.object({
  id: SlugSchema,
  title: z.string().min(1),
  title_ar: z.string().min(1).optional(),
  author: z.string().min(1),
  category: z.enum([
    'madkhal',
    'tabaqat',
    'tarjih_manual',
    'comparative_fiqh',
    'biographical_dictionary',
    'curriculum_study'
  ]),
  notes: z.string().min(1)
});

export const AuthorNodeSchema = z.object({
  uri: TurathUriSchema,
  type: z.literal('author'),
  slug: SlugSchema,
  name: z.string().min(1),
  name_ar: z.string().min(1),
  full_name: z.string().min(1),
  death_ah: z.number().int().positive(),
  death_ah_note: z.string().min(1).optional(),
  century_ah: z.number().int().min(1).max(15),
  madhhab: MadhhabSchema,
  tabaqah: z.string().min(1),
  rank_in_madhhab: AuthorRankSchema,
  region: z.string().min(1),
  verified_summary: z.string().min(1),
  sources: z.array(SourceCitationSchema).min(1)
});

export const BookNodeSchema = z.object({
  uri: TurathUriSchema,
  type: z.literal('book'),
  slug: SlugSchema,
  title: z.string().min(1),
  title_ar: z.string().min(1),
  alternate_titles: z.array(z.string().min(1)).default([]),
  book_type: BookTypeSchema,
  madhhab: MadhhabSchema,
  is_comparative: z.boolean().default(false),
  author_uris: z.array(TurathUriSchema).min(1),
  century_ah: z.number().int().min(1).max(15),
  tarjih_tier: z.number().int().min(1).max(6).optional(),
  external_uris: z.object({
    shamela: ShamelaUriSchema.nullable(),
    openiti: z.string().min(1).nullable()
  }),
  verified_summary: z.string().min(1),
  sources: z.array(SourceCitationSchema).min(1)
});

export const TopicNodeSchema = z.object({
  uri: TurathUriSchema,
  type: z.literal('topic'),
  slug: SlugSchema,
  name: z.string().min(1),
  name_ar: z.string().min(1),
  name_id: z.string().min(1),
  order: z.number().int().positive(),
  description: z.string().min(1)
});

export const MasalahNodeSchema = z.object({
  uri: TurathUriSchema,
  type: z.literal('masalah'),
  slug: SlugSchema,
  topic_uri: TurathUriSchema,
  title: z.string().min(1),
  title_ar: z.string().min(1),
  title_id: z.string().min(1),
  question: z.string().min(1),
  question_id: z.string().min(1),
  dalil_uris: z.array(DalilUriSchema).default([]),
  consensus_note: z.string().min(1),
  sources: z.array(SourceCitationSchema).min(1)
});

export const RulingPositionNodeSchema = z.object({
  uri: TurathUriSchema,
  type: z.literal('ruling_position'),
  slug: SlugSchema,
  masalah_uri: TurathUriSchema,
  madhhab: FourMadhhabSchema,
  epistemic_rank: EpistemicRankSchema,
  madhhab_term: z.string().min(1),
  summary: z.string().min(1),
  summary_id: z.string().min(1),
  conditions: z.array(z.string().min(1)).default([]),
  primary_book_uris: z.array(TurathUriSchema).min(1),
  dalil_uris: z.array(DalilUriSchema).default([]),
  notes: z.string().min(1).optional(),
  sources: z.array(SourceCitationSchema).min(1)
});

export const TarjihTierSchema = z.object({
  rank: z.number().int().positive(),
  label: z.string().min(1),
  label_ar: z.string().min(1),
  description: z.string().min(1),
  key_book_uris: z.array(TurathUriSchema).min(1)
});

export const RegionalConventionSchema = z.object({
  region: z.string().min(1),
  preferred_authority: z.string().min(1),
  preferred_book_uris: z.array(TurathUriSchema).min(1),
  note: z.string().min(1)
});

export const TarjihHierarchySchema = z.object({
  madhhab: FourMadhhabSchema,
  title: z.string().min(1),
  summary: z.string().min(1),
  tiers: z.array(TarjihTierSchema).min(3),
  regional_conventions: z.array(RegionalConventionSchema).default([]),
  tie_breaking_rules: z.array(z.string().min(1)).min(1),
  sources: z.array(SourceCitationSchema).min(1)
});

export type Madhhab = z.infer<typeof MadhhabSchema>;
export type FourMadhhab = z.infer<typeof FourMadhhabSchema>;
export type BookType = z.infer<typeof BookTypeSchema>;
export type EpistemicRank = z.infer<typeof EpistemicRankSchema>;
export type AuthorRank = z.infer<typeof AuthorRankSchema>;
export type SourceCitation = z.infer<typeof SourceCitationSchema>;
export type BibliographyEntry = z.infer<typeof BibliographyEntrySchema>;
export type AuthorNode = z.infer<typeof AuthorNodeSchema>;
export type BookNode = z.infer<typeof BookNodeSchema>;
export type TopicNode = z.infer<typeof TopicNodeSchema>;
export type MasalahNode = z.infer<typeof MasalahNodeSchema>;
export type RulingPositionNode = z.infer<typeof RulingPositionNodeSchema>;
export type TarjihTier = z.infer<typeof TarjihTierSchema>;
export type RegionalConvention = z.infer<typeof RegionalConventionSchema>;
export type TarjihHierarchy = z.infer<typeof TarjihHierarchySchema>;

export type AnyGraphNode =
  | AuthorNode
  | BookNode
  | TopicNode
  | MasalahNode
  | RulingPositionNode;
