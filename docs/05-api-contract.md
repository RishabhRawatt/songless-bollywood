# 05 · API contract

> Status: implemented v1 · Last updated 2026-08-23

All responses are JSON except the audio proxy. All durations are integer
milliseconds. Request and response shapes live in `packages/shared/src/types.ts`
and are validated with zod at the server boundary. If a shape here and a type
there disagree, the type wins and this file gets fixed.

Base path is `/api`. No authentication in v1.

## `GET /api/game/daily`

Starts or resumes today's puzzle.

| Parameter | | |
|---|---|---|
| `token` | optional | A session token the client already holds. |

Idempotent when `token` is sent: the same game comes back, with the same token, so
a refresh is free. What decides whether a token still resumes is its **day index,
not a TTL** — the thing that expires is the puzzle, not the clock. A token from
yesterday is answered with a fresh game for today rather than an error, because
from the player's side that is not a failure.

```json
{
  "mode": "daily",
  "sessionToken": "v1.hf8mFr9D...",
  "dayIndex": 234,
  "stagesMs": [100, 500, 1000, 2000, 4000, 8000],
  "attempts": [],
  "finished": false,
  "answer": null
}
```

Returns 503 `INTERNAL` if no song in the catalog has verified audio, which is a
deployment mistake rather than a request the client can fix.

## `GET /api/game/practice`

Same response shape with `"mode": "practice"` and `"dayIndex": null` — the field is
always present and explicitly null, so the client never has to distinguish absent
from empty. Always issues a fresh random song from the playable catalog, and 503s
on an empty one for the same reason as above.

## `GET /api/audio/:sessionToken`

Streams the preview clip for that session's song. Responds `audio/mpeg` or
`audio/mp4` depending on source, with a long `Cache-Control` and deliberately no
header, filename, or redirect that identifies the track. Range requests are
supported so the browser can retry a partial download: a single `Range: bytes=a-b`
comes back as 206 with `Content-Range`, and a range past the end of the clip as 416.

Only the token's authenticity is checked, deliberately **not** its day index. A
daily game running across IST midnight has to keep its audio, and the token already
names the one song this request may have.

| Status | Code | When |
|---|---|---|
| 400 | `INVALID_TOKEN` | The token does not decrypt or authenticate. |
| 404 | `UPSTREAM_AUDIO` | The song exists but has no verified clip. |
| 502 | `UPSTREAM_AUDIO` | The provider could not be reached, or sent something that is not a clip. |

The 502 is the ordinary one. Preview URLs are ephemeral CDN links that rot, so this
is the failure the interface is actually designed around: it shows "that clip
failed to download" with a retry, and the player can still guess or skip.

## `POST /api/guess`

```json
{ "sessionToken": "v1.hf8mFr9D...", "songId": "kal-ho-naa-ho-kal-ho-naa-ho" }
```

Responds with the verdict for this guess, the updated attempt list, and a fresh
token reflecting the new state. The full `GameStateResponse` plus `verdict`, so one
response updates the whole screen.

```json
{
  "verdict": "SAME_FILM",
  "mode": "daily",
  "sessionToken": "v1.XDS09CjR...",
  "dayIndex": 234,
  "stagesMs": [100, 500, 1000, 2000, 4000, 8000],
  "attempts": [{ "songId": "...", "verdict": "SAME_FILM" }],
  "finished": false,
  "answer": null
}
```

There is no `attemptsUsed`: it is `attempts.length`, and a second copy of a number
is a second thing that can be wrong.

`answer` stays null until `finished` is true, at which point it carries the full
song plus the outbound provider link. `verdict` is one of `CORRECT`,
`SAME_FILM`, `SAME_SINGER`, `WRONG`, `SKIPPED`.

Returns 409 if the game is already finished, 400 if `songId` is not in the
catalog. A song with no clip is still a legal guess — it is in the autocomplete
list, so it has to be.

## `POST /api/skip`

Same request minus `songId`, same response shape with `verdict: "SKIPPED"` and
`songId: null` on the recorded attempt.

## `GET /api/songs`

The full catalog for client-side autocomplete, without audio URLs and without
`popularity`.

```json
{
  "catalogHash": "sha256:4c16794de2fdd6be",
  "songs": [
    { "songId": "tum-hi-ho-aashiqui-2", "title": "Tum Hi Ho", "film": "Aashiqui 2",
      "year": 2013, "singers": ["Arijit Singh"], "musicDirector": "Mithoon",
      "aliases": ["tum hi ho"] }
  ]
}
```

Shipping the whole catalog is safe — it contains every song including the answer,
so it reveals nothing — and it makes search instant with no request per keystroke.
Served with an ETag keyed on `catalogHash`.

## Errors

One shape everywhere, so the client has one code path.

```json
{ "error": { "code": "GAME_FINISHED", "message": "This game is already over." } }
```

Codes in use: `INVALID_TOKEN`, `GAME_FINISHED`, `UNKNOWN_SONG`, `UPSTREAM_AUDIO`,
`RATE_LIMITED`, `INTERNAL`. Messages are written for players, not developers,
because some of them will be shown directly in the interface. `RATE_LIMITED` is
declared but not yet raised — rate limiting is not in v1.

An error never carries a stack trace, an upstream status, or a provider hostname.
When something upstream fails, the real cause goes to the server log and the
player gets the sentence above. See `docs/07-conventions.md`.
