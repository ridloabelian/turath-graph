import { z } from 'zod';
import { EdgeSchema } from './edges.js';
import {
  AuthorNodeSchema,
  BibliographyEntrySchema,
  BookNodeSchema,
  MasalahNodeSchema,
  RulingPositionNodeSchema,
  TarjihHierarchySchema,
  TopicNodeSchema
} from './nodes.js';

export const DatasetMetadataSchema = z.object({
  version: z.string().min(1),
  license_code: z.string().min(1),
  license_data: z.string().min(1),
  generated_note: z.string().min(1)
});

export const TurathDatasetSchema = z.object({
  metadata: DatasetMetadataSchema,
  bibliography: z.array(BibliographyEntrySchema).min(1),
  authors: z.array(AuthorNodeSchema).min(1),
  books: z.array(BookNodeSchema).min(1),
  topics: z.array(TopicNodeSchema).min(1),
  masalah: z.array(MasalahNodeSchema).min(1),
  rulings: z.array(RulingPositionNodeSchema).min(1),
  tarjih_hierarchies: z.array(TarjihHierarchySchema).length(4),
  edges: z.array(EdgeSchema).min(1)
});

export type DatasetMetadata = z.infer<typeof DatasetMetadataSchema>;
export type TurathDataset = z.infer<typeof TurathDatasetSchema>;

export * from './uris.js';
export * from './nodes.js';
export * from './edges.js';
