/** Types used only by the offline curation scripts, not by the running game. */

export type ProviderName = 'itunes' | 'deezer';

/** What a song we want looks like, before we know where its audio is. */
export type ResolveTarget = {
  songId: string;
  title: string;
  film: string;
  year: number;
  singers: string[];
};

/** One search result from a provider, normalised across providers. */
export type RawCandidate = {
  source: ProviderName;
  /** Provider's own id. Stored so a rotted preview URL can be re-resolved exactly. */
  providerTrackId: string;
  previewUrl: string;
  /** Title exactly as the provider gave it, suffixes and all. */
  rawTitle: string;
  album: string;
  artist: string;
  /** Release year of *this release*, which for a compilation is not the film's year. */
  releaseYear: number | null;
  trackDurationMs: number;
  providerUrl: string | null;
};

export type Confidence = 'high' | 'review' | 'reject';

export type ScoredCandidate = {
  candidate: RawCandidate;
  confidence: Confidence;
  /** Human-readable justifications, shown in the review sheet. */
  reasons: string[];
  /** Film parsed out of a `(From "...")` suffix, when the title carried one. */
  filmFromTitle: string | null;
  /** Title with provider suffixes stripped, ready to store in the catalog. */
  cleanTitle: string;
};
