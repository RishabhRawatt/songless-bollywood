import { z } from 'zod';

/** Where a preview clip came from. Adding a provider means extending this. */
export const audioSourceSchema = z.enum(['itunes', 'deezer']);
export type AudioSource = z.infer<typeof audioSourceSchema>;

export const verdictSchema = z.enum([
  'CORRECT',
  'SAME_FILM',
  'SAME_SINGER',
  'WRONG',
  'SKIPPED',
]);
export type Verdict = z.infer<typeof verdictSchema>;

export const gameModeSchema = z.enum(['daily', 'practice']);
export type GameMode = z.infer<typeof gameModeSchema>;

/**
 * The public face of a song. This shape is safe to send to the browser for the
 * whole catalog — it deliberately carries no audio URL.
 */
export const songMetaSchema = z.object({
  /**
   * Hand-checked slug, stable forever and never reused. Not a provider id: a
   * provider id would break every stored stat if we changed audio source.
   */
  songId: z.string().min(1),
  title: z.string().min(1),
  film: z.string().min(1),
  year: z.number().int().min(1930).max(2100),
  singers: z.array(z.string().min(1)).min(1),
  musicDirector: z.string().min(1),
  /** Spellings normalisation cannot reach, e.g. "kajrare" for "Kajra Re". */
  aliases: z.array(z.string()).default([]),
});
export type SongMeta = z.infer<typeof songMetaSchema>;

export const audioRefSchema = z.object({
  source: audioSourceSchema,
  url: z.string().url(),
  /**
   * The provider's own track id. Preview URLs are ephemeral CDN links that rot,
   * so this is what lets the resolver re-fetch the exact same recording later
   * instead of searching again and risking a different one.
   */
  providerTrackId: z.string().min(1),
  durationMs: z.number().int().positive(),
  /** ISO date a human last confirmed this clip plays and starts on time. */
  verifiedAt: z.string().min(1),
  /** Outbound link shown with the reveal, so the preview does its real job. */
  providerUrl: z.string().url().optional(),
});
export type AudioRef = z.infer<typeof audioRefSchema>;

/** Server-side catalog entry. `audio` is absent until the resolver fills it. */
export const catalogSongSchema = songMetaSchema.extend({
  /** 1 is most widely known. Breaks autocomplete ranking ties. */
  popularity: z.number().int().min(1),
  audio: audioRefSchema.optional(),
});
export type CatalogSong = z.infer<typeof catalogSongSchema>;

/** A catalog entry that is eligible to be an answer, with `audio` guaranteed. */
export type PlayableSong = CatalogSong & { audio: AudioRef };

/** A song is only eligible to be an answer once it has verified audio. */
export function isPlayable(song: CatalogSong): song is PlayableSong {
  return song.audio !== undefined;
}

// ---------------------------------------------------------------------------
// Wire shapes. See docs/05-api-contract.md.
// ---------------------------------------------------------------------------

export const attemptSchema = z.object({
  songId: z.string().nullable(),
  verdict: verdictSchema,
});
export type Attempt = z.infer<typeof attemptSchema>;

export type GameStateResponse = {
  mode: GameMode;
  /** Opaque, signed, and encrypted. Decoding it must not reveal the answer. */
  sessionToken: string;
  dayIndex: number | null;
  stagesMs: readonly number[];
  attempts: Attempt[];
  finished: boolean;
  /** Populated only once `finished` is true. Never before. */
  answer: (SongMeta & { providerUrl?: string }) | null;
};

export const guessRequestSchema = z.object({
  sessionToken: z.string().min(1),
  songId: z.string().min(1),
});
export type GuessRequest = z.infer<typeof guessRequestSchema>;

export const skipRequestSchema = z.object({ sessionToken: z.string().min(1) });
export type SkipRequest = z.infer<typeof skipRequestSchema>;

export type GuessResponse = GameStateResponse & { verdict: Verdict };

export type CatalogResponse = {
  catalogHash: string;
  songs: SongMeta[];
};

export const errorCodeSchema = z.enum([
  'INVALID_TOKEN',
  'GAME_FINISHED',
  'UNKNOWN_SONG',
  'UPSTREAM_AUDIO',
  /** Cover art, which is decorative — distinct from audio, which is the game. */
  'UPSTREAM_ARTWORK',
  'RATE_LIMITED',
  'INTERNAL',
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

/** The only error shape the API ever emits, so the client has one code path. */
export type ApiError = {
  error: { code: ErrorCode; message: string };
};
