import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayableSong } from '@bs/shared';
import { GameError } from '../errors';
import { loadClip } from './audio-cache';

/**
 * The clip-failed path, which is the one the player actually meets: preview URLs are
 * ephemeral CDN links that rot, so "upstream is gone" is a normal Tuesday and not an
 * exceptional case. Two things have to hold every time it happens — the player gets
 * one plain sentence, and the real cause goes to the log instead.
 *
 * Every case here is a miss followed by a failed fetch, so nothing is ever written to
 * the on-disk cache. The songIds are fictional for the same reason.
 */
const AUDIO_UNAVAILABLE = 'That clip could not be loaded. Try again in a moment.';

const UPSTREAM = 'https://audio-preview.example.com/tracks/1440754225/preview.m4a';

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
      url: UPSTREAM,
      providerTrackId: '1440754225',
      durationMs: 30_000,
      verifiedAt: '2026-08-22',
    },
  };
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

/** Resolves to the GameError `loadClip` threw, so each case can assert on it. */
async function failureFor(song: PlayableSong): Promise<GameError> {
  try {
    await loadClip(song);
  } catch (cause) {
    if (cause instanceof GameError) return cause;
    throw cause;
  }
  throw new Error('loadClip resolved when it should have failed');
}

describe('loadClip when upstream is unavailable', () => {
  it('reports UPSTREAM_AUDIO as a 502 when the fetch itself fails', async () => {
    const fetchSpy = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    vi.stubGlobal('fetch', fetchSpy);

    const error = await failureFor(songWith('dead-network-song'));

    expect(error.code).toBe('UPSTREAM_AUDIO');
    expect(error.status).toBe(502);
    expect(error.playerMessage).toBe(AUDIO_UNAVAILABLE);
    expect(fetchSpy).toHaveBeenCalledOnce();
  });

  it('reports the same thing for an upstream 404, and says nothing about it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('gone', { status: 404 })),
    );

    const error = await failureFor(songWith('rotted-link-song'));

    expect(error.code).toBe('UPSTREAM_AUDIO');
    expect(error.playerMessage).toBe(AUDIO_UNAVAILABLE);
    // The one assertion here that is a rule rather than a behaviour: nothing about
    // who we asked, or what they said, may travel with the error. See CLAUDE.md.
    const visible = `${error.message} ${error.playerMessage}`;
    expect(visible).not.toContain('404');
    expect(visible).not.toContain('example.com');
    expect(visible).not.toContain('itunes');
    // …and it is not simply discarded either.
    expect(logged.flat().join(' ')).toContain('404');
  });

  it('rejects an empty body rather than caching zero bytes as a clip', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new Uint8Array(0))));

    expect((await failureFor(songWith('empty-body-song'))).code).toBe('UPSTREAM_AUDIO');
  });

  it('rejects a body over the size cap', async () => {
    // A preview clip is ~500KB. Anything past the cap is a redirect to something
    // that is not a preview, and it is not going in memory to find out.
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(new Uint8Array(8_000_001))),
    );

    expect((await failureFor(songWith('oversized-song'))).code).toBe('UPSTREAM_AUDIO');
  });

  it('refuses a songId that is not a safe path component, without asking upstream', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const error = await failureFor(songWith('../../etc/passwd'));

    expect(error.code).toBe('INTERNAL');
    expect(error.status).toBe(500);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('shares one upstream fetch between concurrent misses', async () => {
    // <StrictMode> double-invokes effects, so the first load in dev asks twice. The
    // failing case is the interesting one: both callers must see the same rejection
    // rather than one of them racing ahead into a second fetch.
    const fetchSpy = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    vi.stubGlobal('fetch', fetchSpy);

    const song = songWith('deduped-song');
    const settled = await Promise.allSettled([loadClip(song), loadClip(song)]);

    expect(settled.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(fetchSpy).toHaveBeenCalledOnce();
  });

  it('retries upstream on the next request instead of remembering the failure', async () => {
    const fetchSpy = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    vi.stubGlobal('fetch', fetchSpy);

    const song = songWith('retryable-song');
    await failureFor(song);
    await failureFor(song);

    // This is what makes the UI's "Try again" button mean anything.
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
