/**
 * Which song is today's, and why it cannot be worked out from the client.
 *
 * The whole catalog ships to the browser for autocomplete, so `dayIndex % length`
 * would hand over the next month of answers. Instead the order comes from a
 * permutation seeded with the secret DAILY_SALT, which gives no repeats inside a
 * cycle, a fresh order every cycle, and nothing a client can compute.
 *
 * Known v1 limitation: docs/03-architecture.md wants the catalog snapshot pinned
 * per cycle by content hash, and with no database there is nowhere to store that
 * pin. Adding or dropping a song therefore changes the pool size and reshuffles
 * the current cycle, so today's answer can move. Curate between cycles, or accept
 * the reshuffle. Pinning arrives with Postgres in Phase 4.
 */
import { createHmac } from 'node:crypto';
import { DAILY_EPOCH_ISO_DATE, DAILY_TIMEZONE } from '@bs/shared';
import type { PlayableSong } from '@bs/shared';

const MS_PER_DAY = 86_400_000;

/** The calendar date in DAILY_TIMEZONE, as `YYYY-MM-DD`. */
function zonedDate(now: Date): string {
  // Via Intl rather than adding 5h30m by hand, so the timezone name stays the
  // single statement of intent. formatToParts rather than a locale that happens
  // to print ISO order, so locale data cannot quietly reorder the result.
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: DAILY_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const value = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';

  return `${value('year')}-${value('month')}-${value('day')}`;
}

/**
 * Whole days since DAILY_EPOCH_ISO_DATE, counted in IST.
 *
 * The boundary is IST because the audience is Indian; a UTC rollover would change
 * the puzzle at 05:30 local. Do not "fix" this.
 */
export function istDayIndex(now: Date): number {
  const today = Date.parse(`${zonedDate(now)}T00:00:00Z`);
  const epoch = Date.parse(`${DAILY_EPOCH_ISO_DATE}T00:00:00Z`);
  return Math.round((today - epoch) / MS_PER_DAY);
}

/**
 * Deterministic 32-bit words from a seed: HMAC(seed, counter), consumed four
 * bytes at a time. Math.random would obviously not do — the sequence has to be
 * reproducible for a given salt so the same day yields the same song.
 */
function createKeystream(seed: Buffer): () => number {
  let block = Buffer.alloc(0);
  let offset = 0;
  let counter = 0;

  return function next(): number {
    if (offset + 4 > block.length) {
      block = createHmac('sha256', seed).update(`block:${counter}`).digest();
      counter += 1;
      offset = 0;
    }
    const word = block.readUInt32BE(offset);
    offset += 4;
    return word;
  };
}

/** Uniform integer in [0, bound). Rejection sampled, so the modulo adds no bias. */
function boundedRandom(next: () => number, bound: number): number {
  const limit = Math.floor(0x1_0000_0000 / bound) * bound;
  let word = next();
  while (word >= limit) word = next();
  return word % bound;
}

export type DailyPicker = {
  songFor(dayIndex: number): PlayableSong | null;
  /** Exposed for the stability test, and for debugging a suspicious answer. */
  orderFor(cycle: number): string[];
};

export function createDailyPicker(salt: string, songs: PlayableSong[]): DailyPicker {
  // Sorted by songId so the answer does not move when catalog.json entries are
  // reordered. The order must come from the salt, never from file layout.
  const pool = [...songs].sort((a, b) => a.songId.localeCompare(b.songId));

  function permute(cycle: number): PlayableSong[] {
    const seed = createHmac('sha256', salt).update(`cycle:${cycle}`).digest();
    const next = createKeystream(seed);
    const shuffled = [...pool];

    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = boundedRandom(next, i + 1);
      const atI = shuffled[i];
      const atJ = shuffled[j];
      // Both indices are in range by construction; this satisfies the compiler
      // under noUncheckedIndexedAccess.
      if (atI === undefined || atJ === undefined) continue;
      shuffled[i] = atJ;
      shuffled[j] = atI;
    }

    return shuffled;
  }

  return {
    songFor(dayIndex) {
      if (pool.length === 0) return null;
      // A negative index means the clock is wrong, not that there is a puzzle
      // before the epoch. Clamp rather than wrap into a negative array index.
      const day = Math.max(dayIndex, 0);
      return permute(Math.floor(day / pool.length))[day % pool.length] ?? null;
    },

    orderFor(cycle) {
      return permute(cycle).map((song) => song.songId);
    },
  };
}
