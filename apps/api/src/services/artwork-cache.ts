/**
 * Album cover art, looked up from the provider track id and kept on disk.
 *
 * A sibling of audio-cache.ts and deliberately shaped like it: same path guard, same
 * sidecar, same atomic write, same in-flight dedupe, same rule that the real cause is
 * logged and one plain sentence is returned. Read that file first; the only genuinely
 * new logic here is the two-step fetch, because iTunes does not publish an artwork URL
 * we can construct — it has to be looked up by track id and then resized.
 *
 * The catalog stores no artwork URL, on purpose. `providerTrackId` is already there
 * and is the stable handle, and adding a field would mean rewriting catalog.json for
 * a decoration.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { PlayableSong } from '@bs/shared';
import { GameError } from '../errors';

/** Resolved from this file, not cwd, so it lands in the .gitignored directory. */
const CACHE_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../.artwork-cache',
);

const FETCH_TIMEOUT_MS = 10_000;
/** A 600px cover is ~200KB. Well past that is not a cover. */
const MAX_IMAGE_BYTES = 2_000_000;

const USER_AGENT = 'bollywood-songless/1.0 (+cover art cache)';

const ARTWORK_UNAVAILABLE = 'That cover image could not be loaded.';

const sidecarSchema = z.object({
  contentType: z.string().min(1),
  byteLength: z.number().int().positive(),
  providerTrackId: z.string().min(1),
  cachedAt: z.string().min(1),
});

export type CachedImage = {
  bytes: Buffer;
  contentType: string;
};

const inFlight = new Map<string, Promise<CachedImage>>();

function pathsFor(songId: string): { img: string; json: string } {
  // Arrives from a token we encrypted ourselves, but it is about to become a path
  // component, so it is checked rather than trusted.
  if (!/^[a-z0-9-]+$/.test(songId)) {
    throw new GameError('INTERNAL', ARTWORK_UNAVAILABLE, 500);
  }
  return {
    img: join(CACHE_DIR, `${songId}.img`),
    json: join(CACHE_DIR, `${songId}.json`),
  };
}

async function readFromDisk(songId: string): Promise<CachedImage | null> {
  const { img, json } = pathsFor(songId);
  try {
    const [bytes, rawSidecar] = await Promise.all([
      readFile(img),
      readFile(json, 'utf8'),
    ]);
    const sidecar = sidecarSchema.parse(JSON.parse(rawSidecar));

    // A length mismatch means a half-written file. Re-fetch rather than serve bytes
    // that will render as a broken image.
    if (sidecar.byteLength !== bytes.byteLength) return null;

    return { bytes, contentType: sidecar.contentType };
  } catch {
    return null;
  }
}

async function writeToDisk(song: PlayableSong, image: CachedImage): Promise<void> {
  const { img, json } = pathsFor(song.songId);
  await mkdir(CACHE_DIR, { recursive: true });

  const staging = `${img}.${process.pid}.part`;
  await writeFile(staging, image.bytes);
  await rename(staging, img);

  await writeFile(
    json,
    `${JSON.stringify(
      {
        contentType: image.contentType,
        byteLength: image.bytes.byteLength,
        providerTrackId: song.audio.providerTrackId,
        cachedAt: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
  );
}

/** Upstream payloads are untrusted third-party shapes; read them defensively. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * iTunes returns artwork at 100×100. The size is a path segment rather than a query
 * parameter, so a larger version is a string swap on a URL the provider gave us — not
 * a URL we invented. Anything unexpected in that string is left alone and the small
 * version is used, which is worse looking and still correct.
 */
function upscale(artworkUrl: string): string {
  return artworkUrl.replace(/\/\d+x\d+bb\.(jpg|png)$/, '/600x600bb.$1');
}

/** The provider's artwork URL for a track id, or null if there is not one. */
async function lookupArtworkUrl(song: PlayableSong): Promise<string | null> {
  if (song.audio.source !== 'itunes') {
    // Deezer publishes cover art on its album object, not through a lookup like this
    // one. Nothing in the catalog uses Deezer, so this stays unimplemented rather
    // than written blind against an API we have never had a live response from.
    return null;
  }

  const url = new URL('https://itunes.apple.com/lookup');
  url.searchParams.set('id', song.audio.providerTrackId);
  url.searchParams.set('country', 'IN');

  const response = await fetch(url, {
    headers: { 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    console.error(`Artwork lookup for ${song.songId} returned HTTP ${response.status}`);
    return null;
  }

  const body: unknown = await response.json();
  if (!isRecord(body) || !Array.isArray(body.results)) return null;

  for (const entry of body.results) {
    if (!isRecord(entry)) continue;
    const artwork = entry.artworkUrl100 ?? entry.artworkUrl60;
    if (typeof artwork === 'string' && artwork.length > 0) return upscale(artwork);
  }
  return null;
}

async function fetchUpstream(song: PlayableSong): Promise<CachedImage> {
  let artworkUrl: string | null;
  try {
    artworkUrl = await lookupArtworkUrl(song);
  } catch (cause) {
    console.error(`Artwork lookup failed for ${song.songId}:`, cause);
    throw new GameError('UPSTREAM_ARTWORK', ARTWORK_UNAVAILABLE, 502);
  }

  if (artworkUrl === null) {
    console.error(`No artwork URL for ${song.songId}`);
    throw new GameError('UPSTREAM_ARTWORK', ARTWORK_UNAVAILABLE, 502);
  }

  let response: Response;
  try {
    response = await fetch(artworkUrl, {
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (cause) {
    console.error(`Artwork fetch failed for ${song.songId}:`, cause);
    throw new GameError('UPSTREAM_ARTWORK', ARTWORK_UNAVAILABLE, 502);
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!response.ok || !contentType.startsWith('image/')) {
    console.error(
      `Artwork fetch for ${song.songId} returned HTTP ${response.status} (${contentType})`,
    );
    throw new GameError('UPSTREAM_ARTWORK', ARTWORK_UNAVAILABLE, 502);
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
    console.error(`Artwork fetch for ${song.songId} returned ${bytes.byteLength} bytes`);
    throw new GameError('UPSTREAM_ARTWORK', ARTWORK_UNAVAILABLE, 502);
  }

  const image: CachedImage = { bytes, contentType };

  try {
    await writeToDisk(song, image);
  } catch (cause) {
    // A cache that cannot write is slow, not broken.
    console.error(`Could not cache artwork for ${song.songId}:`, cause);
  }

  return image;
}

/** The cover for a song, from disk when we have it and upstream when we do not. */
export function loadArtwork(song: PlayableSong): Promise<CachedImage> {
  const pending = inFlight.get(song.songId);
  if (pending !== undefined) return pending;

  const work = readFromDisk(song.songId)
    .then((cached) => cached ?? fetchUpstream(song))
    .finally(() => {
      inFlight.delete(song.songId);
    });

  inFlight.set(song.songId, work);
  return work;
}
