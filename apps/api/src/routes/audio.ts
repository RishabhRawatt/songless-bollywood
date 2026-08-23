/**
 * The audio proxy. Everything a player hears comes through here.
 *
 * The reason this route exists at all is the rule in CLAUDE.md: audio is always
 * proxied through our own origin so no provider URL leaks the track name. That
 * makes this file's job as much about what it does *not* send as what it does — no
 * filename, no Content-Disposition, no redirect, no upstream headers passed
 * through. Anything that names the recording names the answer.
 */
import { Router } from 'express';
import { isPlayable } from '@bs/shared';
import { GameError, sendError } from '../errors';
import { loadClip } from '../services/audio-cache';
import { findSong } from '../services/catalog';
import { songIdForToken } from '../services/game';

export const audioRouter = Router();

const NOT_AUDIBLE = 'That clip is not available.';

type ByteRange = { start: number; end: number };

/**
 * The single-range subset of RFC 9110 §14.1.2, which is all any audio client sends.
 * Returns null when there is no range to honour, and 'unsatisfiable' when the
 * client asked for bytes that do not exist — a distinction the caller must keep,
 * because those two cases have different status codes.
 */
function parseRange(
  header: string | undefined,
  size: number,
): ByteRange | null | 'unsatisfiable' {
  if (header === undefined) return null;

  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (match === null) return null;

  const [, rawStart = '', rawEnd = ''] = match;
  if (rawStart === '' && rawEnd === '') return 'unsatisfiable';

  // `bytes=-500` means the last 500 bytes, not "up to byte 500".
  const start = rawStart === '' ? size - Number(rawEnd) : Number(rawStart);
  const end = rawStart === '' || rawEnd === '' ? size - 1 : Number(rawEnd);

  if (!Number.isFinite(start) || !Number.isFinite(end)) return 'unsatisfiable';
  if (start > end || start < 0 || start >= size) return 'unsatisfiable';

  return { start, end: Math.min(end, size - 1) };
}

audioRouter.get('/audio/:sessionToken', async (req, res) => {
  try {
    // Only the token's authenticity is checked here, deliberately not the day
    // index: a daily game running across IST midnight must keep its audio, and the
    // token already names the one song this request may have.
    const songId = songIdForToken(req.params.sessionToken);
    if (songId === null) {
      throw new GameError(
        'INVALID_TOKEN',
        'That game is no longer valid. Start a new one.',
        400,
      );
    }

    const song = findSong(songId);
    if (song === undefined || !isPlayable(song)) {
      throw new GameError('UPSTREAM_AUDIO', NOT_AUDIBLE, 404);
    }

    const clip = await loadClip(song);
    const size = clip.bytes.byteLength;

    res.setHeader('Content-Type', clip.contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    // Private, because the URL contains a session token. A shared cache keying on
    // it would be harmless but pointless — no two players share a token.
    res.setHeader('Cache-Control', 'private, max-age=86400, immutable');

    const range = parseRange(req.headers.range, size);

    if (range === 'unsatisfiable') {
      res.setHeader('Content-Range', `bytes */${size}`);
      res.status(416).end();
      return;
    }

    if (range === null) {
      res.setHeader('Content-Length', String(size));
      res.status(200).end(clip.bytes);
      return;
    }

    res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
    res.setHeader('Content-Length', String(range.end - range.start + 1));
    res.status(206).end(clip.bytes.subarray(range.start, range.end + 1));
  } catch (error) {
    sendError(res, error);
  }
});
