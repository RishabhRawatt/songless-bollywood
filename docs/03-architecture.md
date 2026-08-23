# 03 · Architecture

> Status: implemented v1 · Last updated 2026-08-23

## Shape

Three workspaces in one repo. `apps/web` is a React SPA built by Vite.
`apps/api` is a small Express service. `packages/shared` holds the types and game
constants both of them import, so the wire format can never drift between them.

## Why there is a server at all

A pure frontend could fetch preview clips directly and this would be a weekend
project. It would also be trivially cheatable and would not work. The server
exists for four reasons.

It holds the answer. The client is told how many attempts remain and what colour
each guess earned; it is never told which song is correct until the game ends.

It proxies the audio. A direct iTunes or Deezer URL contains the artist and track
in the path, so the answer would be visible in the network tab before the first
guess. The client instead requests `/api/audio/:sessionToken`, and the server
streams the bytes with no identifying headers. Cover art for the reveal goes through
the same kind of route for the same reason, plus one of its own:
`/api/artwork/:sessionToken` serves nothing until that token's game is over, because a
soundtrack cover has the film's title printed across it. `docs/05-api-contract.md` has
the gate and why a live game gets a flat 404.

It avoids CORS. Preview endpoints are not guaranteed to send permissive CORS
headers, and we need `crossOrigin` access to decode the clip into an
`AudioBuffer`. Same-origin proxying removes the whole class of problem.

It keeps the daily salt secret, which is what makes future answers
unpredictable.

## Request flow for one game

```
browser                          api                        upstream
  │                               │                             │
  ├─ GET /api/game/daily ────────►│                             │
  │                               ├─ resolve dayIndex (IST)     │
  │                               ├─ permute catalog w/ salt    │
  │◄── { sessionToken, dayIndex,  │                             │
  │      stagesMs, attempts, finished, answer: null }           │
  │                               │                             │
  ├─ GET /api/audio/:token ──────►│                             │
  │                               ├─ look up song for token     │
  │                               ├─ fetch preview, cache ─────►│
  │◄══ audio/mpeg bytes ══════════│◄════════════════════════════│
  │                               │
  ├─ decode → AudioBuffer         │
  ├─ play window 0 → 100ms        │
  │                               │
  ├─ POST /api/guess ────────────►│
  │   { sessionToken, songId }    ├─ compare, never reveal
  │◄── { verdict, sessionToken,   │
  │      attempts, finished, answer? }
```

`answer` is present in the response only when `finished` is true. There is no
attempt *count* on the wire — the client reads `attempts.length`, because a second
copy of a number is a second thing that can disagree.

Every guess returns a fresh token. The audio URL is therefore pinned to the first
token of a game and never rebuilt from a later one, or the clip would be
re-downloaded and re-decoded on all six attempts.

## Session tokens

A session token is a stateless encrypted payload: mode, song id, attempt list, day
index, and issue time. Stateless means no session store, which means no Redis and no
database in v1, and a horizontally scaled deployment needs nothing shared but the
secret.

Concretely: AES-256-GCM with a key derived from `SESSION_SECRET` and a fresh random
IV per token, serialised as `v1.` + base64url(`iv ‖ authTag ‖ ciphertext`). The GCM
auth tag *is* the signature — a tampered token fails authentication rather than
decoding to something plausible. Decryption failure of any kind returns null, and the
plaintext is still validated with zod afterwards, because ciphertext we authenticated
is still JSON we should not trust blindly.

So the client can hold a token but cannot forge one or read one. This is the part
that must not be quietly weakened to a plain signed payload: an HMAC-signed JSON
token would pass every other test and hand out the answer.

What expires a daily token is its day index, not a TTL. The thing that goes stale is
the puzzle, not the clock.

## Anti-cheat, honestly

A determined player can always download the proxied 8 seconds and identify it
with Shazam. That is true of every game in this genre and is not worth
engineering against. What we do prevent is casual cheating: no answer in the
page source, no answer in any network response, no identifying URL, no
predictable answer sequence, and no way to submit a guess for an attempt you have
not reached.

If it ever matters, the hardening step is server-side trimming: run the clip
through ffmpeg and return only the unlocked milliseconds, so the client never
holds audio beyond the current stage. That costs CPU per request and needs a
binary dependency, so it stays out of v1 and lives in the roadmap.

## Audio pipeline in the browser

Fetch the proxied clip once as an `ArrayBuffer`, decode it once with
`AudioContext.decodeAudioData`, and keep the resulting `AudioBuffer` in a ref for
the rest of the game. Each play creates a fresh `AudioBufferSourceNode`, starts it
at offset 0, and stops it after the unlocked duration, with a very short gain
ramp at the tail so the cut is not an audible click.

`AudioContext` must be created or resumed inside a user gesture or mobile Safari
will keep it suspended. The play button is that gesture. Everything about the
audio layer is confined to one hook, `useSnippetPlayer`, and no component touches
`AudioContext` directly.

