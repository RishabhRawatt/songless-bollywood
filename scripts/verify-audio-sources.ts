/**
 * Phase 0 gate: does enough free Bollywood preview audio actually exist?
 *
 *   npm run verify:audio
 *
 * This probes a spread of well-known Hindi film songs, scores the results with
 * the same matcher the resolver uses, and reports how many produced a clip we
 * would actually be willing to ship. Output lands in scripts/out/.
 *
 * It reads nothing and writes nothing beyond that report - the catalog is filled
 * in by `npm run resolve:catalog`. See docs/04-audio-sources.md.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SILENT_OPENING_DB, hasFfmpeg, openingMeanDb } from './lib/audio';
import {
  probeClip,
  queryStrategies,
  searchDeezer,
  searchItunes,
  sleep,
} from './lib/providers';
import { pickBest, scoreCandidate } from './lib/score';
import type { Confidence, ResolveTarget, ScoredCandidate } from './lib/types';

const here = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(here, 'out');

/** The Phase 0 pass mark from docs/08-roadmap.md. */
const GATE = 0.75;

/** Deliberately spread across eras, since older catalog is the likely weak spot. */
const PROBE_LIST: ReadonlyArray<Omit<ResolveTarget, 'songId'>> = [
  { title: 'Gulabi Aankhen', film: 'The Train', year: 1970, singers: ['Mohammed Rafi'] },
  {
    title: 'Zindagi Ek Safar Hai Suhana',
    film: 'Andaz',
    year: 1971,
    singers: ['Kishore Kumar'],
  },
  {
    title: 'Dum Maro Dum',
    film: 'Hare Rama Hare Krishna',
    year: 1971,
    singers: ['Asha Bhosle'],
  },
  { title: 'Ek Do Teen', film: 'Tezaab', year: 1988, singers: ['Alka Yagnik'] },
  {
    title: 'Pehla Nasha',
    film: 'Jo Jeeta Wohi Sikandar',
    year: 1992,
    singers: ['Udit Narayan'],
  },
  {
    title: 'Tujhe Dekha To Ye Jaana Sanam',
    film: 'Dilwale Dulhania Le Jayenge',
    year: 1995,
    singers: ['Lata Mangeshkar', 'Kumar Sanu'],
  },
  { title: 'Chaiyya Chaiyya', film: 'Dil Se', year: 1998, singers: ['Sukhwinder Singh'] },
  {
    title: 'Kuch Kuch Hota Hai',
    film: 'Kuch Kuch Hota Hai',
    year: 1998,
    singers: ['Udit Narayan'],
  },
  { title: 'Kal Ho Naa Ho', film: 'Kal Ho Naa Ho', year: 2003, singers: ['Sonu Nigam'] },
  { title: 'Kajra Re', film: 'Bunty Aur Babli', year: 2005, singers: ['Alisha Chinai'] },
  { title: 'Tere Bina', film: 'Guru', year: 2007, singers: ['A. R. Rahman'] },
  { title: 'Jashn-E-Bahaaraa', film: 'Jodhaa Akbar', year: 2008, singers: ['Javed Ali'] },
  {
    title: 'Pee Loon',
    film: 'Once Upon A Time In Mumbaai',
    year: 2010,
    singers: ['Mohit Chauhan'],
  },
  { title: 'Kun Faya Kun', film: 'Rockstar', year: 2011, singers: ['A. R. Rahman'] },
  { title: 'Tum Hi Ho', film: 'Aashiqui 2', year: 2013, singers: ['Arijit Singh'] },
  {
    title: 'Badtameez Dil',
    film: 'Yeh Jawaani Hai Deewani',
    year: 2013,
    singers: ['Benny Dayal'],
  },
  {
    title: 'Ilahi',
    film: 'Yeh Jawaani Hai Deewani',
    year: 2013,
    singers: ['Arijit Singh'],
  },
  {
    title: 'Deewani Mastani',
    film: 'Bajirao Mastani',
    year: 2015,
    singers: ['Shreya Ghoshal'],
  },
  {
    title: 'Channa Mereya',
    film: 'Ae Dil Hai Mushkil',
    year: 2016,
    singers: ['Arijit Singh'],
  },
  { title: 'Bekhayali', film: 'Kabir Singh', year: 2019, singers: ['Sachet Tandon'] },
];

type Row = {
  wanted: Omit<ResolveTarget, 'songId'>;
  confidence: Confidence | null;
  matchedTitle: string | null;
  album: string | null;
  source: string | null;
  previewUrl: string | null;
  reachable: boolean;
  openingMeanDb: number | null;
  reasons: string[];
};

