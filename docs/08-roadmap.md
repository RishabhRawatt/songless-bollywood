# 08 · Roadmap

> Status: Phase 0, 0.5 and 1 cleared, Phase 2 next · Last updated 2026-08-23

Phases are ordered by risk, not by how satisfying they are to build. The audio
question is first because a negative answer there changes everything after it.

## Phase 0 · Prove the audio exists — done 2026-08-22

`npm run verify:audio` was run against twenty well-known Hindi film songs
spanning 1970 to 2019. Nineteen returned a fetchable preview from iTunes; Deezer
returned none. After the matcher was rebuilt around what the run exposed —
recreations, same-title songs from other films, remixes and variant labels — the
result is fourteen confident matches, one for review, four correctly rejected and
one genuine miss.

That clears the 75% gate. The findings and the two Bollywood-specific hazards are
written up in `04-audio-sources.md`.

Carried forward: ffmpeg must be installed before clips are approved, or the
opening-silence check does not run.

## Phase 0.5 · Curation pipeline — done 2026-08-23

Three commands. `npm run resolve:catalog` searches and scores, a human listens,
`npm run promote:catalog` writes approved clips into the catalog, and
`npm run measure:catalog` checks that the promoted clips are technically fit to
play. Neither of the first two can put audio in front of a player without someone
having heard it first.

The gate was `/api/health` reporting a non-zero `playable` count with every
remaining clip measured and usable, and it is passed: **15 of 18**, all fifteen
measured with ffmpeg.

Getting there took the measure step twice over. The first 17 clips were promoted
on a machine without ffmpeg, so each stored the assumed 30000ms length and none
had been checked for a silent opening. Running `measure:catalog` corrected nine
lengths and caught two clips that open on near-silence — `chaiyya-chaiyya-dil-se`
at -82.5 dB and `pehla-nasha-jo-jeeta-wohi-sikandar` at -71.6 dB. Both would have
made the 0.1s stage unwinnable, which a player reads as the game being broken
rather than hard. `--drop-unusable` took their `audio` blocks out.

Three songs therefore have no audio: those two, plus
`tujhe-dekha-to-dilwale-dulhania-le-jayenge`, whose only candidate sits on a
`Dilwale Dulhania Le Jayenge … [Dialogues Version]` album that interleaves film
dialogue. All three remain in the catalog as songs and can be re-resolved.

Carried into Phase 1: `isPlayable` tests only for the presence of an `audio`
block. The measurement verdict is not recorded anywhere, so nothing structurally
prevents a silent-opening clip from being served — only the discipline of running
the measure step. Worth fixing in the schema if it ever bites.

## Phase 1 · Playable end to end, ugly — done 2026-08-23

An unstyled but complete loop. The server issues encrypted session tokens, proxies
audio through our own origin, and scores guesses. The client downloads and decodes
one clip and plays exact millisecond windows against it.

The gate was a full six-attempt game on a phone with an audible 0.1s stage, and it
is passed. Measured rather than guessed at: the first 100ms of the daily clip peaks
at -4.5 dBFS and averages -15 dBFS RMS, and at 375×812 the page has no horizontal
overflow with every control at least 46px tall.

**The daily was moved up from Phase 2 and built here.** A placeholder
`dayIndex % length` would have broken the rule in `CLAUDE.md` that the answer must
not be computable from what the client has, and the honest version — an IST day
index plus a permutation seeded from `HMAC-SHA256(DAILY_SALT, "cycle:N")` — is
about sixty lines. Left in Phase 2: real autocomplete ranking.

Carried into Phase 2:

- `SongMeta` carries no `popularity`, so the client cannot break autocomplete ties
  on it the way `02-game-design.md` specifies. Cheapest fix is to sort the
  `/api/songs` response by popularity, so array index *is* the rank and no field is
  added to the wire shape.
- The daily permutation is pinned to a catalog snapshot only by `n`. With no
  database there is nowhere to record which snapshot a cycle used, so adding a song
  reshuffles the current cycle. Curate between cycles, or accept it.
- No rate limiting. `RATE_LIMITED` is declared and unused.

## Phase 2 · Real catalog and real matching

Run the Phase 0.5 pipeline in bulk to reach 150 or more verified songs. Implement
normalisation, aliases, and autocomplete ranking, and test them against a list of
deliberately misspelled queries.

The missing-clip fallback this phase used to own is gone rather than done, and the
reasoning is worth keeping. At selection time there is nothing to fall back from:
the picker is handed the playable catalog, so a song with no `audio` block is never
a candidate. At fetch time a fallback would be actively wrong — two players on the
same day would get different answers depending on what the CDN was doing when they
arrived. The failure is surfaced instead. See `03-architecture.md`.

The gate: typing rough phonetic spellings of twenty songs finds all twenty.

## Phase 3 · The inlay card

Implement `06-design-direction.md`. Fonts, tokens, the reel window, the printed
track rows, the load sequence, the share grid, and every screen state including
clip-failed and already-played. Accessibility pass and a 360px phone pass.

The gate: it looks like a deliberate object rather than a template, and it is
fully keyboard operable.

## Phase 4 · Accounts and history

Introduce Postgres with the schema sketched in `03-architecture.md`. Sign-in,
server-side stats, streaks, a puzzle archive, and migration of existing
localStorage stats on first sign-in. The catalog moves from JSON into the
`songs` table.

## Phase 5 · Growth, if it earns it

Candidates, roughly in order of appeal: decade and mood filters now that the
catalog is deep enough, custom games shareable by link, a hard mode that starts
the snippet somewhere other than 0:00, a music-director hint tier, and expansion
into Punjabi, Tamil, or Telugu catalogs.

Server-side ffmpeg trimming belongs here too, as the anti-cheat hardening
described in `03-architecture.md`, if it ever becomes worth the CPU.

## Explicitly not planned

Ads, a paid tier, a native app, or anything that requires licensing audio. If any
of those become interesting, the legal posture in `04-audio-sources.md` has to be
revisited first, with actual advice.
