# 03 · Architecture

> Status: draft v1 · Last updated 2026-08-21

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
streams the bytes with no identifying headers.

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
  │◄── { sessionToken, stages,    │                             │
  │      attemptsUsed, catalogHash }                            │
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
  │◄── { verdict, attemptsUsed,   │
  │      finished, answer? }      │
```

`answer` is present in the response only when `finished` is true.

## Session tokens

A session token is a stateless signed payload: mode, song id, attempt list, and
issue time, HMAC-signed with a server secret. Stateless means no session store,
which means no Redis and no database in v1, and a horizontally scaled deployment
needs nothing shared but the secret.

The client can decode a token but cannot forge one, and it will not contain the
song id in plaintext — the id is encrypted, not merely signed, so decoding the
token does not reveal the answer.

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
  id: string;              // stable slug, never reused: "tum-hi-ho-aashiqui-2"
  title: string;
  film: string;
  year: number;
  singers: string[];
  musicDirector: string;
  aliases: string[];
  audio: { source: 'itunes' | 'deezer'; url: string; verifiedAt: string };
  popularity: number;      // 1 = most known, used for autocomplete ranking
};
```

The `id` is a hand-checked slug rather than a provider id, because a provider id
would break the catalog if we ever switch sources, and `id` is what localStorage
stats and future database rows will reference.

## When Postgres arrives

Phase 4 adds accounts, so the schema is worth designing now even though nothing
uses it. Songs move out of JSON into a `songs` table with the same columns.
`daily_puzzles` pins `(day_index, song_id, catalog_hash)` so history is
auditable and the permutation no longer has to be recomputed. `users`,
`game_results`, and `guesses` cover stats and leaderboards, with `game_results`
carrying `(user_id, day_index, attempts_used, won)` and a unique constraint on
`(user_id, day_index)` so a day cannot be played twice.

Until then, the JSON catalog is the source of truth and is treated as data, not
code — reviewed on change, never edited by hand in a way that reorders entries
carelessly, since ordering feeds the permutation.

## Caching

Preview clips are immutable, so the server caches fetched bytes on disk keyed by
song id and serves them with a long `Cache-Control` on the proxy route. That
keeps upstream requests to roughly one per song ever, which matters because these
are free endpoints and we should not hammer them.

## Failure modes worth designing for

Upstream preview URLs do rot — a track gets pulled and the URL 404s. The daily
puzzle must therefore validate that today's clip is fetchable before serving the
game, and fall back to the next song in the permutation if it is not, logging
loudly so the catalog entry can be repaired. A daily game that cannot play audio
is a total outage for that day.
