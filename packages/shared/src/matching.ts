import type { SongMeta, Verdict } from './types';
import { normalize } from './normalize';

/**
 * Score one guess against the answer.
 *
 * Precedence is strict: correct, then film, then singer. A guess sharing both
 * film and singer reports SAME_FILM because the film is the stronger hint.
 */
export function computeVerdict(answer: SongMeta, guess: SongMeta): Verdict {
  if (guess.songId === answer.songId) return 'CORRECT';
  if (normalize(guess.film) === normalize(answer.film)) return 'SAME_FILM';

  const answerSingers = new Set(answer.singers.map(normalize));
  if (guess.singers.some((singer) => answerSingers.has(normalize(singer)))) {
    return 'SAME_SINGER';
  }

  return 'WRONG';
}
