/**
 * Write approved clips from the decisions file into the catalog.
 *
 *   npm run promote:catalog -- --dry-run   # show what would change
 *   npm run promote:catalog
 *   npm run promote:catalog -- --decisions=path/to/other-decisions.json
 *
 * Only decisions whose `status` is `approve` are applied, and only if the clip
 * was reachable. The catalog is validated before it is written and the previous
 * version is copied to scripts/out/ first.
 *
 * Commit the catalog change on its own, separate from code - see
 * docs/07-conventions.md. A bad entry has to be revertable by itself.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { audioRefSchema } from '../packages/shared/src/types';
import type { AudioRef } from '../packages/shared/src/types';
import {
  catalogHash,
  OUT_DIR,
  readCatalogFile,
  serializeCatalog,
  writeCatalogFile,
} from './lib/catalog-file';
import { DECISIONS_FILENAME, decisionsFileSchema } from './lib/decisions';

/**
 * Fallback clip length when ffmpeg was not available to measure one. iTunes
 * previews are around 30 seconds; this is an assumption, not a measurement,
 * which is why promoting without ffmpeg prints a warning.
 */
const NOMINAL_PREVIEW_MS = 30_000;

function main(): void {
  const argv = process.argv.slice(2);
  const dryRun = argv.includes('--dry-run');
  const override = argv
    .find((a) => a.startsWith('--decisions='))
    ?.slice('--decisions='.length);

  const decisionsPath = override ?? join(OUT_DIR, DECISIONS_FILENAME);
  let decisionsRaw: string;
  try {
    decisionsRaw = readFileSync(decisionsPath, 'utf8');
  } catch {
    console.error(`No decisions file at ${decisionsPath}.`);
    console.error('Run `npm run resolve:catalog` first.');
    process.exit(1);
  }

  const decisionsFile = decisionsFileSchema.parse(JSON.parse(decisionsRaw));
  const file = readCatalogFile();
  const byId = new Map(file.songs.map((song) => [song.songId, song]));

  if (decisionsFile.catalogHash !== catalogHash()) {
    console.log('Note: the catalog has changed since these decisions were generated.');
    console.log(
      'Song ids are stable, so this is usually fine - but check the review sheet.',
    );
    console.log('');
  }

  const approved = decisionsFile.decisions.filter((d) => d.status === 'approve');
  const applied: string[] = [];
  const skipped: string[] = [];
  let unmeasured = 0;

  for (const decision of approved) {
    const song = byId.get(decision.songId);
    if (!song) {
      skipped.push(`${decision.songId}: not in the catalog any more`);
      continue;
    }
    if (decision.audio === null) {
      skipped.push(`${decision.songId}: approved but has no clip`);
      continue;
    }
    if (!decision.audio.reachable) {
      skipped.push(`${decision.songId}: clip was not fetchable when resolved`);
      continue;
    }

    if (decision.audio.previewDurationMs === null) unmeasured += 1;

    const audio: AudioRef = audioRefSchema.parse({
      source: decision.audio.source,
      url: decision.audio.url,
      providerTrackId: decision.audio.providerTrackId,
      durationMs: decision.audio.previewDurationMs ?? NOMINAL_PREVIEW_MS,
      verifiedAt: new Date().toISOString().slice(0, 10),
      ...(decision.audio.providerUrl === null
        ? {}
        : { providerUrl: decision.audio.providerUrl }),
    });

    const replacing = song.audio !== undefined;
    song.audio = audio;
    applied.push(`${song.songId} ${replacing ? '(replaced)' : ''}`.trim());
  }

  // Validates and throws before anything is written.
  const serialized = serializeCatalog(file);
  const playable = file.songs.filter((song) => song.audio !== undefined).length;

  for (const line of applied) console.log(`  + ${line}`);
  for (const line of skipped) console.log(`  ! ${line}`);

  console.log('');
  console.log(`${applied.length} clips applied, ${skipped.length} skipped.`);
  console.log(`Catalog would now be ${playable}/${file.songs.length} playable.`);

  if (unmeasured > 0) {
    console.log('');
    console.log(
      `${unmeasured} clip(s) have an assumed ${NOMINAL_PREVIEW_MS}ms length because ffmpeg`,
    );
    console.log(
      'was not installed when they were resolved. Install ffmpeg and re-resolve.',
    );
  }

  if (dryRun) {
    console.log('');
    console.log(
      `Dry run: catalog.json not written (${serialized.length} bytes would be).`,
    );
    return;
  }

  if (applied.length === 0) {
    console.log('');
    console.log('Nothing to apply. Approve some entries in the decisions file first.');
    return;
  }

  const backup = writeCatalogFile(file);
  console.log('');
  console.log(`Wrote apps/api/src/data/catalog.json (backup: ${backup}).`);
  console.log('Commit the catalog on its own, then restart the API to pick it up.');
}

try {
  main();
} catch (error: unknown) {
  console.error('promote:catalog failed:', error);
  process.exit(1);
}
