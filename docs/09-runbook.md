# 09 · Runbook

> Status: current as of 2026-08-23 · covers everything built through Phase 1

How to run what exists and confirm it works. Sections 1 to 9 are the curation
pipeline — how a clip gets from a provider search into the catalog with someone
having heard it — and section 10 is playing the game that sits on top of it.

Every step says what you should see. If you see something else, that is the
interesting part; the "When it goes wrong" section at the end covers the failures
that are expected rather than alarming.

## 1 · What has to be installed

Node 20 or newer, and ffmpeg.

```bash
node --version          # v20 or above
ffmpeg -version         # any recent build
```

ffmpeg is not optional for curation. It measures how long each preview actually
is and whether the clip opens on silence. A clip that fades in from nothing makes
the 0.1-second stage unwinnable, and that is a bug a player experiences as the
game being broken rather than hard. On Windows:

```powershell
winget install ffmpeg
```

If winget offers several matches, pick the Gyan build: `winget install Gyan.FFmpeg`.
Open a new terminal afterwards so the updated PATH is picked up, then re-run
`ffmpeg -version` before continuing. The resolver runs without ffmpeg but tells
you it could not check anything, and in that state nothing should be approved.

## 2 · Install and configure

```bash
npm install
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Run that last command twice and paste the two different values into
`SESSION_SECRET` and `DAILY_SALT`. The API refuses to boot without both, on
purpose: `DAILY_SALT` is what stops the daily answer from being computable by
anyone who has the public catalog, so a default value would be a real hole rather
than an inconvenience.

If `.env` already exists, this step is done.

## 3 · Static checks

```bash
npm run typecheck
npm test
```

`typecheck` covers four TypeScript projects — the shared package, the API, the
web app, and `scripts/` — and reports no errors when it passes. `npm test` runs
nine suites, 95 tests:

| Suite | Tests | What it protects |
|---|---|---|
| `packages/shared/normalize` | 10 | transliteration matching |
| `packages/shared/matching` | 7 | verdict precedence — film outranks singer |
| `packages/shared/game` | 10 | who won, and when a game is over |
| `scripts/lib/score` | 19 | the candidate matcher |
| `scripts/lib/audio` | 9 | the clip classifier |
| `apps/api/services/session` | 8 | tokens, tampering, and answer secrecy |
| `apps/api/services/daily` | 14 | the permutation and the IST boundary |
| `apps/api/services/audio-cache` | 7 | what happens when a preview URL is dead |
| `apps/api/services/artwork-cache` | 11 | the cover-art lookup, and every way it fails |

Three of those are load-bearing in a way the count does not convey. The session
suite asserts the `songId` does not appear anywhere in the token string, which is
the difference between "signed" and "encrypted" and the one assertion a refactor to
a plain HMAC would fail while passing everything else. The daily suite pins the
permutation for a given salt and cycle, so an innocent-looking change to the
shuffle cannot silently reorder everyone's puzzles. The audio-cache suite asserts
that no upstream status or hostname travels out with the error.

`packages/shared/game` looks like the dullest suite in the list and is not: the
artwork route decides whether to serve the answer by asking `isGameFinished`, so a
wrong answer from those ten tests is a spoiler rather than a miscount. The
artwork-cache suite is the audio-cache suite's discipline applied to images — every
case ends in a failure, so running the tests never writes to the on-disk cache and
never asks Apple for anything.

Those 19 matcher cases are not hypotheticals. Each one is a real result that came
back from iTunes during the Phase 0 run, including the four that fooled the first
version of the matcher. If you ever change the scoring, add the real title and
album you are reacting to as a case first.

## 4 · Start it

```bash
npm run dev
```

The API comes up on :8787 and the web app on :5173. The API prints its catalog
hash and playable count at boot:

```
catalog sha256:… — 15/18 playable
```

Open http://localhost:5173 and you get today's puzzle — see section 10.
`http://localhost:8787/api/health` returns the same numbers as JSON, and
`/api/songs` returns the full catalog, which is safe to expose because it contains
every song including any future answer and therefore distinguishes nothing.

That second number is the count of songs eligible to be an answer, and it is the
number this runbook exists to raise. On a fresh clone before any curation it is
`0/18`; as of 2026-08-23 the committed catalog is at `15/18`. Steps 5 to 8 are what
moved it, so if yours already says 15 you can read them and skip to step 9.

## 5 · Find the clips

> Sections 5 to 9 assume the songs are already in the catalog. To add new ones,
> `docs/10-adding-songs.md` covers writing the entry by hand and then rejoins here.

```bash
npm run resolve:catalog
```

