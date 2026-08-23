import type { RawCandidate, ResolveTarget } from './types';

const USER_AGENT = 'bollywood-songless/0.1 (hobby project)';

/** Upstream payloads are untrusted third-party shapes; read them defensively. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function yearOf(value: unknown): number | null {
  const raw = str(value);
  if (!raw) return null;
  const year = Number(raw.slice(0, 4));
  return Number.isFinite(year) && year > 1900 ? year : null;
}

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Query strategies, tried in order until a confident match appears.
 *
 * Title-and-film is the most precise, but iTunes ranks long queries badly, so
 * title-only is a necessary fallback - that is why "Tujhe Dekha To Ye Jaana
 * Sanam Dilwale Dulhania Le Jayenge" found nothing on the first pass.
 */
export function queryStrategies(target: ResolveTarget): string[] {
  const singer = target.singers[0];
  const queries = [
    `${target.title} ${target.film}`,
    target.title,
    singer ? `${target.title} ${singer}` : null,
  ];
  return queries.filter((q): q is string => q !== null);
}

export async function searchItunes(query: string, limit = 15): Promise<RawCandidate[]> {
  const url = new URL('https://itunes.apple.com/search');
  url.searchParams.set('term', query);
  url.searchParams.set('country', 'IN'); // Indian storefront: far deeper Hindi catalog
  url.searchParams.set('media', 'music');
  url.searchParams.set('entity', 'song');
  url.searchParams.set('limit', String(limit));

  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) return [];

  const body: unknown = await res.json();
  if (!isRecord(body) || !Array.isArray(body.results)) return [];

  const out: RawCandidate[] = [];
  for (const entry of body.results) {
    if (!isRecord(entry)) continue;
    const previewUrl = str(entry.previewUrl);
    const rawTitle = str(entry.trackName);
    if (!previewUrl || !rawTitle) continue;

    out.push({
      source: 'itunes',
      providerTrackId: String(entry.trackId ?? ''),
      previewUrl,
      rawTitle,
      album: str(entry.collectionName) ?? '',
      artist: str(entry.artistName) ?? '',
      releaseYear: yearOf(entry.releaseDate),
      trackDurationMs:
        typeof entry.trackTimeMillis === 'number' ? entry.trackTimeMillis : 0,
      providerUrl: str(entry.trackViewUrl),
    });
  }
  return out;
}

export async function searchDeezer(query: string, limit = 15): Promise<RawCandidate[]> {
  const url = new URL('https://api.deezer.com/search');
  url.searchParams.set('q', query);
  url.searchParams.set('limit', String(limit));

  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) return [];

  const body: unknown = await res.json();
  if (!isRecord(body) || !Array.isArray(body.data)) return [];

  const out: RawCandidate[] = [];
  for (const entry of body.data) {
    if (!isRecord(entry)) continue;
    const previewUrl = str(entry.preview);
    const rawTitle = str(entry.title);
    if (!previewUrl || !rawTitle) continue;

    out.push({
      source: 'deezer',
      providerTrackId: String(entry.id ?? ''),
      previewUrl,
      rawTitle,
      album: isRecord(entry.album) ? (str(entry.album.title) ?? '') : '',
      artist: isRecord(entry.artist) ? (str(entry.artist.name) ?? '') : '',
      // Deezer's search payload carries no release date, so the year check
      // simply cannot run for Deezer results.
      releaseYear: null,
      trackDurationMs: typeof entry.duration === 'number' ? entry.duration * 1000 : 0,
      providerUrl: str(entry.link),
    });
  }
  return out;
}

export type ClipProbe = {
  reachable: boolean;
  status: number | null;
  contentType: string | null;
};

/** Confirm the clip is fetchable, not merely that a URL was returned. */
export async function probeClip(url: string): Promise<ClipProbe> {
  try {
    const res = await fetch(url, { headers: { Range: 'bytes=0-1023' } });
    return {
      reachable: res.ok || res.status === 206,
      status: res.status,
      contentType: res.headers.get('content-type'),
    };
  } catch {
    return { reachable: false, status: null, contentType: null };
  }
}
