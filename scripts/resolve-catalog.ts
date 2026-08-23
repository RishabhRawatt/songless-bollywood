/**
 * Find a preview clip for every song in the catalog that lacks one.
 *
 *   npm run resolve:catalog            # only songs with no audio yet
 *   npm run resolve:catalog -- --all   # re-check songs that already have audio
 *   npm run resolve:catalog -- --force # ignore previous approvals and redo them
 *   npm run resolve:catalog -- --limit=5
 *
 * This script never touches catalog.json. It writes two files:
 *
 *   scripts/out/resolve-decisions.json  edit `status` here, then run promote
 *   scripts/out/resolve-review.md       the listening sheet
 *
 * Approve nothing you have not heard. The matcher is good at rejecting remixes
 * and remakes; it cannot tell you whether a clip opens on the hook.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { catalogHash, OUT_DIR, readCatalogFile } from './lib/catalog-file';
import {
  DECISIONS_FILENAME,
  REVIEW_FILENAME,
  decisionsFileSchema,
  type Decision,
  type DecisionAudio,
} from './lib/decisions';
import {
  SILENT_OPENING_DB,
  hasFfmpeg,
  openingMeanDb,
  previewDurationMs,
} from './lib/audio';
import {
  probeClip,
  queryStrategies,
  searchDeezer,
  searchItunes,
  sleep,
} from './lib/providers';
import { pickBest, scoreCandidate } from './lib/score';
import type { ResolveTarget, ScoredCandidate } from './lib/types';

/** iTunes throttles around 20 requests a minute per IP. Stay under it. */
const ITUNES_DELAY_MS = 1200;

type Args = { all: boolean; force: boolean; limit: number | null };

function parseArgs(argv: string[]): Args {
  const limitArg = argv.find((a) => a.startsWith('--limit='))?.split('=')[1];
  const limit = limitArg === undefined ? null : Number(limitArg);
  return {
    all: argv.includes('--all'),
    force: argv.includes('--force'),
    limit: limit !== null && Number.isFinite(limit) && limit > 0 ? limit : null,
  };
}

function loadPreviousDecisions(): Map<string, Decision> {
  try {
    const raw = readFileSync(join(OUT_DIR, DECISIONS_FILENAME), 'utf8');
    const parsed = decisionsFileSchema.parse(JSON.parse(raw));
    return new Map(parsed.decisions.map((d) => [d.songId, d]));
  } catch {
    return new Map(); // no previous run, or it is unreadable; start clean
  }
}

type CandidateSearch = {
  best: ScoredCandidate | null;
  /** The query that produced `best`, so the review sheet can show what was asked. */
  query: string | null;
  rejected: ScoredCandidate[];
};

/**
 * Search until a confident match appears.
 *
 * Strategies are tried in order and the loop stops on the first `high`, so the
 * common case costs one request. A long title-plus-film query ranks badly on
 * iTunes, which is why the shorter fallbacks exist at all.
 */
async function findCandidate(target: ResolveTarget): Promise<CandidateSearch> {
  const rejected: ScoredCandidate[] = [];
  let fallback: { best: ScoredCandidate; query: string } | null = null;

  for (const query of queryStrategies(target)) {
    const candidates = await searchItunes(query).catch(() => []);
    const scored = candidates.map((candidate) => scoreCandidate(target, candidate));
    rejected.push(...scored.filter((s) => s.confidence === 'reject'));

    const best = pickBest(scored);
    if (best?.confidence === 'high') return { best, query, rejected };
    if (best && fallback === null) fallback = { best, query };

    await sleep(ITUNES_DELAY_MS);
  }

  // Deezer contributed nothing for Hindi film music in the Phase 0 run, so it is
  // a last resort rather than a peer. See docs/04-audio-sources.md.
  if (fallback === null) {
    const query = queryStrategies(target)[0] ?? target.title;
    const candidates = await searchDeezer(query).catch(() => []);
    const scored = candidates.map((candidate) => scoreCandidate(target, candidate));
    rejected.push(...scored.filter((s) => s.confidence === 'reject'));
    const best = pickBest(scored);
    if (best) return { best, query, rejected };
  }

  return { best: fallback?.best ?? null, query: fallback?.query ?? null, rejected };
}

async function inspect(
  scored: ScoredCandidate,
  ffmpeg: boolean,
): Promise<{ audio: DecisionAudio; notes: string[] }> {
  const notes: string[] = [];
  const { candidate } = scored;

  const probe = await probeClip(candidate.previewUrl);
  if (!probe.reachable)
    notes.push(`preview URL is not fetchable (status ${probe.status ?? 'none'})`);

  const measuredMs = ffmpeg ? await previewDurationMs(candidate.previewUrl) : null;
  const meanDb = ffmpeg ? await openingMeanDb(candidate.previewUrl) : null;

  if (meanDb !== null && meanDb < SILENT_OPENING_DB) {
    notes.push(
      `opens on near-silence (${meanDb} dB) - the 0.1s stage would be unwinnable`,
    );
  }
  if (!ffmpeg) {
    notes.push('ffmpeg not installed: clip length and opening-silence unchecked');
  }

  return {
    audio: {
      source: candidate.source,
      providerTrackId: candidate.providerTrackId,
      url: candidate.previewUrl,
      providerUrl: candidate.providerUrl,
      rawTitle: candidate.rawTitle,
      album: candidate.album,
      artist: candidate.artist,
      releaseYear: candidate.releaseYear,
      previewDurationMs: measuredMs,
      openingMeanDb: meanDb,
      reachable: probe.reachable,
    },
    notes,
  };
}

