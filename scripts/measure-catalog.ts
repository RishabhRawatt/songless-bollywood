/**
 * Measure the clips already in the catalog.
 *
 *   npm run measure:catalog              # measure, correct durations, report
 *   npm run measure:catalog -- --dry-run # report only, write nothing
 *   npm run measure:catalog -- --drop-unusable
 *
 * `resolve:catalog` decides *which recording* a song points at, and that needs a
 * human. This script only asks whether the clip we already chose is technically
 * fit to play: is the URL still alive, how long is it really, and does it open on
 * silence. Those are measurements, so they can be corrected without anyone
 * listening again.
 *
 * It never changes a song's URL, provider id, or `verifiedAt`. `verifiedAt` means
 * "a human approved this recording on this date" and measuring is not approving.
 *
 * ffmpeg is required. Without it there is nothing to do, so it exits rather than
 * pretending.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  MIN_CLIP_MS,
  classifyClip,
  hasFfmpeg,
  openingMeanDb,
  previewDurationMs,
} from './lib/audio';
import type { ClipVerdict } from './lib/audio';
import { OUT_DIR, readCatalogFile, writeCatalogFile } from './lib/catalog-file';
import { probeClip } from './lib/providers';

const REPORT_FILENAME = 'measure-report.md';

type Row = {
  songId: string;
  title: string;
  film: string;
  verdict: ClipVerdict;
  note: string;
  storedMs: number;
  measuredMs: number | null;
  openingMeanDb: number | null;
  corrected: boolean;
  dropped: boolean;
};

function report(rows: Row[], dropped: number, dryRun: boolean): string {
  const count = (verdict: ClipVerdict) =>
    rows.filter((r) => r.verdict === verdict).length;
  const corrected = rows.filter((r) => r.corrected).length;

  const lines = [
    '# Clip measurement',
    '',
    `Generated ${new Date().toISOString()}.`,
    `${rows.length} clips measured, ${count('usable')} usable, ${corrected} duration(s) corrected.`,
    '',
    dryRun
      ? 'Dry run: the catalog was not written.'
      : `${dropped} unusable clip(s) removed from the catalog.`,
    '',
    `A clip must be at least ${MIN_CLIP_MS}ms, since that is the longest window the`,
    'game ever plays, and must not open on near-silence, since the first stage is a',
    'tenth of a second.',
    '',
    '| Verdict | Song | Film | Stored | Measured | Opening dB | Note |',
    '|---|---|---|---|---|---|---|',
    ...rows.map(
      (r) =>
        `| ${r.verdict} | ${r.title} | ${r.film} | ${r.storedMs}ms | ${r.measuredMs === null ? '—' : `${r.measuredMs}ms`} | ${r.openingMeanDb ?? '—'} | ${r.note} |`,
    ),
  ];

  const bad = rows.filter((r) => r.verdict !== 'usable');
  if (bad.length > 0) {
    lines.push('', '## Not fit to play', '');
    for (const r of bad) {
      lines.push(`### ${r.title} — ${r.film}`, '');
      lines.push(`- \`${r.songId}\``, `- ${r.note}`);
      lines.push(
        r.dropped
          ? '- the audio block was removed, so this song is no longer eligible'
          : '- still in the catalog; re-resolve it or re-run with `--drop-unusable`',
      );
      lines.push('');
    }
  }

  return `${lines.join('\n')}\n`;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const dryRun = argv.includes('--dry-run');
  const dropUnusable = argv.includes('--drop-unusable');

  if (!(await hasFfmpeg())) {
    console.error('ffmpeg is not installed, and this script does nothing without it.');
    console.error('  Windows:  winget install ffmpeg   (or: winget install Gyan.FFmpeg)');
    console.error('Then open a new terminal so PATH is picked up.');
    process.exit(1);
  }

  const file = readCatalogFile();
  const withAudio = file.songs.filter((song) => song.audio !== undefined);

  console.log(`Measuring ${withAudio.length} of ${file.songs.length} songs.`);
  console.log('');

  const rows: Row[] = [];
  let dropped = 0;

  for (const song of file.songs) {
    const audio = song.audio;
    if (audio === undefined) continue;

    const probe = await probeClip(audio.url);
    const measuredMs = probe.reachable ? await previewDurationMs(audio.url) : null;
    const meanDb = probe.reachable ? await openingMeanDb(audio.url) : null;

    const { verdict, note } = classifyClip({
      reachable: probe.reachable,
      durationMs: measuredMs,
      openingMeanDb: meanDb,
    });

    // Only `durationMs` is ever rewritten. The URL, the provider id and
    // `verifiedAt` are a human's decision about which recording this is, and
    // measuring a clip is not the same as approving it.
    let corrected = false;
    if (measuredMs !== null && measuredMs !== audio.durationMs) {
      song.audio = { ...audio, durationMs: measuredMs };
      corrected = true;
    }

    const dropThis = dropUnusable && verdict !== 'usable';
    if (dropThis) {
      delete song.audio;
      dropped += 1;
    }

    console.log(
      `${verdict === 'usable' ? 'OK  ' : 'BAD '} ${song.title} — ${song.film}: ${note}${
        corrected ? ` (was ${audio.durationMs}ms)` : ''
      }${dropThis ? ' [dropped]' : ''}`,
    );

    rows.push({
      songId: song.songId,
      title: song.title,
      film: song.film,
      verdict,
      note,
      storedMs: audio.durationMs,
      measuredMs,
      openingMeanDb: meanDb,
      corrected,
      dropped: dropThis,
    });
  }

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(join(OUT_DIR, REPORT_FILENAME), report(rows, dropped, dryRun), 'utf8');

  const usable = rows.filter((r) => r.verdict === 'usable').length;
  const corrections = rows.filter((r) => r.corrected).length;
  const playable = file.songs.filter((song) => song.audio !== undefined).length;

  console.log('');
  console.log(`${usable}/${rows.length} usable, ${corrections} duration(s) corrected.`);
  console.log(`Report: scripts/out/${REPORT_FILENAME}`);

  if (dryRun) {
    console.log('');
    console.log('Dry run: catalog.json not written.');
  } else if (corrections > 0 || dropped > 0) {
    const backup = writeCatalogFile(file);
    console.log('');
    console.log(`Wrote apps/api/src/data/catalog.json (backup: ${backup}).`);
    console.log(`Catalog is now ${playable}/${file.songs.length} playable.`);
    console.log('Commit the catalog on its own, then restart the API.');
  } else {
    console.log('');
    console.log('Nothing to correct; catalog.json left alone.');
  }

  const unusable = rows.length - usable;
  if (unusable > 0) {
    console.log('');
    console.log(
      `${unusable} clip(s) are not fit to play. Read the report, then either re-resolve`,
    );
    console.log('them or re-run with --drop-unusable to take them out of rotation.');
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error('measure:catalog failed:', error);
  process.exit(1);
});
