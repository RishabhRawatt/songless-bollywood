# 10 · Adding songs

How to grow the catalog yourself, from an empty line in `catalog.json` to a song
that can be today's answer.

`docs/09-runbook.md` §5–§9 describes the curation commands as they were first run,
over songs that were already in the catalog. This document is the loop you will
actually repeat: **write the entry by hand, then let the scripts find and verify
the clip.** It ends where §9 does.

Read `docs/04-audio-sources.md` once before your first batch. It explains why the
clip has to come from a provider API and what the two Bollywood-specific hazards
are. Everything below assumes you accept those constraints.

---

## The division of labour

There is exactly one part of a catalog entry a human writes, and it is not the
part with the URL in it.

| Part of an entry | Written by | When |
|---|---|---|
| Metadata — `songId`, `title`, `film`, `year`, `singers`, `musicDirector`, `aliases`, `popularity` | you, by hand | step 2 |
| The `audio` block | `promote:catalog`, from a clip you approved | step 6 |
| `durationMs` corrections, and removal of a dead clip | `measure:catalog` | step 7 |

Nothing else writes `apps/api/src/data/catalog.json`. A hand-written `audio` block
is the one edit that is always wrong: the URL would be unverified, and
`verifiedAt` would be a claim that somebody listened when nobody did. The whole
point of splitting propose from write is that no clip reaches a player unheard.

Two facts worth knowing before you start, because they change the order you do
things in:

- **A song with no `audio` block is still guessable.** Autocomplete ships the
  whole catalog, and `applyGuess` looks up guesses in the full catalog rather than
  the playable slice (`apps/api/src/services/game.ts:138`). So adding metadata
  alone immediately makes a song available as a wrong guess — which is exactly
  what you want for near-misses like a second song from a film already in
  rotation. Only an `audio` block makes a song eligible to be *the answer*.
- **Metadata is safe to add at any time; promoting a clip is the risky moment.**
  The daily pool is the playable slice only, so adding a song without audio
  cannot move today's answer. See step 1.

---

## 1 · Pick the batch, and pick your moment

The daily order is a permutation of the playable songs, seeded with `DAILY_SALT`
and re-cut every cycle. With no database there is nowhere to pin a catalog
snapshot, so the pool's *size* is what ties the permutation to a moment in time —
which means the day a song gains or loses audio, the current cycle reshuffles and
today's answer can move. This is written up at the top of
`apps/api/src/services/daily.ts` and listed as a known v1 limitation in
`docs/08-roadmap.md`; pinning arrives with Postgres in Phase 4.

Practical consequences:

- Batch your work. Ten songs promoted at once cost one reshuffle; ten songs
  promoted on ten days cost ten.
- The pool is sorted by `songId` before shuffling, so the order of entries in the
  file is irrelevant. Add new songs wherever the diff reads best — the end is
  fine.
- A player already mid-game is unaffected. Their session token names their song,
  and the audio route deliberately does not check the day index, so their clip
  keeps working across the change. Only games started after the API restart see
  the new answer.
- If a day boundary matters to you, restart just after IST midnight.

---

## 2 · Write the entries

Add objects to the `songs` array in `apps/api/src/data/catalog.json`. No `audio`
key. Every field below except `aliases` is required, and the file will not load
without them.

```json
{
  "songId": "tere-bina-guru",
  "title": "Tere Bina",
  "film": "Guru",
  "year": 2007,
  "singers": ["A R Rahman", "Chinmayi"],
  "musicDirector": "A R Rahman",
  "aliases": ["tere bina guru"],
  "popularity": 19
}
```

The schema is `catalogSongSchema` in `packages/shared/src/types.ts`. What each
field is actually load-bearing for:

