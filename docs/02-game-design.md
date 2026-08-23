# 02 · Game design

> Status: draft v1 · Last updated 2026-08-23

## The loop

Six attempts. Each attempt plays the song from 0:00 for a fixed duration, and a
wrong or skipped guess unlocks the next duration.

| Attempt | Unlocked audio | Cumulative from 0:00 |
|---|---|---|
| 1 | 0.1s | 0.0s → 0.1s |
| 2 | 0.5s | 0.0s → 0.5s |
| 3 | 1s | 0.0s → 1.0s |
| 4 | 2s | 0.0s → 2.0s |
| 5 | 4s | 0.0s → 4.0s |
| 6 | 8s | 0.0s → 8.0s |

Playback always restarts from zero rather than continuing — the player is
re-hearing a growing window, not a moving one. Maximum unlocked audio is 8
seconds, which fits comfortably inside a 30-second preview clip and leaves
headroom if we later add a harder mode that starts mid-song.

Durations live in exactly one place, `packages/shared/src/game.ts`, as integer
milliseconds. Never as floats, never duplicated in the client.

## Guess feedback

Songless uses three colours because Western songs are identified by artist. Hindi
film songs are identified by film first, so we use four.

| Colour | Meaning | Token |
|---|---|---|
| Green | Correct song | `CORRECT` |
| Amber | Right film, wrong song | `SAME_FILM` |
| Blue | Right singer, wrong song and wrong film | `SAME_SINGER` |
| Red | Nothing matched | `WRONG` |
| Grey | Skipped | `SKIPPED` |

Precedence is strict and evaluated in that order — a guess that shares both film
and singer shows amber, because the film is the stronger hint and showing the
better hint is the friendlier choice. Singer matching compares against the full
playback-singer list, so guessing any Arijit Singh song when the answer is an
Arijit Singh song earns blue.

Deliberately not a tier: music director. Composer credit is a great hint but most
casual players do not track it, and adding a fifth colour costs more clarity than
it buys. It is a candidate for a "hard mode" hint later.

## Answer matching

This is the part most likely to make the game feel unfair, so it gets real rules.

Players do not type free text into a scoring function — they pick from an
autocomplete list built from the catalog. That alone removes most spelling
ambiguity. Normalisation exists to make the *search* forgiving, so that typing
`kal ho na ho` surfaces the entry stored as `Kal Ho Naa Ho`.

Normalisation pipeline, applied to both the query and every searchable field:

1. Lowercase, Unicode NFD, strip combining marks.
2. Strip parenthetical and bracketed segments, and any `from "..."` suffix.
3. Collapse repeated vowels: `aa`→`a`, `ee`→`i`, `ii`→`i`, `oo`→`u`, `uu`→`u`.
4. Unify interchangeable transliterations: `z`→`j`, `w`→`v`, `ph`→`f`.
5. Drop a trailing `h` that follows a vowel, so `toh`→`to`.
6. Remove everything that is not `[a-z0-9]`.

`Kal Ho Naa Ho` and `kal ho na ho` both become `kalhonaho`. `Zindagi` and
`Jindagi` both become `jindagi`.

Normalisation cannot fix everything — `Kajra Re` versus `Kajrare`, or a song
everyone calls by a lyric rather than its title. Every catalog entry therefore
carries an `aliases` array for those cases, and it is expected to grow whenever a
player reports a miss.

Ranking for autocomplete prefers a normalised prefix match on the title, then a
prefix match on the film, then a substring match, then Levenshtein distance of 2
or less. Ties break on catalog popularity rank.

As of Phase 1 only the prefix and substring tiers exist, and ties break
alphabetically: `/api/songs` strips `popularity`, so the client has nothing to rank
on. Phase 2 owns the rest — see `08-roadmap.md` for the cheapest way to get the
popularity rank across the wire without adding a field.

## Daily puzzle

The day boundary is midnight India Standard Time, not UTC. An Indian audience
expects a new song when their date changes, and a UTC rollover would flip the
puzzle at 5:30 in the morning.

`dayIndex` is the number of whole IST days since the epoch date `2026-01-01`.
The mapping from `dayIndex` to a song must be unpredictable, because the full
catalog is public — it is shipped to the browser for autocomplete. A plain
`dayIndex % catalogLength` would let anyone compute the next month of answers.

So the server derives the order from a secret: it generates a permutation of the
catalog seeded by `HMAC-SHA256(DAILY_SALT, cycleNumber)` and walks it, where
`cycleNumber` increments each time the catalog is exhausted. That gives no repeats
within a cycle, a fresh order every cycle, and nothing a client can predict.
`DAILY_SALT` is an environment variable and never leaves the server.

Adding songs mid-cycle changes the permutation, which would change today's
answer. The catalog snapshot used for the current cycle should therefore be pinned
by content hash, with new songs joining at the next cycle boundary.

That pin is not implemented in v1 and cannot be: with no database there is nowhere
to record which snapshot a cycle used. The permutation is currently tied to the
catalog only by its length, so adding a playable song reshuffles the cycle in
progress. Curate between cycles, or accept the reshuffle. Pinning arrives with
Postgres in Phase 4, where `daily_puzzles` records `(day_index, song_id,
catalog_hash)` and the answer stops being recomputed at all.

## Practice mode

Random song from the catalog, unlimited plays, no effect on daily stats. The
server issues an encrypted opaque session token per practice game so the same
anti-cheat path is used for both modes rather than a second code path.

## Screen states

The play screen has to handle: nothing loaded yet, clip downloading, clip decoded
and ready, currently playing, guess submitted and being scored, attempts
remaining, won, lost, and already-played-today-come-back-tomorrow. Every one of
these needs a real visual treatment; the two that get skipped in practice are
"clip failed to download" and "already played", and both are more common than
they sound.

Result sharing produces a spoiler-free grid of emoji squares plus the attempt
count, with no song title in the text.

## Fairness rules

Only songs a reasonably broad Hindi-film listener could plausibly know go in the
catalog. Snippets always start at 0:00 of the preview clip, so no song is harder
purely because of where the clip was cut. If a preview begins with silence, the
song is rejected during curation rather than shipped with a dead first stage —
a silent 0.1s stage is the single most frustrating possible bug in this genre.