For every song with no audio yet, this searches iTunes, scores the results,
probes the winning preview URL, and measures the clip. It pauses just over a
second between requests because iTunes throttles around twenty a minute, so
eighteen songs take a minute or two. Expect output like:

```
Catalog: 18 songs, 18 to resolve.
ffmpeg found.

OK   Tum Hi Ho — Aashiqui 2 [itunes] Tum Hi Ho (From "Aashiqui 2")
CHK  Zindagi Ek Safar Hai Suhana — Andaz [itunes] Zindagi Ek Safar Hai Suhana (Male Vocals)
...
```

`OK` means the matcher is confident: the film was confirmed, no remix or
recreation keyword appeared, the clip was fetchable and it does not open on
silence. `CHK` means it found something plausible and wants a human. `MISS` means
nothing survived scoring, which is a better outcome than a confident wrong
answer.

Roughly three quarters should come back `OK`. This script never touches the
catalog — it only writes two files:

| File | What it is |
|---|---|
| `scripts/out/resolve-review.md` | the listening sheet, for you |
| `scripts/out/resolve-decisions.json` | the machine-readable version you edit |

Useful flags. Note that npm needs `--` before them and yarn does not:

```bash
npm run resolve:catalog -- --limit=3     # try three songs first
npm run resolve:catalog -- --all         # re-check songs that already have audio
npm run resolve:catalog -- --force       # redo songs you previously approved
```

Re-running without `--force` preserves your earlier `approve` and `skip`
decisions, so your listening work is not thrown away by a second run.

## 6 · Listen to every clip

Open `scripts/out/resolve-review.md`. The table lists each song, what the matcher
matched it to, the album, the measured opening volume, and a link to the clip.
Below the table, every song that is not auto-approved has its own section
explaining why, along with the candidates that were rejected and the reason for
each — that list is often how you spot that the right recording exists but lost
to a remix.

Play each clip and ask three things. Is this the recording people actually
remember, or a rerecording, a live version, or the other singer's version? Does
it belong to the right film — same-title songs from unrelated films are common
enough that this is worth a second of thought. And does audio start immediately,
because the first stage is a tenth of a second and there is no room for a lead-in.

Then open `scripts/out/resolve-decisions.json` and set each entry's `status`:

| Status | Meaning |
|---|---|
| `approve` | you heard it and it is right |
| `review` | left alone; promote ignores it |
| `skip` | do not offer this song again on future runs |
| `missing` | nothing was found; nothing to approve |

Only `approve` is ever written into the catalog. Approving something you have not
heard defeats the entire point of splitting propose from write.

## 7 · Write them into the catalog

```bash
npm run promote:catalog -- --dry-run
npm run promote:catalog
```

The dry run prints exactly what would change and touches nothing. The real run
validates the whole catalog before writing, copies the previous version to
`scripts/out/catalog.backup.<timestamp>.json`, and then writes. It reports how
many clips were applied and what the playable count is now.

Commit the catalog change on its own, separate from any code change. A bad entry
then reverts by itself instead of taking a day's work with it.

## 8 · Check the clips are fit to play

```bash
npm run measure:catalog
```

Promoting a clip records a human's decision about *which recording* a song points
at. This step asks the different question of whether that clip is technically
playable: is the URL still alive, how long is it really, and does sound start at
0:00. It needs ffmpeg and refuses to run without it, because guessing at those
answers is worse than not having them.

```
OK   Tum Hi Ho — Aashiqui 2: 29976ms, opens at -19.4 dB (was 30000ms)
BAD  Some Song — Some Film: opens at -63.2 dB - the 0.1s stage would be unwinnable
```

`(was …)` means the stored length was the assumed 30 seconds and has been
corrected to the measured value. That is the common case on a first run: a preview
is usually just under 30s, and nothing before this step ever measured it.

Full results land in `scripts/out/measure-report.md`, and the command exits
non-zero if anything is not usable. Four ways a clip fails:

| Verdict | What it means | What to do |
|---|---|---|
| `unreachable` | the preview URL has rotted | re-resolve the song |
| `silent-opening` | opens below -45 dB | re-resolve; the first stage would be silence |
| `too-short` | shorter than the 8s final stage | re-resolve |
| `unmeasured` | ffmpeg could not read it | check the clip by hand |

The script only ever rewrites `durationMs`. It does not touch the URL, the
provider id, or `verifiedAt` — that field means a person approved this recording
on that date, and measuring is not approving. Once you have decided a failing clip
is not worth chasing:

```bash
npm run measure:catalog -- --drop-unusable
```

That removes the `audio` block from anything that failed, which takes the song out
of rotation while leaving the song itself in the catalog for a later resolve. Use
`--dry-run` to see everything above without writing. Commit the catalog on its
own, as always.

