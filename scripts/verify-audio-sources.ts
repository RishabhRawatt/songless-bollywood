/**
 * Phase 0 gate: does enough free Bollywood preview audio actually exist?
 *
 * Run this before building anything. It queries iTunes and Deezer for a spread
 * of well-known Hindi film songs and reports, per song, whether a preview came
 * back, how long it is, what it serves, and - if ffmpeg is installed - whether
 * the opening is silent.
 *
 *   npm run verify:audio
 *
 * Output lands in scripts/out/ as JSON (machine) and Markdown (for listening
 * through and curating). See docs/04-audio-sources.md.
 */
import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

// Imported by relative path rather than the package alias so this diagnostic
// runs even if workspace linking is broken - which is exactly when you need it.
import { normalize } from '../packages/shared/src/normalize';

const execFileAsync = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(here, 'out');

/** Deliberately spread across eras, since older catalog is the likely weak spot. */
const PROBE_LIST: ReadonlyArray<{ title: string; film: string }> = [
  { title: 'Gulabi Aankhen', film: 'The Train' },
  { title: 'Zindagi Ek Safar Hai Suhana', film: 'Andaz' },
  { title: 'Dum Maro Dum', film: 'Hare Rama Hare Krishna' },
  { title: 'Ek Do Teen', film: 'Tezaab' },
  { title: 'Pehla Nasha', film: 'Jo Jeeta Wohi Sikandar' },
  { title: 'Tujhe Dekha To Ye Jaana Sanam', film: 'Dilwale Dulhania Le Jayenge' },
  { title: 'Chaiyya Chaiyya', film: 'Dil Se' },
  { title: 'Kuch Kuch Hota Hai', film: 'Kuch Kuch Hota Hai' },
  { title: 'Kal Ho Naa Ho', film: 'Kal Ho Naa Ho' },
  { title: 'Kajra Re', film: 'Bunty Aur Babli' },
  { title: 'Tere Bina', film: 'Guru' },
  { title: 'Jashn-E-Bahaaraa', film: 'Jodhaa Akbar' },
  { title: 'Pee Loon', film: 'Once Upon A Time In Mumbaai' },
  { title: 'Kun Faya Kun', film: 'Rockstar' },
  { title: 'Tum Hi Ho', film: 'Aashiqui 2' },
  { title: 'Badtameez Dil', film: 'Yeh Jawaani Hai Deewani' },
  { title: 'Ilahi', film: 'Yeh Jawaani Hai Deewani' },
  { title: 'Deewani Mastani', film: 'Bajirao Mastani' },
  { title: 'Channa Mereya', film: 'Ae Dil Hai Mushkil' },
  { title: 'Bekhayali', film: 'Kabir Singh' },
];

type Candidate = {
  source: 'itunes' | 'deezer';
  previewUrl: string;
  title: string;
  album: string;
  artist: string;
  durationMs: number;
};

type Probe = {
  reachable: boolean;
  status: number | null;
  contentType: string | null;
  bytes: number | null;
};

