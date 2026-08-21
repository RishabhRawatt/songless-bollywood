# 05 · API contract

> Status: draft v1 · Last updated 2026-08-21

All responses are JSON except the audio proxy. All durations are integer
milliseconds. Request and response shapes live in `packages/shared/src/types.ts`
and are validated with zod at the server boundary. If a shape here and a type
there disagree, the type wins and this file gets fixed.

Base path is `/api`. No authentication in v1.

## `GET /api/game/daily`

Starts or resumes today's puzzle. Idempotent — the client sends back a token it
already holds via the optional `token` query parameter to resume, otherwise a new
game is issued.

```json
{
  "mode": "daily",
  "sessionToken": "v1.eyJ...",
  "dayIndex": 233,
  "stagesMs": [100, 500, 1000, 2000, 4000, 8000],
  "attempts": [],
  "finished": false
}
```

## `GET /api/game/practice`

Same response shape with `"mode": "practice"` and no `dayIndex`. Always issues a
fresh random song.

## `GET /api/audio/:sessionToken`

Streams the preview clip for that session's song. Responds `audio/mpeg` or
`audio/mp4` depending on source, with a long `Cache-Control` and deliberately no
header, filename, or redirect that identifies the track. Range requests are
supported so the browser can retry a partial download.

Returns 404 if the token is invalid or expired, 502 if the upstream preview
cannot be fetched.

## `POST /api/guess`

```json
{ "sessionToken": "v1.eyJ...", "songId": "kal-ho-naa-ho-kal-ho-naa-ho" }
```

Responds with the verdict for this guess, the updated attempt list, and a fresh
token reflecting the new state.

```json
{
  "verdict": "SAME_FILM",
  "sessionToken": "v1.eyJ...",
  "attempts": [{ "songId": "...", "verdict": "SAME_FILM" }],
  "attemptsUsed": 1,
  "finished": false,
  "answer": null
}
```

`answer` stays null until `finished` is true, at which point it carries the full
song plus the outbound provider link. `verdict` is one of `CORRECT`,
`SAME_FILM`, `SAME_SINGER`, `WRONG`, `SKIPPED`.

Returns 409 if the game is already finished, 400 if `songId` is not in the
catalog.

## `POST /api/skip`

Same request minus `songId`, same response shape with `verdict: "SKIPPED"`.

## `GET /api/songs`

The full catalog for client-side autocomplete, without audio URLs.

```json
{
  "catalogHash": "sha256:9f2c...",
  "songs": [
    { "id": "tum-hi-ho-aashiqui-2", "title": "Tum Hi Ho", "film": "Aashiqui 2",
      "year": 2013, "singers": ["Arijit Singh"], "aliases": ["tum hi ho"] }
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
because some of them will be shown directly in the interface.
