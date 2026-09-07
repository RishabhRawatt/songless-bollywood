import { Router } from 'express';
import { guessRequestSchema, skipRequestSchema, DECADES } from '@bs/shared';
import type { DecadeKey } from '@bs/shared';
import { GameError, sendError } from '../errors';
import { applyGuess, applySkip, startDaily, startPractice } from '../services/game';

export const gameRouter = Router();

const validDecades = new Set<string>(DECADES.map((d) => d.key));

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

gameRouter.get('/game/practice', (req, res) => {
  try {
    const raw = req.query['decade'];
    const decade =
      typeof raw === 'string' && validDecades.has(raw) ? (raw as DecadeKey) : undefined;
    res.json(startPractice(decade));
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