type Row = {
  wanted: { title: string; film: string };
  itunes: Candidate | null;
  deezer: Candidate | null;
  chosen: Candidate | null;
  probe: Probe | null;
  openingMeanDb: number | null;
  notes: string[];
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Upstream shapes are untrusted; read defensively rather than casting. */
function str(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

async function searchItunes(title: string, film: string): Promise<Candidate | null> {
  const url = new URL('https://itunes.apple.com/search');
  url.searchParams.set('term', `${title} ${film}`);
  url.searchParams.set('country', 'IN'); // Indian storefront: far better Hindi catalog
  url.searchParams.set('media', 'music');
  url.searchParams.set('entity', 'song');
  url.searchParams.set('limit', '10');

  const res = await fetch(url, { headers: { 'User-Agent': 'bollywood-songless/0.1' } });
  if (!res.ok) return null;

  const body: unknown = await res.json();
  if (!isRecord(body) || !Array.isArray(body.results)) return null;

  const wanted = normalize(title);

  for (const entry of body.results) {
    if (!isRecord(entry)) continue;
    const previewUrl = str(entry.previewUrl);
    const trackName = str(entry.trackName);
    if (!previewUrl || !trackName) continue;
    if (!normalize(trackName).includes(wanted)) continue;

    return {
      source: 'itunes',
      previewUrl,
      title: trackName,
      album: str(entry.collectionName) ?? '',
      artist: str(entry.artistName) ?? '',
      durationMs: typeof entry.trackTimeMillis === 'number' ? entry.trackTimeMillis : 0,
    };
  }
  return null;
}

async function searchDeezer(title: string, film: string): Promise<Candidate | null> {
  const url = new URL('https://api.deezer.com/search');
  url.searchParams.set('q', `${title} ${film}`);
  url.searchParams.set('limit', '10');

  const res = await fetch(url, { headers: { 'User-Agent': 'bollywood-songless/0.1' } });
  if (!res.ok) return null;

  const body: unknown = await res.json();
  if (!isRecord(body) || !Array.isArray(body.data)) return null;

  const wanted = normalize(title);

  for (const entry of body.data) {
    if (!isRecord(entry)) continue;
    const previewUrl = str(entry.preview);
    const trackTitle = str(entry.title);
    if (!previewUrl || !trackTitle) continue;
    if (!normalize(trackTitle).includes(wanted)) continue;

    const album = isRecord(entry.album) ? (str(entry.album.title) ?? '') : '';
    const artist = isRecord(entry.artist) ? (str(entry.artist.name) ?? '') : '';

    return {
      source: 'deezer',
      previewUrl,
      title: trackTitle,
      album,
      artist,
      durationMs: typeof entry.duration === 'number' ? entry.duration * 1000 : 0,
    };
  }
  return null;
}

/** Confirm the clip is actually fetchable, not just that a URL was returned. */
async function probeClip(url: string): Promise<Probe> {
  try {
    const res = await fetch(url, { headers: { Range: 'bytes=0-1023' } });
    const length = res.headers.get('content-length');
    return {
      reachable: res.ok || res.status === 206,
      status: res.status,
      contentType: res.headers.get('content-type'),
      bytes: length ? Number(length) : null,
    };
  } catch {
    return { reachable: false, status: null, contentType: null, bytes: null };
  }
}

/**
 * Mean volume of the first 200ms, if ffmpeg is available. A clip that opens on
 * silence makes the 0.1s stage unwinnable, which is the worst bug in this genre.
 */
async function openingMeanDb(url: string): Promise<number | null> {
  try {
    const { stderr } = await execFileAsync(
      'ffmpeg',
      ['-hide_banner', '-t', '0.2', '-i', url, '-af', 'volumedetect', '-f', 'null', '-'],
      { timeout: 30_000 },
    );
    const match = /mean_volume:\s*(-?\d+(?:\.\d+)?) dB/.exec(stderr);
    return match?.[1] ? Number(match[1]) : null;
  } catch {
    return null; // ffmpeg missing or failed; not fatal, just skip the check
  }
}

async function hasFfmpeg(): Promise<boolean> {
  try {
    await execFileAsync('ffmpeg', ['-version'], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  const ffmpeg = await hasFfmpeg();
  console.log(`Probing ${PROBE_LIST.length} songs across iTunes and Deezer.`);
  console.log(ffmpeg ? 'ffmpeg found: opening-silence check enabled.' : 'No ffmpeg: skipping the opening-silence check.');
  console.log('');

  const rows: Row[] = [];

  for (const wanted of PROBE_LIST) {
    const notes: string[] = [];

    const itunes = await searchItunes(wanted.title, wanted.film).catch(() => null);
    await sleep(1200); // iTunes throttles around 20 requests/minute per IP
    const deezer = await searchDeezer(wanted.title, wanted.film).catch(() => null);
    await sleep(300);

    // Prefer iTunes for Hindi coverage; Deezer's MP3 is the fallback.
    const chosen = itunes ?? deezer;

    let probe: Probe | null = null;
    let meanDb: number | null = null;

    if (chosen) {
      probe = await probeClip(chosen.previewUrl);
      if (!probe.reachable) notes.push('preview URL returned but is not fetchable');
      if (ffmpeg) {
        meanDb = await openingMeanDb(chosen.previewUrl);
        if (meanDb !== null && meanDb < -50) notes.push('opens on near-silence — reject');
      }
      if (chosen.album && !normalize(chosen.album).includes(normalize(wanted.film))) {
        notes.push(`album "${chosen.album}" does not look like the film — check manually`);
      }
    } else {
      notes.push('no preview found on either provider');
    }

    const mark = chosen && probe?.reachable ? 'ok  ' : 'MISS';
    console.log(`${mark} ${wanted.title} — ${wanted.film}${chosen ? ` [${chosen.source}]` : ''}`);

    rows.push({ wanted, itunes, deezer, chosen, probe, openingMeanDb: meanDb, notes });
  }

  const usable = rows.filter((row) => row.chosen && row.probe?.reachable && row.notes.length === 0);
  const rate = usable.length / rows.length;

  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(
    join(OUT_DIR, 'audio-verification.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), rate, rows }, null, 2),
    'utf8',
  );

  const md = [
    '# Audio source verification',
    '',
    `Generated ${new Date().toISOString()} — ${usable.length}/${rows.length} clean (${Math.round(rate * 100)}%).`,
    '',
    'Listen to each preview before promoting it into the catalog.',
    '',
    '| Song | Film | Source | Preview | Opening dB | Notes |',
    '|---|---|---|---|---|---|',
    ...rows.map((row) => {
      const link = row.chosen ? `[listen](${row.chosen.previewUrl})` : '—';
      const db = row.openingMeanDb === null ? '—' : String(row.openingMeanDb);
      return `| ${row.wanted.title} | ${row.wanted.film} | ${row.chosen?.source ?? '—'} | ${link} | ${db} | ${row.notes.join('; ') || '' } |`;
    }),
  ].join('\n');

  await writeFile(join(OUT_DIR, 'audio-verification.md'), md, 'utf8');

  console.log('');
  console.log(`${usable.length}/${rows.length} usable (${Math.round(rate * 100)}%).`);
  console.log(`Review: scripts/out/audio-verification.md`);
  console.log('');

  // The Phase 0 gate from docs/08-roadmap.md.
  if (rate < 0.75) {
    console.log('Below the 75% gate. Do not build on this source yet — revisit docs/04-audio-sources.md.');
    process.exitCode = 1;
  } else {
    console.log('Above the 75% gate. Proceed to Phase 1.');
  }
}

main().catch((error: unknown) => {
  console.error('verify:audio failed:', error);
  process.exit(1);
});