| Field | Rules | Why it matters |
|---|---|---|
| `songId` | lowercase kebab-case, `<title-slug>-<film-slug>`, unique, stable forever, never reused | Identity. The session token names it, the daily pool sorts by it, and stats will key on it. Renaming one breaks live games with a 500 (`game.ts:143`). |
| `title` | The song's name as people say it, without the film and without provider suffixes like `(From "…")` | Two jobs: autocomplete's top-ranked key, and the resolver's title match, which rejects anything that is not an exact or near match after normalisation. |
| `film` | The film's name, spelled as the soundtrack album spells it | Drives `SAME_FILM` verdicts, and is how the resolver confirms a candidate is the right recording. Get this wrong and good clips get rejected as film-unconfirmed. |
| `year` | The film's release year, 1930–2100 | Corroborates a candidate when the film cannot be confirmed from the title or album. A wrong year turns a fine clip into a `reject`. |
| `singers` | Every credited playback singer, at least one | Drives `SAME_SINGER` verdicts. Listing only the lead on a duet silently loses those near-misses. The first name is also used as a fallback search query. |
| `musicDirector` | Composer or composer trio, non-empty | Shown at the reveal. Not used for verdicts today. |
| `aliases` | Spellings normalisation cannot reach. Optional, defaults to `[]` | Extra autocomplete keys. See below. |
| `popularity` | Integer ≥ 1, 1 = most widely known. Duplicates allowed | Intended as the autocomplete tie-break. Today it is stripped before the catalog ships, so it changes nothing a player sees — Phase 2 fixes that. Fill it in honestly anyway; do not renumber the catalog to insert one. |

### Spelling: what normalisation already handles

`normalize()` in `packages/shared/src/normalize.ts` folds `ph`→`f`, `z`→`j`,
`v`→`w`, collapses doubled vowels, drops a trailing silent `h`, strips accents,
case and punctuation. So `"Kal Ho Naa Ho"` already matches `kal ho na ho`, and
`"Shankar-Ehsaan-Loy"` already matches `Shankar Ehsan Loy`. Aliases for those are
noise.

Aliases are for what folding cannot reach:

| Alias | Reason |
|---|---|
| `"kajrare"` | word boundary differs from "Kajra Re" |
| `"ddlj"` | abbreviation |
| `"tujhe dekha to"` | people use a short form of a long title |

Because verdicts compare normalised `film` and `singers`, a modest spelling drift
between two entries from the same film is survivable — but keep them identical
anyway. It costs nothing and the diff reads better.

---

## 3 · Check the file still loads

The catalog is validated at runtime, not by `tsc`, so a typo will not show up in
`npm run typecheck`. The cheapest real check is to boot the API, which parses the
catalog once at startup and refuses to start on a bad entry or a duplicate
`songId`:

```bash
npm run dev:api
```

```bash
curl http://localhost:8787/api/health
```

`songs` should have gone up by the number you added, `playable` should be
unchanged, and `catalogHash` should be new. If zod complains, the message names
the array index and the field.

---

## 4 · Find the clips

```bash
npm run resolve:catalog
```

With no flags this picks up exactly the songs that have no `audio` block and no
prior `approve`/`skip` decision — i.e. the ones you just added. It searches the
Indian iTunes storefront, scores every result, probes the winning preview URL and
measures the clip with ffmpeg. It never touches the catalog; it writes
`scripts/out/resolve-review.md` for you to read and
`scripts/out/resolve-decisions.json` for you to edit.

Budget the time: up to three queries per song with a 1.2s pause between them,
because iTunes throttles around twenty requests a minute. Ten songs is well under
a minute of waiting. Do not parallelise it.

```bash
npm run resolve:catalog -- --limit=3     # try three of them first
npm run resolve:catalog -- --all         # also re-check songs that already have audio
npm run resolve:catalog -- --force       # redo songs you previously approved or skipped
```

`OK` means the matcher is confident, `CHK` means it wants a human, `MISS` means
nothing survived scoring. Install ffmpeg before this step if you have not — without
it the review sheet cannot tell you the clip's length or whether it opens on
silence, and it will say so at the top in bold.

