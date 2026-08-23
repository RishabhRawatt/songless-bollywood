/**
 * Clip inspection that needs ffmpeg. Everything here degrades to `null` when
 * ffmpeg is absent, because curation must still work without it - it just loses
 * the checks that matter most.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { MAX_STAGE_MS } from '../../packages/shared/src/game';

const execFileAsync = promisify(execFile);

/** Below this, the opening is effectively silent and the 0.1s stage is unwinnable. */
export const SILENT_OPENING_DB = -45;

export async function hasFfmpeg(): Promise<boolean> {
  try {
    await execFileAsync('ffmpeg', ['-version'], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Mean volume of the opening window, in dB.
 *
 * This guards the worst bug this game can ship: a clip that fades in from
 * silence gives the player 0.1s of nothing, so the first stage is pure luck.
 */
export async function openingMeanDb(
  url: string,
  windowSeconds = 0.2,
): Promise<number | null> {
  try {
    const { stderr } = await execFileAsync(
      'ffmpeg',
      [
        '-hide_banner',
        '-t',
        String(windowSeconds),
        '-i',
        url,
        '-af',
        'volumedetect',
        '-f',
        'null',
        '-',
      ],
      { timeout: 30_000 },
    );
    const match = /mean_volume:\s*(-?\d+(?:\.\d+)?) dB/.exec(stderr);
    return match?.[1] === undefined ? null : Number(match[1]);
  } catch {
    return null;
  }
}

/** Measured length of the preview clip, which is not the length of the track. */
export async function previewDurationMs(url: string): Promise<number | null> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=nw=1:nk=1',
        url,
      ],
      { timeout: 30_000 },
    );
    const seconds = Number(stdout.trim());
    if (Number.isFinite(seconds) && seconds > 0) return Math.round(seconds * 1000);
  } catch {
    // ffprobe missing or refused the URL; try ffmpeg's own header dump instead.
  }

  try {
    const { stderr } = await execFileAsync(
      'ffmpeg',
      ['-hide_banner', '-i', url, '-f', 'null', '-'],
      {
        timeout: 30_000,
      },
    );
    const match = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
    if (!match) return null;
    const [, h = '0', m = '0', s = '0'] = match;
    return Math.round((Number(h) * 3600 + Number(m) * 60 + Number(s)) * 1000);
  } catch {
    return null;
  }
}

/**
 * A clip has to be at least as long as the last stage plays, or the final reveal
 * runs off the end of the audio.
 */
export const MIN_CLIP_MS = MAX_STAGE_MS;

export type ClipMeasurement = {
  reachable: boolean;
  durationMs: number | null;
  openingMeanDb: number | null;
};

export type ClipVerdict =
  'usable' | 'unreachable' | 'unmeasured' | 'silent-opening' | 'too-short';

/**
 * Turn a measurement into a verdict.
 *
 * Pure, and separate from the ffmpeg calls, so the rules that decide whether a
 * clip is fit to play can be tested without a network or a codec. Order is by
 * severity: a clip we cannot fetch is a worse problem than one that opens quietly.
 */
export function classifyClip(measurement: ClipMeasurement): {
  verdict: ClipVerdict;
  note: string;
} {
  const { reachable, durationMs, openingMeanDb } = measurement;

  if (!reachable) {
    return {
      verdict: 'unreachable',
      note: 'the preview URL no longer serves audio - re-resolve this song',
    };
  }
  // Both measurements have to exist. A clip we could not check is not the same as
  // a clip that passed, and this project would rather drop a song than ship one
  // whose first stage might be silence.
  if (durationMs === null || openingMeanDb === null) {
    const missing = [
      durationMs === null ? 'its length' : null,
      openingMeanDb === null ? 'its opening volume' : null,
    ].filter((part): part is string => part !== null);
    return {
      verdict: 'unmeasured',
      note: `ffmpeg could not read ${missing.join(' or ')}`,
    };
  }
  if (openingMeanDb < SILENT_OPENING_DB) {
    return {
      verdict: 'silent-opening',
      note: `opens at ${openingMeanDb} dB - the 0.1s stage would be unwinnable`,
    };
  }
  if (durationMs < MIN_CLIP_MS) {
    return {
      verdict: 'too-short',
      note: `${durationMs}ms is shorter than the ${MIN_CLIP_MS}ms final stage`,
    };
  }
  return { verdict: 'usable', note: `${durationMs}ms, opens at ${openingMeanDb} dB` };
}
