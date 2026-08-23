import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayableSong } from '@bs/shared';
import { GameError } from '../errors';
import { loadArtwork } from './artwork-cache';

/**
 * Cover art is decorative, so every case here ends in a failure that the dialog is
 * expected to survive by drawing its own label. What is asserted is that the failure
 * is *quiet*: one plain sentence to the player, the real cause in the log, and never a
 * word about who we asked.
 *
 * The two-step fetch is the only real logic in artwork-cache.ts — look the track id up,
 * then fetch the URL that lookup returned — so most of these cases are about the seam
 * between those steps. Every case is a cache miss followed by a failure, so nothing is
 * written to disk, and the songIds are fictional for the same reason.
 */
const ARTWORK_UNAVAILABLE = 'That cover image could not be loaded.';

const ARTWORK_100 = 'https://art.example.com/covers/ab/cd/ef/100x100bb.jpg';
const ARTWORK_60 = 'https://art.example.com/covers/ab/cd/ef/60x60bb.jpg';
const ARTWORK_600 = 'https://art.example.com/covers/ab/cd/ef/600x600bb.jpg';

function songWith(songId: string): PlayableSong {
  return {
    songId,
    title: 'Test Song',
    film: 'Test Film',
    year: 2013,
    singers: ['Test Singer'],
    musicDirector: 'Test Director',
    aliases: [],
    popularity: 1,
    audio: {
      source: 'itunes',
      url: 'https://audio-preview.example.com/tracks/1440754225/preview.m4a',
      providerTrackId: '1440754225',
      durationMs: 30_000,
      verifiedAt: '2026-08-22',
    },
  };
}

/** An iTunes lookup response carrying whatever artwork fields a case wants to test. */
function lookupResponse(result: Record<string, unknown>): Response {
  return Response.json({ resultCount: 1, results: [result] });
}

function imageResponse(bytes: number, contentType = 'image/jpeg'): Response {
  return new Response(new Uint8Array(bytes), { headers: { 'content-type': contentType } });
}

let logged: unknown[][];

