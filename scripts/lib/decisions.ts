/**
 * The decisions file: the handoff between `resolve:catalog` (which searches) and
 * `promote:catalog` (which writes). A human edits it in between.
 *
 * Keeping them separate is the whole point. The resolver is allowed to be wrong,
 * because nothing it produces reaches the catalog until someone has listened.
 */
import { z } from 'zod';

import { audioSourceSchema } from '../../packages/shared/src/types';

export const decisionStatusSchema = z.enum([
  /** Ready to write into the catalog. */
  'approve',
  /** Found something plausible; a human has to listen before it counts. */
  'review',
  /** No usable candidate on any provider. */
  'missing',
  /** Deliberately left without audio. The resolver will not touch it again. */
  'skip',
]);
export type DecisionStatus = z.infer<typeof decisionStatusSchema>;

export const decisionAudioSchema = z.object({
  source: audioSourceSchema,
  providerTrackId: z.string().min(1),
  url: z.string().url(),
  providerUrl: z.string().url().nullable(),
  /** Provider's title, suffixes intact, so a reviewer can see what was matched. */
  rawTitle: z.string(),
  album: z.string(),
  artist: z.string(),
  releaseYear: z.number().int().nullable(),
  /** Measured length of the clip. Null when ffmpeg was not available. */
  previewDurationMs: z.number().int().positive().nullable(),
  /** Mean dB of the opening window. Null when ffmpeg was not available. */
  openingMeanDb: z.number().nullable(),
  reachable: z.boolean(),
});
export type DecisionAudio = z.infer<typeof decisionAudioSchema>;

export const decisionSchema = z.object({
  songId: z.string().min(1),
  title: z.string(),
  film: z.string(),
  year: z.number().int(),
  status: decisionStatusSchema,
  confidence: z.enum(['high', 'review', 'reject']).nullable(),
  /** Why the resolver landed here. Read this before approving anything. */
  reasons: z.array(z.string()),
  queryUsed: z.string().nullable(),
  audio: decisionAudioSchema.nullable(),
  /** Runners-up and why they lost, so a bad match is debuggable. */
  rejected: z.array(
    z.object({
      source: audioSourceSchema,
      title: z.string(),
      album: z.string(),
      reason: z.string(),
    }),
  ),
});
export type Decision = z.infer<typeof decisionSchema>;

export const decisionsFileSchema = z.object({
  generatedAt: z.string().min(1),
  /** Catalog the resolver ran against, so a stale decisions file is obvious. */
  catalogHash: z.string().min(1),
  decisions: z.array(decisionSchema),
});
export type DecisionsFile = z.infer<typeof decisionsFileSchema>;

export const DECISIONS_FILENAME = 'resolve-decisions.json';
export const REVIEW_FILENAME = 'resolve-review.md';
