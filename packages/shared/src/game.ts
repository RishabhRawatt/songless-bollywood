/**
 * The single source of truth for game rules.
 *
 * Nothing in apps/ may redeclare these values. See docs/07-conventions.md.
 */
import type { Attempt } from './types';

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

/** How many rounds make up one practice session. */
export const PRACTICE_ROUNDS = 5;

/** Decade filter options for practice mode. `null` range = no filter. */
export const DECADES = [
  { key: 'all', label: 'All Decades', minYear: null, maxYear: null },
  { key: 'classics', label: 'Classics', minYear: 1950, maxYear: 1989 },
  { key: '90s', label: '90s', minYear: 1990, maxYear: 1999 },
  { key: '2000s', label: '2000s', minYear: 2000, maxYear: 2009 },
  { key: '2010s+', label: '2010s+', minYear: 2010, maxYear: 2099 },
] as const;

export type DecadeKey = (typeof DECADES)[number]['key'];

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
 * marigold and vermilion are one hue apart for a red-green deficient player, so this
 * text is what actually tells the rows apart.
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

/** Whether this attempt list ends in the answer. */
export function didWin(attempts: readonly Attempt[]): boolean {
  return attempts.at(-1)?.verdict === 'CORRECT';
}

/**
 * Whether the game is over: solved, or out of attempts.
 *
 * Lives here because three places need the same answer and they must not drift.
 * The server decides whether to reveal the answer with it, the client decides
 * whether to show the reveal, and the artwork route decides whether the cover
 * image is still a spoiler. A fourth copy written as `attempts.length === 6`
 * would be right today and wrong the moment a stage is added.
 */
export function isGameFinished(attempts: readonly Attempt[]): boolean {
  return didWin(attempts) || attempts.length >= MAX_ATTEMPTS;
}
