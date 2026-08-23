/**
 * The single source of truth for game rules.
 *
 * Nothing in apps/ may redeclare these values. See docs/07-conventions.md.
 */

/**
 * Audio unlocked at each attempt, in milliseconds, measured from 0:00 of the
 * clip. Playback always restarts at zero, so these are cumulative windows and
 * not offsets. Milliseconds because the first stage is 0.1s and floats in
 * seconds invite rounding bugs.
 */
export const STAGES_MS = [100, 500, 1000, 2000, 4000, 8000] as const;

export const MAX_ATTEMPTS = STAGES_MS.length;

/**
 * Longest window we ever play. Must stay well inside a 30s preview clip.
 *
 * `Math.max` rather than the last element so this is plainly a `number`: indexing
 * a tuple by a computed index types as possibly-undefined under
 * `noUncheckedIndexedAccess`, which every caller would then have to defend
 * against for no reason.
 */
export const MAX_STAGE_MS = Math.max(...STAGES_MS);

/**
 * Day boundary for the daily puzzle. India Standard Time, not UTC — the
 * audience is Indian and a UTC rollover would change the puzzle at 05:30 local.
 */
export const DAILY_TIMEZONE = 'Asia/Kolkata';

/** Day 0 of the daily puzzle sequence, in DAILY_TIMEZONE. */
export const DAILY_EPOCH_ISO_DATE = '2026-01-01';

/**
 * Evaluated in this exact order, first match wins. Film outranks singer because
 * Hindi film songs are recalled by film first, and showing the stronger hint is
 * the friendlier choice. See docs/02-game-design.md.
 */
export const VERDICT_PRECEDENCE = [
  'CORRECT',
  'SAME_FILM',
  'SAME_SINGER',
  'WRONG',
] as const;

/** Share-grid glyphs. Order matches the verdict tokens. */
export const VERDICT_GLYPH = {
  CORRECT: '🟩',
  SAME_FILM: '🟨',
  SAME_SINGER: '🟦',
  WRONG: '🟥',
  SKIPPED: '⬜',
} as const;

/**
 * What a verdict is called on screen.
 *
 * Lives here rather than in apps/web for the reason every verdict string does: the
 * tokens have one home. It is also load-bearing for accessibility —
 * docs/06-design-direction.md forbids communicating a verdict by colour alone, and
 * CORRECT and SAME_FILM are deliberately the same marigold, so this text is the
 * only thing that tells them apart.
 */
export const VERDICT_LABEL = {
  CORRECT: 'Correct',
  SAME_FILM: 'Same film',
  SAME_SINGER: 'Same singer',
  WRONG: 'Wrong',
  SKIPPED: 'Skipped',
} as const;

/** Milliseconds of audio unlocked after `attemptsUsed` attempts. */
export function unlockedMsFor(attemptsUsed: number): number {
  const index = Math.min(Math.max(attemptsUsed, 0), MAX_ATTEMPTS - 1);
  return STAGES_MS[index] ?? STAGES_MS[0];
}