beforeEach(() => {
  logged = [];
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    logged.push(args);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Resolves to the GameError `loadArtwork` threw, so each case can assert on it. */
async function failureFor(song: PlayableSong): Promise<GameError> {
  try {
    await loadArtwork(song);
  } catch (cause) {
    if (cause instanceof GameError) return cause;
    throw cause;
  }
  throw new Error('loadArtwork resolved when it should have failed');
}

describe('loadArtwork', () => {
  it('asks for the 600px cover, not the 100px one the lookup returns', async () => {
    // The only real logic in the file. iTunes puts the size in the path rather than a
    // query parameter, so the large version is a swap on a URL the provider gave us.
    // Asserted on the URL requested rather than on returned bytes, because a success
    // here would write to the on-disk cache and the next run would be a hit.
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(lookupResponse({ artworkUrl100: ARTWORK_100 }))
      .mockRejectedValueOnce(new TypeError('fetch failed'));
    vi.stubGlobal('fetch', fetchSpy);

    await failureFor(songWith('upscaled-song'));

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(String(fetchSpy.mock.calls[1]?.[0])).toBe(ARTWORK_600);
  });

  it('falls back to the smaller artwork field when there is no 100px one', async () => {
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(lookupResponse({ artworkUrl60: ARTWORK_60 }))
      .mockRejectedValueOnce(new TypeError('fetch failed'));
    vi.stubGlobal('fetch', fetchSpy);

    await failureFor(songWith('small-art-song'));

    // Upscaled the same way: the pattern is the size pair, not the literal 100.
    expect(String(fetchSpy.mock.calls[1]?.[0])).toBe(ARTWORK_600);
  });

  it('sends the provider track id and the Indian storefront to the lookup', async () => {
    const fetchSpy = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    vi.stubGlobal('fetch', fetchSpy);

    await failureFor(songWith('storefront-song'));

    const lookupUrl = new URL(String(fetchSpy.mock.calls[0]?.[0]));
    expect(lookupUrl.searchParams.get('id')).toBe('1440754225');
    expect(lookupUrl.searchParams.get('country')).toBe('IN');
  });

  it('reports UPSTREAM_ARTWORK as a 502 when the lookup itself fails', async () => {
    const fetchSpy = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    vi.stubGlobal('fetch', fetchSpy);

    const error = await failureFor(songWith('dead-lookup-song'));

    expect(error.code).toBe('UPSTREAM_ARTWORK');
    expect(error.status).toBe(502);
    expect(error.playerMessage).toBe(ARTWORK_UNAVAILABLE);
    // Nothing about who we asked, or what they said, travels with the error, and the
    // cause is not simply discarded either. Same rule as the audio cache.
    const visible = `${error.message} ${error.playerMessage}`;
    expect(visible).not.toContain('itunes');
    expect(visible).not.toContain('example.com');
    expect(logged).not.toHaveLength(0);
    // One image fetch was never attempted, because there was no URL to attempt it on.
    expect(fetchSpy).toHaveBeenCalledOnce();
  });

  it('fails without fetching an image when the lookup has no artwork field', async () => {
    // A real payload shape: the track exists, it just has no artwork. Nothing to
    // construct a URL from, and constructing one anyway would be inventing it.
    const fetchSpy = vi.fn().mockResolvedValueOnce(lookupResponse({ trackName: 'Song' }));
    vi.stubGlobal('fetch', fetchSpy);

    expect((await failureFor(songWith('artless-song'))).code).toBe('UPSTREAM_ARTWORK');
    expect(fetchSpy).toHaveBeenCalledOnce();
  });

  it('survives a lookup payload that is not the shape we expect', async () => {
    // Upstream JSON is a third-party shape. `results` being an object rather than an
    // array must be a miss, not a TypeError escaping as a 500.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ results: {} })));

    expect((await failureFor(songWith('malformed-song'))).code).toBe('UPSTREAM_ARTWORK');
  });

  it('refuses a response that is not an image, whatever the status says', async () => {
    // An HTML error page served as 200 is the failure mode that would otherwise reach
    // an <img> tag and render as a broken icon.
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(lookupResponse({ artworkUrl100: ARTWORK_100 }))
        .mockResolvedValueOnce(new Response('<html>nope</html>', {
          headers: { 'content-type': 'text/html' },
        })),
    );

    expect((await failureFor(songWith('html-song'))).code).toBe('UPSTREAM_ARTWORK');
  });

  it('rejects an image over the size cap', async () => {
    // A 600px cover is ~200KB. Past the cap it is not a cover, and it is not going in
    // memory to find out.
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(lookupResponse({ artworkUrl100: ARTWORK_100 }))
        .mockResolvedValueOnce(imageResponse(2_000_001)),
    );

    expect((await failureFor(songWith('oversized-art-song'))).code).toBe(
      'UPSTREAM_ARTWORK',
    );
  });

  it('refuses a songId that is not a safe path component, without asking upstream', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const error = await failureFor(songWith('../../etc/passwd'));

    expect(error.code).toBe('INTERNAL');
    expect(error.status).toBe(500);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('shares one lookup between concurrent misses', async () => {
    // <StrictMode> double-invokes effects, and the dialog mounts an <img> on top of
    // that. Both callers must see one round trip, not two.
    const fetchSpy = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    vi.stubGlobal('fetch', fetchSpy);

    const song = songWith('deduped-art-song');
    const settled = await Promise.allSettled([loadArtwork(song), loadArtwork(song)]);

    expect(settled.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(fetchSpy).toHaveBeenCalledOnce();
  });

  it('does not look up a source it has no lookup for', async () => {
    // Deezer publishes cover art on its album object, not through a track lookup.
    // Nothing in the catalog uses it; the point is that it fails quietly rather than
    // asking iTunes about a Deezer id.
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const song = songWith('deezer-song');
    const error = await failureFor({ ...song, audio: { ...song.audio, source: 'deezer' } });

    expect(error.code).toBe('UPSTREAM_ARTWORK');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