async function bestFor(target: ResolveTarget): Promise<ScoredCandidate | null> {
  let fallback: ScoredCandidate | null = null;

  for (const query of queryStrategies(target)) {
    const scored = (await searchItunes(query).catch(() => [])).map((candidate) =>
      scoreCandidate(target, candidate),
    );
    const best = pickBest(scored);
    if (best?.confidence === 'high') return best;
    if (best && fallback === null) fallback = best;
    await sleep(1200); // iTunes throttles around 20 requests/minute per IP
  }

  if (fallback === null) {
    const query = queryStrategies(target)[0] ?? target.title;
    const scored = (await searchDeezer(query).catch(() => [])).map((candidate) =>
      scoreCandidate(target, candidate),
    );
    return pickBest(scored);
  }

  return fallback;
}

async function main(): Promise<void> {
  const ffmpeg = await hasFfmpeg();
  console.log(`Probing ${PROBE_LIST.length} songs across iTunes and Deezer.`);
  console.log(
    ffmpeg
      ? 'ffmpeg found: opening-silence check enabled.'
      : 'No ffmpeg: skipping the opening-silence check.',
  );
  console.log('');

  const rows: Row[] = [];

  for (const wanted of PROBE_LIST) {
    const best = await bestFor({ songId: 'probe', ...wanted });

    if (best === null) {
      console.log(`MISS ${wanted.title} — ${wanted.film}`);
      rows.push({
        wanted,
        confidence: null,
        matchedTitle: null,
        album: null,
        source: null,
        previewUrl: null,
        reachable: false,
        openingMeanDb: null,
        reasons: ['nothing survived scoring on either provider'],
      });
      continue;
    }

    const probe = await probeClip(best.candidate.previewUrl);
    const meanDb = ffmpeg ? await openingMeanDb(best.candidate.previewUrl) : null;
    const reasons = [...best.reasons];
    if (!probe.reachable) reasons.push('preview URL is not fetchable');
    if (meanDb !== null && meanDb < SILENT_OPENING_DB)
      reasons.push(`opens on near-silence (${meanDb} dB)`);

    console.log(
      `${best.confidence === 'high' && probe.reachable ? 'OK  ' : 'CHK '} ${wanted.title} — ${wanted.film} [${best.candidate.source}] ${best.candidate.rawTitle}`,
    );

    rows.push({
      wanted,
      confidence: best.confidence,
      matchedTitle: best.candidate.rawTitle,
      album: best.candidate.album,
      source: best.candidate.source,
      previewUrl: best.candidate.previewUrl,
      reachable: probe.reachable,
      openingMeanDb: meanDb,
      reasons,
    });
  }

  const usable = rows.filter(
    (row) =>
      row.confidence === 'high' &&
      row.reachable &&
      (row.openingMeanDb === null || row.openingMeanDb >= SILENT_OPENING_DB),
  );
  const rate = usable.length / rows.length;

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(
    join(OUT_DIR, 'audio-verification.json'),
    `${JSON.stringify({ generatedAt: new Date().toISOString(), rate, rows }, null, 2)}\n`,
    'utf8',
  );

  const md = [
    '# Audio source verification',
    '',
    `Generated ${new Date().toISOString()} — ${usable.length}/${rows.length} confidently matched (${Math.round(rate * 100)}%).`,
    '',
    '"Confidently matched" means the film was confirmed, no remix or recreation',
    'keyword appeared, and the clip was fetchable. Anything marked `review` may',
    'still be correct - it just needs a human to listen.',
    '',
    '| Song | Film | Verdict | Matched as | Album | Opening dB | Clip |',
    '|---|---|---|---|---|---|---|',
    ...rows.map((row) => {
      const clip = row.previewUrl ? `[listen](${row.previewUrl})` : '—';
      const db = row.openingMeanDb === null ? '—' : String(row.openingMeanDb);
      return `| ${row.wanted.title} | ${row.wanted.film} | ${row.confidence ?? 'none'} | ${row.matchedTitle ?? '—'} | ${row.album ?? '—'} | ${db} | ${clip} |`;
    }),
    '',
    '## Notes',
    '',
    ...rows
      .filter((row) => row.confidence !== 'high' || !row.reachable)
      .flatMap((row) => [
        `### ${row.wanted.title} — ${row.wanted.film}`,
        '',
        ...row.reasons.map((reason) => `- ${reason}`),
        '',
      ]),
  ].join('\n');

  writeFileSync(join(OUT_DIR, 'audio-verification.md'), md, 'utf8');

  console.log('');
  console.log(
    `${usable.length}/${rows.length} confidently matched (${Math.round(rate * 100)}%).`,
  );
  console.log('Review: scripts/out/audio-verification.md');
  console.log('');

  if (rate < GATE) {
    console.log(
      `Below the ${Math.round(GATE * 100)}% gate. Read the notes before building on this source - revisit docs/04-audio-sources.md.`,
    );
    process.exitCode = 1;
  } else {
    console.log(`Above the ${Math.round(GATE * 100)}% gate. Proceed to Phase 1.`);
  }
}

main().catch((error: unknown) => {
  console.error('verify:audio failed:', error);
  process.exit(1);
});
