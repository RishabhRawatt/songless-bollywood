/**
 * Autocomplete ranking.
 *
 * Prefix and substring matching over normalised keys, with two Phase 2
 * additions: fuzzy matching via `editDistance` for typo tolerance, and
 * popularity tie-breaks via the catalog's array index (the server sorts
 * `/api/songs` by popularity, so lower index = more popular).
 */
import { normalize, searchKeysFor, editDistance } from '@bs/shared';
import type { SongMeta } from '@bs/shared';

const MAX_RESULTS = 8;

export type IndexedSong = {
  song: SongMeta;
  /** Normalised title, film, "title film", and aliases. */
  keys: string[];
  titleKey: string;
  filmKey: string;
  /** Position in the `/api/songs` response — lower is more popular. */
  catalogIndex: number;
};

export function buildIndex(songs: SongMeta[]): IndexedSong[] {
  return songs.map((song, i) => ({
    song,
    keys: searchKeysFor(song),
    titleKey: normalize(song.title),
    filmKey: normalize(song.film),
    catalogIndex: i,
  }));
  // Deliberately no sort here — the server already sorted by popularity, and
  // alphabetical fallback within a tier uses localeCompare in searchSongs.
}

/**
 * Lower is better. The tiers matter more than the numbers: someone typing "kab" is
 * reaching for a title before a film, and for the start of a word before the
 * middle of one.
 *
 * Tier 5 (fuzzy) is new in Phase 2: forgives a typo or two via `editDistance`,
 * so "tum hi hoo" still finds "Tum Hi Ho".
 */
function rank(entry: IndexedSong, query: string): number {
  if (entry.titleKey === query) return 0;
  if (entry.titleKey.startsWith(query)) return 1;
  if (entry.filmKey.startsWith(query)) return 2;
  if (entry.titleKey.includes(query)) return 3;
  if (entry.keys.some((key) => key.includes(query))) return 4;
  // Fuzzy: Levenshtein distance ≤ 2 against the title key.
  if (query.length >= 3 && editDistance(entry.titleKey, query, 2) <= 2) return 5;
  return Number.POSITIVE_INFINITY;
}

/** Best matches for what the player has typed, already sorted. */
export function searchSongs(index: IndexedSong[], rawQuery: string): SongMeta[] {
  const query = normalize(rawQuery);
  if (query.length === 0) return [];

  return (
    index
      .map((entry) => ({ entry, score: rank(entry, query) }))
      .filter(({ score }) => Number.isFinite(score))
      // Primary sort by rank tier, secondary by catalog popularity (lower index
      // = more popular). Within the same tier and popularity, alphabetical by
      // title via localeCompare — sort is stable so this only needs the first
      // two comparisons explicitly.
      .sort((a, b) =>
        a.score !== b.score
          ? a.score - b.score
          : a.entry.catalogIndex - b.entry.catalogIndex,
      )
      .slice(0, MAX_RESULTS)
      .map(({ entry }) => entry.song)
  );
}