Worth re-running every few months even when nothing has changed, since preview
URLs rot on their own schedule.

## 9 · Confirm it worked

Restart the API — it reads the catalog at boot — and check the count:

```bash
npm run dev
curl http://localhost:8787/api/health
```

`playable` should now match the number of clips you approved, and the game at :5173
will not start at all if that number is zero. That is the Phase 0.5 gate: a
non-zero playable count with every remaining clip measured and usable. Every song
with an `audio` block is now eligible to be a daily answer.

## 10 · Play it

Open http://localhost:5173. You get today's daily: a play button, six empty stage
rows, and a search box. The header reads `Daily · #234` or similar — that number is
the IST day index, days since 2026-01-01 in `Asia/Kolkata`, and it is the only thing
about the answer the client is told.

The loop, in the order you will meet it:

1. **Press play.** The first stage is 0.1 seconds. It is meant to feel absurd. If
   you hear nothing at all, that is the failure section 8 exists to prevent — check
   `scripts/out/measure-report.md` for that song's opening volume before assuming
   the player is broken.
2. **Type part of a title.** Rough spelling is fine; `ae dil`, `channa`, `kabira`
   all land. Arrow keys move through the list, Enter picks. Picking only fills the
   box — a second Enter or the Guess button submits. That is deliberate: with six
   attempts a day, a misclick is expensive.
3. **Guess or skip.** Either one uses an attempt and unlocks the next stage:
   0.1 → 0.5 → 1 → 2 → 4 → 8 seconds, always replayed from 0:00.
4. **Read the verdict.** Each row shows the word, not just a colour — `Same film`
   and `Correct` are intentionally the same marigold, so the word is what tells them
   apart.
5. **Finish.** Win or run out, and a dialog opens: the album cover, a record turning
   out from behind the sleeve, and the whole ~30-second preview playing instead of the
   8 seconds the game allowed. A correct guess also throws confetti. The answer — film,
   year, singers, music director, outbound link — appears here and on the page behind
   it. Not one second earlier.

Then check the parts that are easy to get wrong:

- **Refresh mid-game.** Same song, same attempts. The token is in `localStorage`
  under `bs:daily`, and the server decides whether it is still today's.
- **Refresh after finishing.** Still finished, still revealed. It does not hand you
  a second game for the same day. The dialog does *not* reopen: it fires when a game
  finishes while the page is open, not whenever a finished game is on screen — someone
  coming back at 6pm to check what today's song was should not have music started at
  them. `Show the record` on the reveal is how they ask for it.
- **`Play a practice round`** on the reveal gives a random song and no day index,
  which is how you test anything without spending tomorrow's puzzle.

The dialog has a few states worth seeing at least once:

- **Close it.** Esc, the `Close` button, and a click on the dim area outside the card
  all close it, and all three stop the audio. If a song keeps playing after it closes,
  that is a real bug — the dialog owns nothing, the player hook does, and closing is
  the only thing that stops it.
- **Lose one on purpose.** `Play a practice round`, then Skip six times. Same dialog,
  heading `Out of attempts.`, no confetti, full clip still plays.
- **No cover art.** The sleeve prints the title and film on blank card stock instead
  of showing a broken image. Provoke it with the fault-injection recipe at the end of
  this file: with `fetch` dead and `apps/api/.artwork-cache/` moved aside, the dialog
  still opens, still plays, and still looks finished rather than broken.
- **Reduce motion.** With the OS setting on, no confetti renders at all and the record
  does not turn. It is still there, still a record; everything else is identical.

And the anti-cheat rules, which are worth confirming by hand at least once because
they are the ones no test notices being broken:

```bash
# Nothing about the answer, in any field, before the game ends.
curl -s localhost:8787/api/game/daily | python -m json.tool
```

`answer` must be `null`. Then in the browser's network tab, on an unfinished game:
no response body contains the answer's title, film, or `songId`; the
`/api/audio/...` request shows no filename, no `itunes.apple.com` redirect, and no
header naming the track. Base64url-decode the token itself and you get ciphertext —
if you can read a `songId` in there, that is the whole game given away. There is also
no `/api/artwork/...` request at all before the game ends, because a soundtrack cover
has the film's name printed on it.

That last one is the only route allowed to serve the answer, so it gets its own check:

```bash
TOKEN=$(node -e "fetch('http://localhost:8787/api/game/daily').then(r=>r.json()).then(g=>process.stdout.write(g.sessionToken))")
curl -s -o /dev/null -w 'artwork %{http_code}\n' "localhost:8787/api/artwork/$TOKEN"
curl -s -o /dev/null -w 'audio   %{http_code}\n' "localhost:8787/api/audio/$TOKEN"
```

