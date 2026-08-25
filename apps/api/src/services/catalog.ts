import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { catalogSongSchema, isPlayable, searchKeysFor } from '@bs/shared';
import type { CatalogSong, SongMeta } from '@bs/shared';

const here = dirname(fileURLToPath(import.meta.url));
const CATALOG_PATH = join(here, '..', 'data', 'catalog.json');

const catalogFileSchema = z.object({
  version: z.number().int().positive(),
  songs: z.array(catalogSongSchema),
});

function loadCatalog(): { songs: CatalogSong[]; hash: string } {
  const raw = readFileSync(CATALOG_PATH, 'utf8');
  const parsed = catalogFileSchema.parse(JSON.parse(raw));

  const seen = new Set<string>();
  for (const song of parsed.songs) {
    if (seen.has(song.songId)) {
      throw new Error(`Duplicate songId in catalog: ${song.songId}`);
    }
    seen.add(song.songId);
  }

  // Hash the file bytes, not the parsed object: the daily permutation is pinned
  // to a catalog snapshot, and key ordering must not change the hash.
  const hash = `sha256:${createHash('sha256').update(raw).digest('hex').slice(0, 16)}`;

  return { songs: parsed.songs, hash };
}

const { songs, hash } = loadCatalog();

export const catalog = songs;
export const catalogHash = hash;

/** Only songs with verified audio may be served as an answer. */
export const playableCatalog = songs.filter(isPlayable);

const byId = new Map(songs.map((song) => [song.songId, song]));

export function findSong(songId: string): CatalogSong | undefined {
  return byId.get(songId);
}

/** Audio URLs and popularity are stripped here so they can never reach the browser.
 *  Sorted by popularity (ascending, 1 = most popular) so the array index *is* the
 *  rank for autocomplete tie-breaking — no extra field on the wire.
 *  See docs/08-roadmap.md for the reasoning. */
export function publicCatalog(): SongMeta[] {
  return [...songs]
    .sort((a, b) => a.popularity - b.popularity)
    .map(({ popularity: _popularity, audio: _audio, ...meta }) => meta);
}

/** Precomputed normalised keys, ready for the autocomplete index. */
export const searchIndex = songs.map((song) => ({
  songId: song.songId,
  popularity: song.popularity,
  keys: searchKeysFor(song),
}));
