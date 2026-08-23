import { describe, expect, it } from 'vitest';
import { MIN_CLIP_MS, SILENT_OPENING_DB, classifyClip } from './audio';

/**
 * The classifier decides whether a clip is fit to play. It is pure so these cases
 * need no network and no codec; the ffmpeg calls that produce its input are
 * exercised by running `npm run measure:catalog` for real.
 */

const healthy = { reachable: true, durationMs: 29_000, openingMeanDb: -21 };

describe('classifyClip', () => {
  it('accepts a full-length clip that opens loud', () => {
    expect(classifyClip(healthy).verdict).toBe('usable');
  });

  it('rejects a clip whose URL has died', () => {
    const { verdict, note } = classifyClip({
      reachable: false,
      durationMs: null,
      openingMeanDb: null,
    });
    expect(verdict).toBe('unreachable');
    expect(note).toMatch(/re-resolve/);
  });

  // Preview URLs rot, so unreachable outranks everything: there is nothing to
  // measure and the fix is different from every other failure here.
  it('reports unreachable even when a stale measurement is passed in', () => {
    expect(
      classifyClip({ reachable: false, durationMs: 29_000, openingMeanDb: -21 }).verdict,
    ).toBe('unreachable');
  });

  it('reports a clip ffmpeg could not read as unmeasured', () => {
    const { verdict, note } = classifyClip({
      ...healthy,
      durationMs: null,
      openingMeanDb: null,
    });
    expect(verdict).toBe('unmeasured');
    expect(note).toMatch(/length or its opening volume/);
  });

  // The bug this whole check exists for: 0.1s of a fade-in is 0.1s of nothing.
  it('rejects a clip that opens on near-silence', () => {
    const { verdict, note } = classifyClip({ ...healthy, openingMeanDb: -91 });
    expect(verdict).toBe('silent-opening');
    expect(note).toMatch(/unwinnable/);
  });

  it('treats the silence threshold as inclusive of the quiet side only', () => {
    expect(classifyClip({ ...healthy, openingMeanDb: SILENT_OPENING_DB }).verdict).toBe(
      'usable',
    );
    expect(
      classifyClip({ ...healthy, openingMeanDb: SILENT_OPENING_DB - 0.1 }).verdict,
    ).toBe('silent-opening');
  });

  it('rejects a clip shorter than the longest stage', () => {
    expect(classifyClip({ ...healthy, durationMs: MIN_CLIP_MS - 1 }).verdict).toBe(
      'too-short',
    );
    expect(classifyClip({ ...healthy, durationMs: MIN_CLIP_MS }).verdict).toBe('usable');
  });

  // A short clip that also opens on silence is reported as the silence problem,
  // because that is the one a player would experience first.
  it('reports silence ahead of length', () => {
    expect(
      classifyClip({ reachable: true, durationMs: 1000, openingMeanDb: -91 }).verdict,
    ).toBe('silent-opening');
  });

  // Half a measurement is not a pass. If the volume check did not run we cannot
  // say the first stage is audible, so the clip is held rather than accepted.
  it('reports unmeasured when only the opening volume is missing', () => {
    const { verdict, note } = classifyClip({ ...healthy, openingMeanDb: null });
    expect(verdict).toBe('unmeasured');
    expect(note).toMatch(/opening volume/);
  });
});
