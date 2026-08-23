/**
 * Autocomplete ranking.
 *
 * Phase 1 deliberately stops at prefix and substring matching over the normalised
 * keys. Full ranking — typo tolerance via `editDistance`, popularity tie-breaks —
 * is Phase 2 in docs/08-roadmap.md, and needs a decision about `popularity` that
 * `SongMeta` does not currently allow (it is stripped before the catalog ships).
 */
import { normalize, searchKeysFor } from '@bs/shared';
import type { SongMeta } from '@bs/shared';

const MAX_RESULTS = 8;

export type IndexedSong = {
  song: SongMeta;
  /** Normalised title, film, "title film", and aliases. */
  keys: string[];
  titleKey: string;
  filmKey: string;
};

export function buildIndex(songs: SongMeta[]): IndexedSong[] {
  return songs
    .map((song) => ({
      song,
      keys: searchKeysFor(song),
      titleKey: normalize(song.title),
      filmKey: normalize(song.film),
    }))
    .sort((a, b) => a.song.title.localeCompare(b.song.title));
}

/**
 * Lower is better. The tiers matter more than the numbers: someone typing "kab" is
 * reaching for a title before a film, and for the start of a word before the
 * middle of one.
 */
function rank(entry: IndexedSong, query: string): number {
  if (entry.titleKey === query) return 0;
  if (entry.titleKey.startsWith(query)) return 1;
  if (entry.filmKey.startsWith(query)) return 2;
  if (entry.titleKey.includes(query)) return 3;
  if (entry.keys.some((key) => key.includes(query))) return 4;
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
      // Index order is alphabetical, and sort is stable, so equal scores stay
      // alphabetical without a second comparison.
      .sort((a, b) => a.score - b.score)
      .slice(0, MAX_RESULTS)
      .map(({ entry }) => entry.song)
  );
}
