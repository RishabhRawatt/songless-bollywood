# 01 · Plan

> Status: draft v1 · Last updated 2026-08-21 · Owner: risha

## What we are building

A daily audio-guessing game for Hindi film music. The player hears a 0.1-second
snippet from the start of a song and tries to name it. Every wrong or skipped
guess unlocks a longer snippet — 0.5s, 1s, 2s, 4s, 8s — for six attempts total.
Get it early and you score better. One song per day, shared by everyone, plus an
endless practice mode.

It is the same core loop as Songless and the late Heardle, aimed at a catalog
those games never served.

## Why this is worth building

Every Heardle-style game that got traction was built on a Western catalog. The
handful of Bollywood attempts were weekend projects that died when Spotify or
the original Heardle shut off their audio. Meanwhile Hindi film music is one of
the most nostalgia-dense catalogs on earth, its audience already shares scores
on WhatsApp constantly, and "guess the song from the intro" is a game Indians
already play in person — antakshari is basically this with more shouting.

The gap is not the idea. The gap is that nobody has solved the boring part:
a reliable, free, legal-enough source of Hindi film audio snippets. That is the
actual product risk, and section 04 is dedicated to it.

## Non-goals for v1

We are deliberately not building accounts, a database, leaderboards, friend
challenges, custom games, a mobile app, or full-song playback. Stats live in the
browser. The catalog lives in a JSON file in the repo. Every one of those
omissions is reversible and section 03 explains how, but shipping something
playable matters more than shipping something extensible.

## The five hard problems

Most of this project is ordinary web work. These five are the parts that will
actually cost time, and each has a dedicated section later.

**1 · Getting the audio.** There is no clean, free, official Bollywood music
API. The realistic path is public 30-second preview clips from iTunes and Deezer,
both of which are free and need no API key. This is the single biggest risk and
must be verified before anything else gets built. See `04-audio-sources.md`.

**2 · Transliteration.** Hindi song titles have no canonical Latin spelling.
A player who types "kal ho na ho" must match a catalog entry stored as
"Kal Ho Naa Ho", and "Tujhe Dekha To" must match "Tujhe Dekha Toh". String
equality is useless here. We need aggressive normalisation plus a hand-written
alias list per song. This is the difference between a game that feels fair and
one that feels broken, and Western clones never had to solve it.

**3 · Songs are identified by film, not by artist.** People recall "the sad one
from Aashiqui 2" long before they recall that Arijit Singh sang it or that
Mithoon composed it. So our guess feedback cannot copy Songless's
artist/song colour scheme directly — the film has to be a first-class tier.
See `02-game-design.md`.

**4 · Snippet precision.** An HTML `<audio>` element cannot reliably start and
stop on a 100-millisecond boundary; seek and decode latency swamp the window.
The first stage of this game is 100ms. We decode the clip once into an
`AudioBuffer` with the Web Audio API and schedule exact playback windows off it.
This is a hard constraint on the frontend, not a preference.

**5 · Curation.** Searching any Bollywood title returns remixes, covers, lo-fi
flips, "unplugged" versions, reprise versions, and half a dozen entries suffixed
`(From "Film Name")`. An auto-built catalog will be full of junk and near
duplicates that make the answer ambiguous. Every song ships only after a human
has listened to the first 8 seconds and approved it.

## Decisions made

| Area | Decision | Reasoning |
|---|---|---|
| Audio source | iTunes Search API primary, Deezer fallback | Free, no API key, no billing, public preview endpoints |
| Modes | Daily puzzle + unlimited practice | Daily drives return visits and sharing; practice stops first-time bounce |
| Categories | All Bollywood, single pool | Filters need catalog depth we do not have yet |
| Database | None in v1 | No accounts means nothing to persist server-side; JSON catalog + localStorage |
| Stack | React + TypeScript + Vite, Node + Express + TypeScript | Your stack, and the server is genuinely needed for anti-cheat and CORS |
| Repo | npm workspaces monorepo | Shared types between client and server without publishing a package |
| Postgres | Schema designed now, used in Phase 4 | Cheaper to design the shape early than to retrofit it |

## Decisions still open

The product name is undecided; `bollywood-songless` is a folder name, not a
brand. Hosting is undecided but the shape (static frontend plus one small Node
service) fits every free tier. Whether to expand into Punjabi pop, Tamil, or
Telugu is a Phase 5 question that depends on whether the audio source holds up.

## What "v1 is done" means

A stranger can open the site on a phone, hear a 0.1s clip within two seconds of
tapping play, search a song by typing a rough phonetic spelling, get sensible
colour feedback on a wrong guess, finish the daily, and share a spoiler-free
result grid. The catalog has at least 150 verified songs. Nothing in the network
tab reveals the answer.
