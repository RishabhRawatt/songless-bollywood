/**
 * Reading and writing apps/api/src/data/catalog.json.
 *
 * The catalog is the one file in this repo a bad script can genuinely ruin, so
 * every write goes through here: validated first, backed up second, formatted
 * predictably so the diff stays readable.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

import { catalogSongSchema } from '../../packages/shared/src/types';
import type { CatalogSong } from '../../packages/shared/src/types';

const here = dirname(fileURLToPath(import.meta.url));
export const CATALOG_PATH = join(
  here,
  '..',
  '..',
  'apps',
  'api',
  'src',
  'data',
  'catalog.json',
);
export const OUT_DIR = join(here, '..', 'out');

const catalogFileSchema = z.object({
  version: z.number().int().positive(),
  /** Editor-facing note kept in the file itself; preserved on every write. */
  _comment: z.string().optional(),
  songs: z.array(catalogSongSchema),
});
export type CatalogFile = z.infer<typeof catalogFileSchema>;

export function readCatalogFile(): CatalogFile {
  const raw = readFileSync(CATALOG_PATH, 'utf8');
  const file = catalogFileSchema.parse(JSON.parse(raw));
  assertUniqueSongIds(file.songs);
  return file;
}

/**
 * Same hash the API reports at /api/health, so a decisions file can tell whether
 * it was generated against the catalog currently on disk.
 *
 * Deliberately duplicated from apps/api/src/services/catalog.ts rather than
 * shared: the shared package is bundled for the browser and must not import
 * node:crypto. If you change one, change both.
 */
export function catalogHash(): string {
  const raw = readFileSync(CATALOG_PATH, 'utf8');
  return `sha256:${createHash('sha256').update(raw).digest('hex').slice(0, 16)}`;
}

export function assertUniqueSongIds(songs: CatalogSong[]): void {
  const seen = new Set<string>();
  for (const song of songs) {
    if (seen.has(song.songId)) throw new Error(`Duplicate songId: ${song.songId}`);
    seen.add(song.songId);
  }
}

/**
 * JSON.stringify puts every array element on its own line, which turns a
 * one-singer list into three lines and makes catalog diffs unreadable. Collapse
 * short all-string arrays back onto one line.
 */
function collapseShortStringArrays(json: string): string {
  return json.replace(
    /\[\n\s+((?:"(?:[^"\\]|\\.)*"(?:,\n\s+)?)+)\n\s+\]/g,
    (whole, inner: string) => {
      const collapsed = `[${inner.replace(/,\n\s+/g, ', ').trim()}]`;
      return collapsed.length <= 80 ? collapsed : whole;
    },
  );
}

export function serializeCatalog(file: CatalogFile): string {
  const validated = catalogFileSchema.parse(file);
  assertUniqueSongIds(validated.songs);
  return `${collapseShortStringArrays(JSON.stringify(validated, null, 2))}\n`;
}

/** Writes the catalog and returns the path of the backup it took first. */
export function writeCatalogFile(file: CatalogFile): string {
  const next = serializeCatalog(file);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = join(OUT_DIR, `catalog.backup.${stamp}.json`);

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(backupPath, readFileSync(CATALOG_PATH, 'utf8'), 'utf8');
  writeFileSync(CATALOG_PATH, next, 'utf8');
  return backupPath;
}
