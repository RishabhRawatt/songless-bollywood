/**
 * Preview clips, fetched once from the provider and kept on disk.
 *
 * Two reasons this exists rather than redirecting the browser at the provider.
 * The binding one, from CLAUDE.md: a redirect would put an itunes.apple.com URL in
 * the network tab, and that URL names the track — which is the answer. The
 * practical one: preview URLs are ephemeral CDN links that rot, and re-fetching per
 * request would make every play depend on someone else's uptime.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { PlayableSong } from '@bs/shared';
import { GameError } from '../errors';

/** Resolved from this file, not cwd, so it lands in the .gitignored directory. */
const CACHE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../.audio-cache');

const FETCH_TIMEOUT_MS = 15_000;
const MAX_CLIP_BYTES = 8_000_000;

// Providers serve previews to browsers; an unidentified client sometimes gets a
// 403. Being honest about who we are is also just good manners.
const USER_AGENT = 'bollywood-songless/1.0 (+audio preview cache)';

const AUDIO_UNAVAILABLE = 'That clip could not be loaded. Try again in a moment.';

/** Written beside the bytes so a cache hit knows what to send without guessing. */
const sidecarSchema = z.object({
  contentType: z.string().min(1),
  byteLength: z.number().int().positive(),
  /** Not read back — recorded so a stale cache entry can be explained later. */
  providerTrackId: z.string().min(1),
  cachedAt: z.string().min(1),
});

export type CachedClip = {
  bytes: Buffer;
  contentType: string;
};

/**
 * Concurrent misses for the same song share one upstream fetch. This is not a
 * theoretical concern: <StrictMode> double-invokes effects, so the very first load
 * in dev asks twice, and two fetches racing on the same file would interleave.
 */
const inFlight = new Map<string, Promise<CachedClip>>();

function pathsFor(songId: string): { bin: string; json: string } {
  // songId reaches here from a token we encrypted ourselves, but it is about to
  // become a path component, so it gets checked anyway rather than trusted.
  if (!/^[a-z0-9-]+$/.test(songId)) {
    throw new GameError('INTERNAL', AUDIO_UNAVAILABLE, 500);
  }
  return {
    bin: join(CACHE_DIR, `${songId}.bin`),
    json: join(CACHE_DIR, `${songId}.json`),
  };
}

async function readFromDisk(songId: string): Promise<CachedClip | null> {
  const { bin, json } = pathsFor(songId);
  try {
    const [bytes, rawSidecar] = await Promise.all([
      readFile(bin),
      readFile(json, 'utf8'),
    ]);
    const sidecar = sidecarSchema.parse(JSON.parse(rawSidecar));

    // A length mismatch means a half-written or truncated file. Treat it as a miss
    // and re-fetch, rather than serving bytes that will fail to decode.
    if (sidecar.byteLength !== bytes.byteLength) return null;

    return { bytes, contentType: sidecar.contentType };
  } catch {
    // Missing, unreadable, or unparseable all mean the same thing: not cached.
    return null;
  }
}

async function writeToDisk(song: PlayableSong, clip: CachedClip): Promise<void> {
  const { bin, json } = pathsFor(song.songId);
  await mkdir(CACHE_DIR, { recursive: true });

  // Written to a temporary name and renamed, so a crash mid-write cannot leave a
  // truncated .bin that looks cached. rename is atomic within a filesystem.
  const staging = `${bin}.${process.pid}.part`;
  await writeFile(staging, clip.bytes);
  await rename(staging, bin);

  await writeFile(
    json,
    `${JSON.stringify(
      {
        contentType: clip.contentType,
        byteLength: clip.bytes.byteLength,
        providerTrackId: song.audio.providerTrackId,
        cachedAt: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
  );
}

async function fetchUpstream(song: PlayableSong): Promise<CachedClip> {
  let response: Response;
  try {
    response = await fetch(song.audio.url, {
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (cause) {
    // Logged with the real cause; the player gets the sentence above and nothing
    // about our upstream. See docs/07-conventions.md.
    console.error(`Audio fetch failed for ${song.songId}:`, cause);
    throw new GameError('UPSTREAM_AUDIO', AUDIO_UNAVAILABLE, 502);
  }

  if (!response.ok) {
    console.error(`Audio fetch for ${song.songId} returned HTTP ${response.status}`);
    throw new GameError('UPSTREAM_AUDIO', AUDIO_UNAVAILABLE, 502);
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_CLIP_BYTES) {
    console.error(`Audio fetch for ${song.songId} returned ${bytes.byteLength} bytes`);
    throw new GameError('UPSTREAM_AUDIO', AUDIO_UNAVAILABLE, 502);
  }

  const clip: CachedClip = {
    bytes,
    contentType: response.headers.get('content-type') ?? 'audio/mp4',
  };

  try {
    await writeToDisk(song, clip);
  } catch (cause) {
    // A cache that cannot write is slow, not broken. Serve the bytes we have.
    console.error(`Could not cache ${song.songId}:`, cause);
  }

  return clip;
}

/** The clip for a song, from disk when we have it and upstream when we do not. */
export function loadClip(song: PlayableSong): Promise<CachedClip> {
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
