import { Router } from 'express';
import { guessRequestSchema, skipRequestSchema } from '@bs/shared';
import { GameError, sendError } from '../errors';
import { applyGuess, applySkip, startDaily, startPractice } from '../services/game';

export const gameRouter = Router();

/** Routes parse and shape; services decide. See docs/07-conventions.md. */

gameRouter.get('/game/daily', (req, res) => {
  try {
    // A stored token resumes today's game. It is a query parameter rather than a
    // body because this is a GET, and it is safe in a URL: the token is ciphertext.
    const token = req.query['token'];
    res.json(startDaily(typeof token === 'string' && token !== '' ? token : undefined));
  } catch (error) {
    sendError(res, error);
  }
});

gameRouter.get('/game/practice', (_req, res) => {
  try {
    res.json(startPractice());
  } catch (error) {
    sendError(res, error);
  }
});

gameRouter.post('/guess', (req, res) => {
  try {
    const parsed = guessRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new GameError('INVALID_TOKEN', 'That guess could not be read.', 400);
    }

    res.json(applyGuess(parsed.data.sessionToken, parsed.data.songId));
  } catch (error) {
    sendError(res, error);
  }
});

gameRouter.post('/skip', (req, res) => {
  try {
    const parsed = skipRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new GameError('INVALID_TOKEN', 'That skip could not be read.', 400);
    }

    res.json(applySkip(parsed.data.sessionToken));
  } catch (error) {
    sendError(res, error);
  }
});
