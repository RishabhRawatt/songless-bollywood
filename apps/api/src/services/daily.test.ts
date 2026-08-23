import { describe, expect, it } from 'vitest';
import { createDailyPicker, istDayIndex } from './daily';
import type { PlayableSong } from '@bs/shared';

/**
 * docs/07-conventions.md requires a test that the daily permutation is stable for
 * a given day and salt. An unstable permutation is the worst class of bug here: it
 * changes the answer under a player mid-game and nothing else would notice.
 */
const SALT = 'test-salt-that-is-at-least-32-characters-long';
const OTHER_SALT = 'a-different-salt-of-entirely-sufficient-length';

function playable(songId: string): PlayableSong {
  return {
    songId,
    title: songId,
    film: 'Some Film',
    year: 2013,
    singers: ['Some Singer'],
    musicDirector: 'Some Composer',
    aliases: [],
    popularity: 1,
    audio: {
      source: 'itunes',
      url: 'https://example.test/clip.m4a',
      providerTrackId: '1',
      durationMs: 30_000,
      verifiedAt: '2026-08-22',
    },
  };
}

const pool = Array.from({ length: 15 }, (_, i) =>
  playable(`song-${String(i).padStart(2, '0')}`),
);
const picker = createDailyPicker(SALT, pool);

describe('istDayIndex', () => {
  it('counts from the epoch date', () => {
    // Midday IST on the epoch date itself is day 0.
    expect(istDayIndex(new Date('2026-01-01T06:30:00Z'))).toBe(0);
    expect(istDayIndex(new Date('2026-01-02T06:30:00Z'))).toBe(1);
  });

  it('rolls over at midnight IST, not midnight UTC', () => {
    // 18:29Z is 23:59 IST on the 23rd; one minute later it is the 24th. If this
    // ever reads 18:30Z as still the 23rd, the boundary has drifted to UTC.
    expect(istDayIndex(new Date('2026-08-23T18:29:00Z'))).toBe(
      istDayIndex(new Date('2026-08-23T12:00:00Z')),
    );
    expect(istDayIndex(new Date('2026-08-23T18:30:00Z'))).toBe(
      istDayIndex(new Date('2026-08-23T18:29:00Z')) + 1,
    );
  });

  it('does not advance at midnight UTC', () => {
    // 23:00Z on the 23rd and 01:00Z on the 24th are both the 24th in IST.
    expect(istDayIndex(new Date('2026-08-23T23:00:00Z'))).toBe(
      istDayIndex(new Date('2026-08-24T01:00:00Z')),
    );
  });
});

describe('createDailyPicker', () => {
  it('is stable for a given salt and cycle', () => {
    const first = createDailyPicker(SALT, pool).orderFor(7);
    const second = createDailyPicker(SALT, pool).orderFor(7);

    expect(second).toEqual(first);
  });

  it('is stable regardless of the order songs arrive in', () => {
    // The permutation must come from the salt, so reordering catalog.json must not
    // move the answer.
    const reversed = createDailyPicker(SALT, [...pool].reverse());

    expect(reversed.orderFor(3)).toEqual(picker.orderFor(3));
  });

  it('produces a different order for a different salt', () => {
    expect(createDailyPicker(OTHER_SALT, pool).orderFor(0)).not.toEqual(
      picker.orderFor(0),
    );
  });

  it('produces a different order for a different cycle', () => {
    expect(picker.orderFor(1)).not.toEqual(picker.orderFor(0));
  });

  it('actually shuffles', () => {
    // A no-op shuffle would pass every "is a permutation" check.
    expect(picker.orderFor(0)).not.toEqual(pool.map((song) => song.songId));
  });

  it('is a true permutation, losing and duplicating nothing', () => {
    const order = picker.orderFor(4);

    expect(order).toHaveLength(pool.length);
    expect([...order].sort()).toEqual(pool.map((song) => song.songId).sort());
  });

  it('never repeats a song inside one cycle', () => {
    const cycle = Array.from(
      { length: pool.length },
      (_, day) => picker.songFor(day)?.songId,
    );

    expect(new Set(cycle).size).toBe(pool.length);
  });

  it('reorders rather than repeats at the cycle boundary', () => {
    const firstCycle = Array.from(
      { length: pool.length },
      (_, d) => picker.songFor(d)?.songId,
    );
    const secondCycle = Array.from(
      { length: pool.length },
      (_, d) => picker.songFor(pool.length + d)?.songId,
    );

    expect(secondCycle).not.toEqual(firstCycle);
    expect([...secondCycle].sort()).toEqual([...firstCycle].sort());
  });

  it('returns null when nothing is playable', () => {
    expect(createDailyPicker(SALT, []).songFor(12)).toBeNull();
  });

  it('does not fall off the start for a day before the epoch', () => {
    // A wrong clock should still get a playable song rather than a crash.
    expect(createDailyPicker(SALT, pool).songFor(-5)).not.toBeNull();
  });

  it('spreads answers across the pool rather than favouring one song', () => {
    // Guards the keystream: a broken bounded random could return 0 every time and
    // still pass the permutation checks above.
    const counts = new Map<string, number>();
    for (let day = 0; day < pool.length * 8; day += 1) {
      const songId = picker.songFor(day)?.songId ?? 'none';
      counts.set(songId, (counts.get(songId) ?? 0) + 1);
    }

    expect(counts.size).toBe(pool.length);
    expect([...counts.values()].every((count) => count === 8)).toBe(true);
  });
});
