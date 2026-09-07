/**
 * The game loop. Routes parse and shape; this decides.
 *
 * The invariant this file exists to hold: the answer leaves the server only once
 * `finished` is true. Everything else — verdicts, attempt counts, the token — is
 * safe to hand over, and the answer is not, in any field, in any shape.
 */
import { randomInt } from 'node:crypto';
import { STAGES_MS, DECADES, computeVerdict, isGameFinished } from '@bs/shared';
import type { Attempt, DecadeKey, GameStateResponse, GuessResponse } from '@bs/shared';
import { config } from '../config';
import { GameError } from '../errors';
import { findSong, playableCatalog } from './catalog';
import { createDailyPicker, istDayIndex } from './daily';
import { createSessionCodec } from './session';
import type { SessionPayload } from './session';

const sessions = createSessionCodec(config.SESSION_SECRET);
const daily = createDailyPicker(config.DAILY_SALT, playableCatalog);

const NO_SONGS = 'No songs are ready to play yet.';

function isFinished(payload: SessionPayload): boolean {
  return isGameFinished(payload.attempts);
}

/** The reveal: full metadata plus the outbound link, so the preview does its job. */
function answerFor(payload: SessionPayload): GameStateResponse['answer'] {
  const song = findSong(payload.songId);
  if (song === undefined) return null;

  const { popularity: _popularity, audio, ...meta } = song;
  // Assigned conditionally rather than always, because exactOptionalPropertyTypes
  // distinguishes an absent providerUrl from one explicitly set to undefined.
  return audio?.providerUrl === undefined
    ? meta
    : { ...meta, providerUrl: audio.providerUrl };
}

function toState(payload: SessionPayload, sessionToken: string): GameStateResponse {
  const finished = isFinished(payload);
  return {
    mode: payload.mode,
    sessionToken,
    dayIndex: payload.dayIndex,
    stagesMs: STAGES_MS,
    attempts: payload.attempts,
    finished,
    answer: finished ? answerFor(payload) : null,
  };
}

function issue(payload: SessionPayload): GameStateResponse {
  return toState(payload, sessions.encode(payload));
}

/** The songId a valid token points at, for the audio proxy. Null if it is not ours. */
export function songIdForToken(token: string): string | null {
  return sessions.decode(token)?.songId ?? null;
}

/**
 * The songId a valid token points at, but only once that game is over.
 *
 * Cover art for a film soundtrack usually has the film's name printed on it, so it
 * is the answer in image form and falls under the rule in CLAUDE.md. This is the
 * deliberate opposite of `songIdForToken`, which the audio route uses precisely
 * because it must not care how far along a game is.
 */
export function finishedSongIdForToken(token: string): string | null {
  const payload = sessions.decode(token);
  if (payload === null || !isFinished(payload)) return null;
  return payload.songId;
}

export function startDaily(existingToken?: string): GameStateResponse {
  const today = istDayIndex(new Date());

  if (existingToken !== undefined) {
    const resumed = sessions.decode(existingToken);
    // A daily token goes stale when the IST day rolls over, so the check is the
    // day rather than a TTL: what expired is the puzzle, not the clock.
    if (resumed !== null && resumed.mode === 'daily' && resumed.dayIndex === today) {
      return toState(resumed, existingToken);
    }
  }

  const song = daily.songFor(today);
  if (song === null) throw new GameError('INTERNAL', NO_SONGS, 503);

  return issue({
    mode: 'daily',
    songId: song.songId,
    attempts: [],
    dayIndex: today,
    issuedAt: Date.now(),
  });
}

export function startPractice(decade?: DecadeKey): GameStateResponse {
  let pool = playableCatalog;

  if (decade !== undefined && decade !== 'all') {
    const decadeConfig = DECADES.find((d) => d.key === decade);
    if (decadeConfig !== undefined && decadeConfig.minYear !== null && decadeConfig.maxYear !== null) {
      const { minYear, maxYear } = decadeConfig;
      pool = playableCatalog.filter((s) => s.year >= minYear && s.year <= maxYear);
    }
  }

  if (pool.length === 0) {
    throw new GameError('INTERNAL', 'No songs available for that decade. Try a different filter.', 404);
  }

  const song = pool[randomInt(Math.max(pool.length, 1))];
  if (song === undefined) throw new GameError('INTERNAL', NO_SONGS, 503);

  return issue({
    mode: 'practice',
    songId: song.songId,
    attempts: [],
    dayIndex: null,
    issuedAt: Date.now(),
  });
}

function openGame(token: string): SessionPayload {
  const payload = sessions.decode(token);
  if (payload === null) {
    throw new GameError(
      'INVALID_TOKEN',
      'That game is no longer valid. Start a new one.',
      400,
    );
  }
  if (isFinished(payload)) {
    throw new GameError('GAME_FINISHED', 'This game is already over.', 409);
  }
  return payload;
}

function advance(payload: SessionPayload, attempt: Attempt): GuessResponse {
  const next: SessionPayload = { ...payload, attempts: [...payload.attempts, attempt] };
  return { ...issue(next), verdict: attempt.verdict };
}

export function applyGuess(token: string, songId: string): GuessResponse {
  const payload = openGame(token);

  // The full catalog, not just the playable slice: a song without a clip is still
  // in the autocomplete list, so it must still be guessable.
  const guess = findSong(songId);
  if (guess === undefined) {
    throw new GameError('UNKNOWN_SONG', 'That song is not in the catalog.', 400);
  }

  const answer = findSong(payload.songId);
  if (answer === undefined) {
    // The catalog changed under a live game. Not the player's problem to decode.
    throw new GameError('INTERNAL', 'That game refers to a song we no longer have.', 500);
  }

  return advance(payload, { songId, verdict: computeVerdict(answer, guess) });
}

export function applySkip(token: string): GuessResponse {
  return advance(openGame(token), { songId: null, verdict: 'SKIPPED' });
}
