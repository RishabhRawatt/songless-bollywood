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

## Current state

Docs and scaffold only. No game loop yet. The next task is **Phase 0** in
`docs/08-roadmap.md`: run `npm run verify:audio` and confirm the free preview
sources actually cover Hindi film music. Everything downstream depends on the
answer, and the claims in `docs/04-audio-sources.md` are unverified until it runs.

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

The daily answer must not be computable from anything the client has. It comes
from a permutation seeded with the secret `DAILY_SALT`, because the full catalog
is public.

Never edit `apps/api/src/data/catalog.json` casually — commit catalog changes
separately from code so a bad entry can be reverted on its own.

Full standards, including naming, validation, and testing expectations, are in
`docs/07-conventions.md`. They are binding.

## Commands

```
npm install            # once
npm run verify:audio   # Phase 0 gate — do this first
npm run dev            # api on :8787, web on :5173
npm run typecheck
npm test
```

The API refuses to boot without `SESSION_SECRET` and `DAILY_SALT`. Copy
`.env.example` to `.env` and generate two different random values.
