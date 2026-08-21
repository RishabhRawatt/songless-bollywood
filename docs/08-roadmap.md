# 08 · Roadmap

> Status: draft v1 · Last updated 2026-08-21

Phases are ordered by risk, not by how satisfying they are to build. The audio
question is first because a negative answer there changes everything after it.

## Phase 0 · Prove the audio exists

Run `npm run verify:audio` against thirty well-known Hindi film songs across the
1990s, 2000s, and 2010s. Record, per song, whether a preview came back from
either provider, its duration, its content type, and whether the opening 100ms is
silent.

The gate: if fewer than roughly three quarters of songs yield a usable preview,
stop and revisit the source decision before building anything.

## Phase 1 · Playable end to end, ugly

An unstyled but complete loop. Server serves a hardcoded catalog of about twenty
songs, issues session tokens, proxies audio, and scores guesses. Client decodes
the clip, plays exact snippet windows, searches the catalog, submits guesses, and
shows verdicts.

The gate: you can play a full six-attempt game on a phone and the 0.1s stage is
actually audible.

## Phase 2 · Real catalog and real matching

Build the resolver and curation workflow. Get to 150 or more verified songs.
Implement normalisation, aliases, and autocomplete ranking, and test them against
a list of deliberately misspelled queries. Add the daily permutation with the
secret salt, the IST rollover, and the missing-clip fallback.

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