---

## 5 · Listen to every clip, then set a status

Open `scripts/out/resolve-review.md`. Below the summary table, every song that was
not auto-approved gets a section explaining why, plus the candidates that were
rejected and the reason for each — that rejected list is usually how you notice
that the right recording exists but lost to a remix.

Play each clip and ask three things:

1. Is this the recording people remember, or a rerecording, a live cut, or the
   other singer's version?
2. Is it from the right film? Same-title songs from unrelated films are common.
3. Does sound start immediately? The first stage is a tenth of a second and there
   is no room for a lead-in.

Then edit `status` for each entry in `scripts/out/resolve-decisions.json`:

| Status | Meaning |
|---|---|
| `approve` | you heard it and it is right |
| `review` | leave it; `promote` ignores it |
| `skip` | never offer this song again on future runs |
| `missing` | nothing was found, so there is nothing to approve |

Only `approve` is ever written. Approving something you have not heard defeats the
entire arrangement.

---

## 6 · Promote

```bash
npm run promote:catalog -- --dry-run
```

```bash
npm run promote:catalog
```

The dry run prints the exact changes and writes nothing. The real run validates
the whole catalog before writing, copies the previous version to
`scripts/out/catalog.backup.<timestamp>.json`, then writes and reports the new
playable count. This is the step that can move today's answer — see step 1.

---

## 7 · Measure

```bash
npm run measure:catalog
```

Promotion recorded a human's decision about *which recording*. This asks the
different question of whether that clip is technically fit to play: still alive,
long enough for the 8s final stage, and audible from the first sample. It needs
ffmpeg and exits rather than guessing.

It rewrites only `durationMs`. A first run almost always corrects the assumed
30000ms down to the real length. Four ways a clip fails:

| Verdict | Meaning | What to do |
|---|---|---|
| `unreachable` | the preview URL has rotted | re-resolve with `--force` |
| `silent-opening` | opens below −45 dB | re-resolve; the 0.1s stage would be silence |
| `too-short` | shorter than the 8s final stage | re-resolve |
| `unmeasured` | ffmpeg could not read it | check it by hand |

The command exits non-zero if anything is unusable. Once you have decided a
failing clip is not worth chasing:

```bash
npm run measure:catalog -- --drop-unusable
```

That removes the `audio` block, taking the song out of rotation while leaving the
song itself in the catalog — still guessable, still re-resolvable later. Worth
re-running the whole measure pass every few months even when you have added
nothing, because preview URLs rot on their own schedule.

---

## 8 · Confirm and commit

```bash
npm run typecheck && npm test
```

```bash
curl http://localhost:8787/api/health
```

Restart the API first — it reads the catalog at boot, so a running server is still
serving the old one. `playable` should have grown by the number of clips you
approved. The browser picks up new songs on reload: `/api/songs` carries a weak
ETag derived from the catalog hash, so a changed catalog revalidates.

Then commit the catalog **on its own**, with no code in the same commit. A bad
entry has to be revertable without taking a day's work with it. This is a binding
convention, not a preference — see `docs/07-conventions.md`.

```bash
git add apps/api/src/data/catalog.json && git commit -m "catalog: add 8 songs"
```

The backups and reports under `scripts/out/` are working files. Check the review
sheet and measure report in if you want the audit trail; do not check the
`catalog.backup.*.json` files in.

---

## When the resolver cannot find your song

This is the normal case for older songs, and the fix is almost always in your
metadata rather than in the script.

Start with the review sheet's "Why these are not approved" section. Then map the
reason to a fix:

