/**
 * The cover art proxy. Same origin discipline as the audio route, opposite gate.
 *
 * `routes/audio.ts` deliberately does not care how far along a game is, because the
 * puzzle *is* the audio and a game running across IST midnight must keep it. Cover art
 * is the other way around: a film soundtrack's sleeve usually has the film's name
 * printed on it, so serving it early hands over the answer as an image. Hence
 * `finishedSongIdForToken` rather than `songIdForToken`.
 *
 * A live game gets the same flat 404 as a token that was never ours. Distinguishing
 * "not finished yet" from "no such game" would turn this route into an oracle.
 */
import { Router } from 'express';
import { isPlayable } from '@bs/shared';
import { GameError, sendError } from '../errors';
import { loadArtwork } from '../services/artwork-cache';
import { findSong } from '../services/catalog';
import { finishedSongIdForToken } from '../services/game';

export const artworkRouter = Router();

const NO_ARTWORK = 'That cover image is not available.';

artworkRouter.get('/artwork/:sessionToken', async (req, res) => {
  try {
    const songId = finishedSongIdForToken(req.params.sessionToken);
    if (songId === null) {
      throw new GameError('UPSTREAM_ARTWORK', NO_ARTWORK, 404);
    }

    const song = findSong(songId);
    if (song === undefined || !isPlayable(song)) {
      throw new GameError('UPSTREAM_ARTWORK', NO_ARTWORK, 404);
    }

    const image = await loadArtwork(song);

    res.setHeader('Content-Type', image.contentType);
    res.setHeader('Content-Length', String(image.bytes.byteLength));
    // Private, because the URL contains a session token. No Content-Disposition and
    // no filename, for the reason the audio route gives: anything naming the file
    // names the answer, and this one is cached by the browser under that URL.
    res.setHeader('Cache-Control', 'private, max-age=86400, immutable');

    // No Accept-Ranges. It is one small image and an <img> never asks for a range.
    res.status(200).end(image.bytes);
  } catch (error) {
    sendError(res, error);
  }
});
