/**
 * Player statistics stored in localStorage.
 *
 * Every completed game is recorded here. The server knows nothing about this —
 * stats are purely local, and losing localStorage just resets the counters.
 */
import { MAX_ATTEMPTS } from '@bs/shared';

const STORAGE_KEY = 'bs:stats';

export type GameResult = {
  /** Day index for daily games, null for practice. */
  dayIndex: number | null;
  /** How many attempts were used (1-6). */
  attemptsUsed: number;
  /** Whether the player guessed correctly. */
  won: boolean;
  /** 'daily' or 'practice'. */
  mode: 'daily' | 'practice';
  /** Unix timestamp so streaks can be computed chronologically. */
  timestamp: number;
};

export type PlayerStats = {
  /** Total games played. */
  played: number;
  /** Total wins. */
  wins: number;
  /** Win percentage (0–100). */
  winPct: number;
  /** Current consecutive daily wins. */
  currentStreak: number;
  /** Best-ever consecutive daily wins. */
  maxStreak: number;
  /** Distribution of wins by attempt number (1-indexed, 0 for index padding).
   *  Index 0 is unused; index 1 = guessed in 1; index MAX_ATTEMPTS = guessed in MAX_ATTEMPTS. */
  distribution: number[];
  /** Total losses (exhausted all attempts or practice losses). */
  losses: number;
};

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

function readResults(): GameResult[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GameResult[]) : [];
  } catch {
    return [];
  }
}

function writeResults(results: GameResult[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(results));
  } catch {
    // Private-mode Safari, full quota, etc. Stats are a convenience.
  }
}

// ---------------------------------------------------------------------------
// Recording
// ---------------------------------------------------------------------------

/**
 * Record a finished game. Idempotent for daily games — a second call with the
 * same dayIndex is silently ignored so page refreshes don't double-count.
 */
export function recordResult(result: GameResult): void {
  const existing = readResults();

  // Deduplicate daily games by dayIndex.
  if (
    result.dayIndex !== null &&
    existing.some((r) => r.dayIndex === result.dayIndex && r.mode === 'daily')
  ) {
    return;
  }

  writeResults([...existing, result]);
}

// ---------------------------------------------------------------------------
// Computation
// ---------------------------------------------------------------------------

/** Compute stats from the stored results, optionally filtered by mode. */
export function computeStats(mode?: 'daily' | 'practice'): PlayerStats {
  const all = readResults();
  const results = mode === undefined ? all : all.filter((r) => r.mode === mode);

  const played = results.length;
  const wins = results.filter((r) => r.won).length;
  const losses = played - wins;
  const winPct = played === 0 ? 0 : Math.round((wins / played) * 100);

  // Distribution: index 1 through MAX_ATTEMPTS.
  const distribution = new Array<number>(MAX_ATTEMPTS + 1).fill(0);
  for (const r of results) {
    if (r.won && r.attemptsUsed >= 1 && r.attemptsUsed <= MAX_ATTEMPTS) {
      distribution[r.attemptsUsed]++;
    }
  }

  // Streaks are daily-only, sorted by dayIndex.
  const dailyResults = all
    .filter((r) => r.mode === 'daily' && r.dayIndex !== null)
    .sort((a, b) => (a.dayIndex ?? 0) - (b.dayIndex ?? 0));

  let currentStreak = 0;
  let maxStreak = 0;
  let streak = 0;

  for (const r of dailyResults) {
    if (r.won) {
      streak++;
      maxStreak = Math.max(maxStreak, streak);
    } else {
      streak = 0;
    }
  }
  // Current streak is the streak that includes the most recent game.
  currentStreak = streak;

  return { played, wins, winPct, currentStreak, maxStreak, distribution, losses };
}