| What the sheet says | Likely cause | Fix |
|---|---|---|
| `title "X" is not "Y"` | your `title` is not what the provider calls it | change `title` to the provider's spelling, and add your version to `aliases` so players can still type it |
| `title says it is from "X" but we want "Y"` | a recreation under a new film, or a different song of the same name | decide which recording you actually want. If only the recreation exists, `skip` the song |
| `film unconfirmed … and release year does not fit` | wrong `year`, or the only album is a compilation | fix `year`; if it is genuinely a compilation the year check cannot help, so listen and approve by hand |
| `"remix" in title or album` | only a remix or lo-fi flip is on the store | `skip`. A remix in the catalog is worse than a missing song |
| `title is labelled "Male Vocals"` | a real alternate recording | pick the version people know, and consider a separate `songId` for the other one |
| `opens on near-silence` | the clip fades in | re-resolve for another release of the same song, or `skip` |

To search by hand, hit the same endpoint the resolver does:

```bash
curl "https://itunes.apple.com/search?term=tere%20bina%20guru&country=IN&media=music&entity=song&limit=15"
```

The fields that matter are `trackName`, `collectionName`, `releaseDate`,
`previewUrl`, `trackId` and `trackViewUrl`. The `country=IN` storefront is not
optional — it has a far deeper Hindi catalog than the US one.

Once you have changed the metadata, re-run the songs you touched. `--force` is
needed whenever a prior decision exists for them, which includes anything you
previously marked `approve` or `skip`:

```bash
npm run resolve:catalog -- --force --limit=5
```

### Last resort: editing the decisions file

If the recording plainly exists but no query reaches it, you may fill in the
`audio` object of that song's entry in `scripts/out/resolve-decisions.json`
yourself, set `status` to `approve` and `reachable` to `true`, and promote. The
clip still passes promotion's validation and still gets measured, and you still
listened — so the guarantee holds.

Two rules keep it honest:

- Copy `url` verbatim from the provider's `previewUrl`. Never construct or guess a
  CDN URL.
- Set `providerTrackId` from the provider's `trackId`. That is what lets the clip
  be re-resolved when the URL rots; without it the entry is a dead end.

Leave `previewDurationMs` as `null` and let `measure:catalog` fill in the real
length.

If you find yourself doing this often, the answer is a new query strategy in
`queryStrategies()` (`scripts/lib/providers.ts`), not more hand-editing.

---

## Things that will bite you

- **Never hand-write an `audio` block in `catalog.json`.** Two scripts write that
  file. Both refuse to invent a URL.
- **Never reuse or rename a `songId`.** A live game naming the old id fails with a
  500, and stats will key on it.
- **No self-hosted audio.** The legal position in `docs/04-audio-sources.md` rests
  entirely on 30-second previews fetched from a provider API and proxied through
  our own origin. Dropping an mp3 into the repo throws that away.
- **`verify:audio` is not part of this loop.** It is the Phase 0 gate that asked
  whether providers cover Hindi film music at all. Re-run it only if a provider
  seems to have changed.
- **The catalog `_comment` is preserved on every write.** If it stops describing
  the file, edit it — but in a catalog-only commit like everything else here.

---

## Worked example: the three songs with no audio

Three seed songs are in the catalog with no clip, and they are a fair sample of
the failure modes above:

| Song | Problem |
|---|---|
| `tujhe-dekha-to-dilwale-dulhania-le-jayenge` | the only candidate was a `[Dialogues Version]` album |
| `chaiyya-chaiyya-dil-se` | preview opened at −82.5 dB, so the 0.1s stage was silence |
| `pehla-nasha-jo-jeeta-wohi-sikandar` | preview opened at −71.6 dB, same problem |

All three already have a decision recorded, and the last two are recorded as
`approve` from before `measure:catalog` dropped their clips — so a plain resolve
run will skip all three. Retrying them means forcing:

```bash
npm run resolve:catalog -- --force --limit=3
```

For the two silent-opening ones, what you are looking for is a different release
of the same recording — a soundtrack album rather than a compilation, usually —
whose preview window starts somewhere audible. If every release on the store fades
in, the song cannot be used, and `skip` is the honest answer.