## Data model

Nothing is persisted server-side in v1. The catalog is a JSON file committed to
the repo and loaded into memory at boot. Player stats are localStorage.

```ts
type Song = {
  songId: string;          // stable slug, never reused: "tum-hi-ho-aashiqui-2"
  title: string;
  film: string;
  year: number;
  singers: string[];
  musicDirector: string;
  aliases: string[];
  audio?: {                // absent until the resolver fills it; no audio, no answer
    source: 'itunes' | 'deezer';
    url: string;             // the preview clip; an ephemeral CDN link
    providerTrackId: string; // stable id, used to re-resolve a rotted url
    durationMs: number;      // measured, not assumed; corrected by measure:catalog
    verifiedAt: string;      // a person approved this recording on this date
    providerUrl?: string;    // outbound link shown with the reveal
  };
  popularity: number;      // 1 = most known, used for autocomplete ranking
};
```

`popularity` and `audio` are both stripped before the catalog goes to the browser.
The live definition is `catalogSongSchema` in `packages/shared/src/types.ts`; if this
sketch and that schema disagree, the schema wins.

The `songId` is a hand-checked slug rather than a provider id, because a provider id
would break the catalog if we ever switch sources, and `songId` is what localStorage
stats and future database rows will reference.

`providerTrackId` exists because `url` will not last. iTunes preview URLs are
`mzaf_*.m4a` CDN links that eventually stop resolving, and searching again by
title risks landing on a different recording — a remix or a remake, which is the
exact failure the resolver works hardest to avoid. The track id lets us re-fetch
the same recording deterministically.

## When Postgres arrives

Phase 4 adds accounts, so the schema is worth designing now even though nothing
uses it. Songs move out of JSON into a `songs` table with the same columns.
`daily_puzzles` pins `(day_index, song_id, catalog_hash)` so history is
auditable and the permutation no longer has to be recomputed. `users`,
`game_results`, and `guesses` cover stats and leaderboards, with `game_results`
carrying `(user_id, day_index, attempts_used, won)` and a unique constraint on
`(user_id, day_index)` so a day cannot be played twice.

Until then, the JSON catalog is the source of truth and is treated as data, not
code — reviewed on change, and committed separately from code so a bad entry can be
reverted on its own.

Reordering entries in the file is safe: the daily picker sorts eligible songs by
`songId` before permuting, so the answer does not move when the catalog is
reformatted. What *does* move it is adding or removing a playable song, because the
permutation is pinned to the catalog only by its length.

## Caching

Preview clips are immutable, so the server caches fetched bytes on disk under
`apps/api/.audio-cache/`, keyed by song id, with a small JSON sidecar recording the
content type and byte length so a cache hit knows what to send without guessing. A
length mismatch is treated as a miss rather than served, since a truncated file will
fail to decode in the browser and look like a broken game. Bytes are written to a
temporary name and renamed, because `rename` is atomic and a crash mid-write must not
leave something that looks cached.

Concurrent misses for the same song share one upstream fetch. That is not
theoretical: React's `<StrictMode>` double-invokes effects, so the very first load in
dev asks twice.

Together that keeps upstream requests to roughly one per song ever, which matters
because these are free endpoints and we should not hammer them. The proxy route also
sends a long `Cache-Control`, so in practice the browser stops asking too.

Cover art is cached the same way and reads as a sibling of the audio cache — same path
guard, same sidecar, same atomic rename, same one-fetch-per-song dedupe — in its own
directory, `apps/api/.artwork-cache/`, so "clear the cache" is never an ambiguous
instruction. What it holds is one image per song: the 600px rendition of whatever
`artworkUrl100` an iTunes `lookup` on the stored `providerTrackId` returns. It only
ever fills on a finished game, so everything in it is an answer someone has already
seen. Nothing about artwork is stored in `catalog.json`.

## Failure modes worth designing for

Upstream preview URLs do rot — a track gets pulled and the URL 404s. The response is
deliberately **not** to validate the clip before serving the game, and **not** to fall
back to the next song in the permutation. Two reasons: starting a game would then
depend on someone else's uptime, and worse, a fallback would mean different players
got different answers on the same day depending on when they arrived and what the CDN
was doing. That is not a daily puzzle any more.

Instead the fetch is lazy and the failure is surfaced. `/api/audio/:token` returns 502
`UPSTREAM_AUDIO`, the interface says the clip failed to download and offers a retry,
and the player can still guess or skip — which `02-game-design.md` already treats as a
normal state rather than an error. The real cause goes to the server log. A rotted URL
is then repaired out of band by `measure:catalog`, which reports it as `unreachable`.

Repair means re-resolving by `providerTrackId`, not re-searching by title. A
search would happily return the 2018 recreation of a 1988 song and the catalog
would quietly start lying to players.
