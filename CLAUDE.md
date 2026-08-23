# Bollywood Songless — working agreement

A daily audio-guessing game for Hindi film music. Hear 0.1s of a song, guess it;
wrong guesses unlock longer snippets. Read `docs/01-plan.md` before doing
anything substantial.

## Read these first

| Question | File |
|---|---|
| What are we building and why | `docs/01-plan.md` |
| Rules, snippet ladder, matching, daily logic | `docs/02-game-design.md` |
| System design, anti-cheat, data model | `docs/03-architecture.md` |
| Where audio comes from, and the legal position | `docs/04-audio-sources.md` |
| Endpoint shapes | `docs/05-api-contract.md` |
| Visual identity | `docs/06-design-direction.md` |
| Coding standards | `docs/07-conventions.md` |
| What to build next | `docs/08-roadmap.md` |
| How to run it and check it works | `docs/09-runbook.md` |
| How to add more songs to the catalog | `docs/10-adding-songs.md` |

## Current state

**The game is playable end to end.** Phases 0, 0.5 and 1 are cleared; Phase 2 in
`docs/08-roadmap.md` is next. `docs/09-runbook.md` §10 is how to play it and what to
check.

Phase 0 (2026-08-22) established that iTunes covers Hindi film music well and Deezer
does not cover it at all, and exposed the two Bollywood-specific hazards written up
in `docs/04-audio-sources.md`: recreations of old songs under new films, and
different films sharing a song title.

Phase 0.5 (2026-08-23) is the curation pipeline. `/api/health` reports
`15/18 playable`, every one of those clips heard by a human and then measured with
ffmpeg for real length and opening volume. Three songs have no audio and are not
eligible to be an answer:

| Song | Why |
|---|---|
| `tujhe-dekha-to-dilwale-dulhania-le-jayenge` | only candidate was a `[Dialogues Version]` album; needs a listen |
| `chaiyya-chaiyya-dil-se` | preview opened at -82.5 dB, so the 0.1s stage was silence |
| `pehla-nasha-jo-jeeta-wohi-sikandar` | preview opened at -71.6 dB, same problem |

The last two were dropped by `measure:catalog -- --drop-unusable`. The songs are
still in the catalog, so re-resolving them later is the fix; they are not gone.

Phase 1 (2026-08-23) is the loop: encrypted session tokens, the real IST daily, the
audio proxy with its disk cache, verdict scoring, and a deliberately plain client
that decodes one clip and plays exact millisecond windows against it. The daily was
moved up from Phase 2 on purpose — a placeholder `dayIndex % length` would have
broken the rule below about the answer not being client-computable. Phase 3 replaces
all of the markup and CSS, so do not invest in it.

The reveal (2026-08-23) is the one thing built outside the phase plan, on request.
Finishing a game now opens a dialog with the album cover, a record spinning out of the
sleeve, the whole ~30s preview instead of the 8s the game allowed, and confetti on a
win — a loss opens the same dialog with no confetti, because the song is worth hearing
either way. It added `GET /api/artwork/:sessionToken` and a second disk cache
(`apps/api/.artwork-cache/`); `catalog.json` was not touched. The record contradicts
the cassette-reel signature in `docs/06-design-direction.md`, which records the
conflict and leaves the choice to Phase 3. The styling is provisional like the rest of
Phase 1; the artwork route, `playFull()`, and the finish predicates in
`packages/shared` are not.

Three things carried into Phase 2, all recorded in `docs/08-roadmap.md`:

- `isPlayable` only checks that an `audio` block exists. Nothing in the catalog
  records that a clip's opening was *measured*, so a silent-opening clip is kept out
  of rotation only by a human having run `measure:catalog -- --drop-unusable`. If
  that guarantee needs to be structural, it is a change to the catalog schema, not
  something to paper over in a route.
- `SongMeta` carries no `popularity`, so autocomplete cannot break ties on it the
  way `docs/02-game-design.md` specifies.
- The daily permutation is pinned to a catalog snapshot only by its length, so adding
  a song reshuffles the current cycle.

## Stack

React 18 + TypeScript + Vite (`apps/web`), Node + Express + TypeScript
(`apps/api`), shared types and game constants (`packages/shared`), npm
workspaces. No database in v1 — the catalog is JSON and stats are localStorage.

## Rules that are easy to break by accident

The answer never reaches the client before the game ends — not in a response
field, not in a URL, not in the page source. Audio is always proxied through our
own origin so no provider URL leaks the track name.

`packages/shared` is the single source of truth for durations, verdicts, and wire
types. A stage duration or verdict string written as a literal inside `apps/` is a
bug even when the value is right.

Durations are integer milliseconds and the variable name says so — `stageMs`, not
`duration`. The first stage is 0.1s; a seconds/milliseconds mixup here is a
genuinely confusing bug.

The day boundary is IST, not UTC, because the audience is Indian. Do not "fix"
this.

The audio route checks that a token is ours and does **not** check its day index.
That is deliberate: a game running across IST midnight has to keep its audio, and
the token already names the one song that request may have. Adding a day check there
looks like tightening security and is actually a bug.

The artwork route checks the opposite thing, and that asymmetry is the design. A film
soundtrack cover has the title printed across it, so cover art *is* the answer, while
audio is the puzzle. `GET /api/artwork/:sessionToken` therefore refuses unless the
token's own attempt list says the game is over, and answers a live game with a flat
404 — identical to the answer for a token that was never ours, because a distinct "not
finished yet" code would let anyone ask this route whether an arbitrary token is done.
Do not fold the two routes into one shared helper, and do not remove the gate as a
redundant check: nothing else stands between a live game and its answer in picture
form. The runbook's §10 curl pair (`artwork 404`, `audio 200`) is how you confirm it
still holds.

The daily answer must not be computable from anything the client has. It comes
from a permutation seeded with the secret `DAILY_SALT`, because the full catalog
is public.

Never edit `apps/api/src/data/catalog.json` casually — commit catalog changes
separately from code so a bad entry can be reverted on its own. Exactly two
scripts may write it: `promote:catalog` adds an `audio` block a human approved,
and `measure:catalog` corrects `durationMs` or removes a block that turned out
unplayable. Neither ever invents a URL, and no `audio` block arrives by hand.

No clip reaches a player unheard. `resolve:catalog` proposes, a human approves,
`promote:catalog` writes. A remix or a 2018 recreation of a 1988 song in the
catalog is worse than a missing song, because the snippet will not match what the
player remembers. `measure:catalog` is the one exception to needing a human, and
only because it decides nothing about *which* recording a song points at — it
answers whether the clip already chosen is long enough and audible from the first
sample. It never touches `verifiedAt`, since that field records that a person
listened.

Full standards, including naming, validation, and testing expectations, are in
`docs/07-conventions.md`. They are binding.

## Commands

```
npm install                # once
npm run dev                # api on :8787, web on :5173
npm run verify:audio       # Phase 0 gate — already cleared, re-run if sources drift
npm run resolve:catalog    # find clips, write scripts/out/resolve-review.md
npm run promote:catalog    # apply approved clips (use -- --dry-run first)
npm run measure:catalog    # check the clips already in the catalog; needs ffmpeg
npm run typecheck
npm test
```

The API refuses to boot without `SESSION_SECRET` and `DAILY_SALT`. Copy
`.env.example` to `.env` and generate two different random values.