function reviewSheet(decisions: Decision[], ffmpeg: boolean): string {
  const count = (status: Decision['status']) =>
    decisions.filter((d) => d.status === status).length;

  const lines = [
    '# Catalog resolution review',
    '',
    `Generated ${new Date().toISOString()}.`,
    `${count('approve')} auto-approved, ${count('review')} need a listen, ${count('missing')} missing, ${count('skip')} skipped.`,
    '',
    ffmpeg
      ? 'ffmpeg found: clip length and opening volume were measured.'
      : '**ffmpeg not installed.** Clip length is unknown and the opening-silence check did not run. Install it and re-run before approving anything.',
    '',
    'Listen to every clip. Then set `status` to `approve` in',
    '`scripts/out/resolve-decisions.json` and run `npm run promote:catalog`.',
    '',
    '| Status | Song | Film | Matched as | Album | Opening dB | Clip |',
    '|---|---|---|---|---|---|---|',
  ];

  for (const d of decisions) {
    const db =
      d.audio?.openingMeanDb === null || d.audio === null
        ? '—'
        : String(d.audio.openingMeanDb);
    const clip = d.audio ? `[listen](${d.audio.url})` : '—';
    lines.push(
      `| ${d.status} | ${d.title} | ${d.film} | ${d.audio?.rawTitle ?? '—'} | ${d.audio?.album ?? '—'} | ${db} | ${clip} |`,
    );
  }

  const needsWork = decisions.filter(
    (d) => d.status !== 'approve' && d.status !== 'skip',
  );
  if (needsWork.length > 0) {
    lines.push('', '## Why these are not approved', '');
    for (const d of needsWork) {
      lines.push(`### ${d.title} — ${d.film} (${d.year})`, '');
      lines.push(`Query: \`${d.queryUsed ?? 'none succeeded'}\``, '');
      for (const reason of d.reasons) lines.push(`- ${reason}`);
      if (d.rejected.length > 0) {
        lines.push('', 'Rejected candidates:', '');
        for (const r of d.rejected.slice(0, 5)) {
          lines.push(`- \`${r.title}\` / \`${r.album}\` (${r.source}) — ${r.reason}`);
        }
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const file = readCatalogFile();
  const previous = loadPreviousDecisions();
  const ffmpeg = await hasFfmpeg();

  const pending = file.songs.filter((song) => {
    if (!args.all && song.audio !== undefined) return false;
    if (args.force) return true;
    const prior = previous.get(song.songId);
    return prior?.status !== 'approve' && prior?.status !== 'skip';
  });
  const todo = args.limit === null ? pending : pending.slice(0, args.limit);

  console.log(`Catalog: ${file.songs.length} songs, ${todo.length} to resolve.`);
  console.log(
    ffmpeg
      ? 'ffmpeg found.'
      : 'No ffmpeg: clip length and silence checks will be skipped.',
  );
  console.log('');

  const decisions: Decision[] = [];

  for (const song of file.songs) {
    const prior = previous.get(song.songId);

    if (!todo.includes(song)) {
      // Untouched this run: keep the previous decision so human edits survive.
      if (prior) decisions.push(prior);
      continue;
    }

    const target: ResolveTarget = {
      songId: song.songId,
      title: song.title,
      film: song.film,
      year: song.year,
      singers: song.singers,
    };

    const { best, query, rejected } = await findCandidate(target);

    if (best === null) {
      console.log(`MISS  ${song.title} — ${song.film}`);
      decisions.push({
        songId: song.songId,
        title: song.title,
        film: song.film,
        year: song.year,
        status: 'missing',
        confidence: null,
        reasons: ['no candidate survived scoring on either provider'],
        queryUsed: query,
        audio: null,
        rejected: rejected.slice(0, 5).map((r) => ({
          source: r.candidate.source,
          title: r.candidate.rawTitle,
          album: r.candidate.album,
          reason: r.reasons.join('; '),
        })),
      });
      continue;
    }

    const { audio, notes } = await inspect(best, ffmpeg);
    const blocking = notes.filter((n) => !n.startsWith('ffmpeg not installed'));
    const status =
      best.confidence === 'high' && audio.reachable && blocking.length === 0
        ? 'approve'
        : 'review';

    console.log(
      `${status === 'approve' ? 'OK  ' : 'CHK '} ${song.title} — ${song.film} [${audio.source}] ${audio.rawTitle}`,
    );

    decisions.push({
      songId: song.songId,
      title: song.title,
      film: song.film,
      year: song.year,
      status,
      confidence: best.confidence,
      reasons: [...best.reasons, ...notes],
      queryUsed: query,
      audio,
      rejected: rejected.slice(0, 5).map((r) => ({
        source: r.candidate.source,
        title: r.candidate.rawTitle,
        album: r.candidate.album,
        reason: r.reasons.join('; '),
      })),
    });
  }

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(
    join(OUT_DIR, DECISIONS_FILENAME),
    `${JSON.stringify(
      decisionsFileSchema.parse({
        generatedAt: new Date().toISOString(),
        catalogHash: catalogHash(),
        decisions,
      }),
      null,
      2,
    )}\n`,
    'utf8',
  );
  writeFileSync(join(OUT_DIR, REVIEW_FILENAME), reviewSheet(decisions, ffmpeg), 'utf8');

  const approved = decisions.filter((d) => d.status === 'approve').length;
  const review = decisions.filter((d) => d.status === 'review').length;

  console.log('');
  console.log(`${approved} auto-approved, ${review} need a listen.`);
  console.log(`Review sheet: scripts/out/${REVIEW_FILENAME}`);
  console.log(`Then: npm run promote:catalog`);
}

main().catch((error: unknown) => {
  console.error('resolve:catalog failed:', error);
  process.exit(1);
});