`artwork 404` and `audio 200` is the pass, and that pair is the whole design: the
audio route does not care how far along a game is, and the artwork route cares about
nothing else. Finish a game, take the token out of `localStorage` (`bs:daily`), and
the same artwork URL answers `200 image/jpeg`. A 200 on the first line means the
reveal is being served to a game still in progress, which is the answer given away in
picture form.

## When it goes wrong

**The API refuses to boot** and prints a message about `SESSION_SECRET` or
`DAILY_SALT`. Step 2. This is intentional, not a bug.

**`resolve:catalog` says ffmpeg is not installed.** It still runs, but clip length
is a guess and the opening-silence check did not happen. Install ffmpeg, open a
new terminal, and re-run with `--force`. If you have already promoted clips in
that state, you do not have to redo the listening: install ffmpeg and run
`npm run measure:catalog`, which recovers exactly the checks that were skipped.

**Everything comes back `MISS`.** Almost always no network, a proxy, or iTunes
throttling you. Try `npm run verify:audio`, which probes twenty known-good songs
and is the fastest way to tell "the provider is unreachable" apart from "our
matcher is too strict".

**`measure:catalog` reports everything as `unreachable`.** The clips did not all
die at once. Check the network, then re-run — a proxy that blocks the CDN looks
identical to seventeen dead URLs from here.

**A clip in the catalog turns out to be wrong.** Restore the backup in
`scripts/out/`, or set that song's `status` back to `review` in the decisions file
and re-run resolve with `--force`. Preview URLs also rot over time, which is why
each entry stores the provider's track id — a dead clip gets re-resolved by id
rather than searched for again, so it cannot silently become a different
recording.

**The game says "That clip failed to download."** The API could not get the preview
from the provider, and the server log has the real reason — the player deliberately
never does. Press `Try again`; it re-requests without reloading. Nothing else is
blocked: you can still guess or skip past a dead clip, which is the point of showing
it rather than hanging. If it happens for every song, the network is the suspect. If
it happens for one, that URL has rotted — `npm run measure:catalog` will report it
as `unreachable`.

To provoke that state on purpose, without editing a source file or the catalog:

```bash
printf 'globalThis.fetch = () => Promise.reject(new Error("dead CDN"));\n' > scripts/out/no-fetch.mjs
```

Move `apps/api/.audio-cache/*.bin` aside so every song is a cache miss, then start
the API with `NODE_OPTIONS="--import file://$PWD/scripts/out/no-fetch.mjs"`. Every
audio request 502s while game start, scoring, and the catalog all keep working,
because none of those touch the network. `scripts/out/` is gitignored, so nothing
you did there can be committed by accident.

There are two cache directories and they are deliberately separate, so "clear the
cache" is never an ambiguous instruction: `apps/api/.audio-cache/` holds the preview
clips (`.bin` plus a `.json` sidecar) and `apps/api/.artwork-cache/` holds cover art
(`.img` plus a `.json` sidecar). Both are gitignored, both refill on demand, and
deleting either is safe. Move both aside for the recipe above if you want to see the
reveal's no-cover-art state at the same time as a dead clip.

**The reveal shows the title on blank card stock instead of the cover.** The artwork
lookup failed and the interface is doing what it was built to do — a missing cover is
decoration that did not arrive, not something the player can act on, so they get a
printed inlay card and no error. The reason is in the server log, as always. In order
of likelihood: the network or the lookup is blocked, the cover really is not there for
that track id, or the clip came from Deezer rather than iTunes (there is no equivalent
lookup; nothing in today's catalog does this). If the dialog itself does not open, that
is a different bug — the cover is not on the path that opens it.

**A clip that should be dead still plays.** The audio response is
`Cache-Control: private, max-age=86400, immutable` and the URL is pinned to one
token per game, so the browser will happily serve a clip it already has without
asking the server. Clear `localStorage` (`bs:daily`) to get a new token and
therefore a new URL, or do a hard reload.

**Prettier or typecheck complains after you edit.** `npm run format` fixes
formatting. Markdown is excluded on purpose: the prose here is hand-wrapped and
the tables are hand-aligned.

## Command reference

| Command | What it does |
|---|---|
| `npm run dev` | API on :8787, web on :5173 |
| `npm run typecheck` | all four TypeScript projects |
| `npm test` | nine suites, 95 tests |
| `npm run format` | Prettier over code, not docs |
| `npm run verify:audio` | Phase 0 diagnostic; writes a report, changes nothing |
| `npm run resolve:catalog` | find clips, write the review sheet |
| `npm run promote:catalog` | apply approved clips to the catalog |
| `npm run measure:catalog` | measure the catalog's clips; needs ffmpeg |
