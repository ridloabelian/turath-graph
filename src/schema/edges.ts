import { z } from 'zod';
import { DalilUriSchema, SlugSchema, TurathUriSchema } from './uris.js';
import { SourceCitationSchema } from './nodes.js';

export const EdgeTypeSchema = z.enum([
  'AUTHORED_BY',
  'SHARH_OF',
  'HASHIYAH_OF',
  'TAQRIRAT_OF',
  'MUKHTASHAR_OF',
  'NAZM_OF',
  'DEPENDS_ON',
  'SUPERSEDES_IN_TARJIH',
  'ADDRESSES_MASALAH',
  'CITES_DALIL'
]);

export const LineageEdgeTypes = [
  'SHARH_OF',
  'HASHIYAH_OF',
  'TAQRIRAT_OF',
  'MUKHTASHAR_OF',
  'NAZM_OF',
  'DEPENDS_ON'
] as const;

export const DagEdgeTypes = [
  ...LineageEdgeTypes,
  'SUPERSEDES_IN_TARJIH'
] as const;

export const ChronologicalExceptionSchema = z.object({
  reason: z.string().min(1),
  source_bib_id: SlugSchema
});

export const EdgeSchema = z.object({
  id: z.string().min(1),
  type: EdgeTypeSchema,
  source: TurathUriSchema,
  target: z.union([TurathUriSchema, DalilUriSchema]),
  note: z.string().min(1).optional(),
  chronological_exception: ChronologicalExceptionSchema.optional(),
  sources: z.array(SourceCitationSchema).default([])
});

export type EdgeType = z.infer<typeof EdgeTypeSchema>;
export type ChronologicalException = z.infer<typeof ChronologicalExceptionSchema>;
export type GraphEdge = z.infer<typeof EdgeSchema>;
