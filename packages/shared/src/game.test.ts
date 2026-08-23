import { describe, expect, it } from 'vitest';
import { MAX_ATTEMPTS, didWin, isGameFinished, unlockedMsFor } from './game';
import type { Attempt, Verdict } from './types';

/**
 * The finish rule, which three separate places now depend on: the server deciding
 * whether to reveal the answer, the client deciding whether to show the reveal, and
 * the artwork route deciding whether the cover image is still a spoiler. A drift
 * between them is not a visual bug, it is a leaked answer.
 */
const attempts = (...verdicts: Verdict[]): Attempt[] =>
  verdicts.map((verdict) => ({ songId: verdict === 'SKIPPED' ? null : 'some-song', verdict }));

describe('didWin', () => {
  it('is false before anything has been guessed', () => {
    expect(didWin([])).toBe(false);
  });

  it('is true when the last attempt is CORRECT', () => {
    expect(didWin(attempts('WRONG', 'SAME_FILM', 'CORRECT'))).toBe(true);
  });

  it('reads the last attempt, not any attempt', () => {
    // A CORRECT can only ever be last, so this is a guard against a rewrite that
    // reaches for `.some()` and quietly makes a lost game look won.
    expect(didWin(attempts('CORRECT', 'WRONG'))).toBe(false);
  });
});

describe('isGameFinished', () => {
  it('is false with attempts still left', () => {
    expect(isGameFinished(attempts('WRONG', 'SKIPPED'))).toBe(false);
  });

  it('is true as soon as the answer is guessed, however early', () => {
    expect(isGameFinished(attempts('WRONG', 'WRONG', 'CORRECT'))).toBe(true);
  });

  it('is true once every attempt is spent without the answer', () => {
    const spent = attempts('WRONG', 'WRONG', 'SKIPPED', 'SAME_SINGER', 'WRONG', 'SAME_FILM');
    expect(spent).toHaveLength(MAX_ATTEMPTS);
    expect(isGameFinished(spent)).toBe(true);
  });

  it('stays true past the limit rather than wrapping', () => {
    // Unreachable through the API, which refuses a guess on a finished game. Asserted
    // anyway because this predicate now gates the artwork route.
    expect(isGameFinished(attempts(...Array<Verdict>(9).fill('WRONG')))).toBe(true);
  });
});

describe('unlockedMsFor', () => {
  it('opens on the 0.1s stage', () => {
    expect(unlockedMsFor(0)).toBe(100);
  });

  it('reaches 8s on the last attempt and does not grow past it', () => {
    expect(unlockedMsFor(MAX_ATTEMPTS - 1)).toBe(8000);
    expect(unlockedMsFor(MAX_ATTEMPTS + 4)).toBe(8000);
  });

  it('treats a negative count as the first stage', () => {
    expect(unlockedMsFor(-1)).toBe(100);
  });
});
