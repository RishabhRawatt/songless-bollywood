# 07 · Conventions and standards

> Status: binding · Last updated 2026-08-21
>
> These are rules, not suggestions. The point of writing them down before any
> feature code exists is that consistency is nearly free now and expensive later.

## Repository layout

```
bollywood-songless/
├─ apps/web/          React + Vite + TypeScript SPA
├─ apps/api/          Node + Express + TypeScript service
├─ packages/shared/   Types and game constants imported by both
├─ scripts/           Operational scripts: audio verify, catalog resolve/promote/measure
│  └─ lib/            Provider search, candidate scoring, catalog read/write
└─ docs/              This documentation
```

Nothing in `apps/web` may import from `apps/api` or the reverse. Anything both
need goes in `packages/shared`. This is the one structural rule that, if broken,
quietly makes the monorepo pointless.

`scripts/` may import from `packages/shared` by relative path — it is not a
workspace, and the relative path means a diagnostic still runs when workspace
linking is the thing that broke. Nothing in `apps/` may import from `scripts/`:
curation is offline work and must never end up on a request path.

There is exactly one candidate matcher, `scripts/lib/score.ts`. A second copy of
"is this the right recording?" logic will eventually disagree with the first.

## TypeScript

`strict` is on, plus `noUncheckedIndexedAccess`, `noImplicitOverride`, and
`exactOptionalPropertyTypes`. `any` is banned; reach for `unknown` and narrow.
Type assertions with `as` are allowed only immediately after a zod parse or a
runtime check that justifies them, and never to silence an error.

Prefer `type` over `interface` except when declaring something intended to be
implemented by multiple classes, such as `AudioSourceAdapter`.

Every exported function that crosses a workspace boundary has an explicit return
type. Inference inside a module is fine.

## The shared package is the source of truth

Wire formats, verdict enums, and the snippet ladder are declared once in
`packages/shared` and imported everywhere. If a duration or a verdict string
appears as a literal anywhere in `apps/`, that is a bug even if it is currently
correct.

## Validation

Every value entering the server from outside — request bodies, query parameters,
and every upstream API response — is parsed with zod before use. Upstream
especially: iTunes and Deezer are third parties that can change their payloads,
and an unparsed upstream response is how you get a runtime crash in production
that no test would have caught.

## Naming

`camelCase` for variables and functions, `PascalCase` for types and React
components, `SCREAMING_SNAKE_CASE` for module-level constants. Files holding a
React component are `PascalCase.tsx`; everything else is `kebab-case.ts`. Hooks
are `use-something.ts` exporting `useSomething`.

Durations always carry their unit in the name — `stageMs`, `elapsedMs` — never a
bare `duration`. Getting a milliseconds-versus-seconds mixup in a game whose
first stage is 0.1s would be a genuinely confusing bug.

Song identifiers are `songId` everywhere. Never `id` in a context where it could
be mistaken for a provider identifier.

## Error handling

The server never leaks a stack trace or an upstream error message to the client.
Errors are converted at the route boundary into the single documented error shape
with a `code` from the known set. Anything unrecognised becomes `INTERNAL` and is
logged with the real cause.

Never swallow an error to make a type check pass. If a failure is genuinely
expected and ignorable, say so in a comment explaining why.

## React

Function components only. State that belongs to one screen stays in that screen;
resist adding a state library before there is a second consumer. All audio
handling is confined to the `useSnippetPlayer` hook and no component creates an
`AudioContext`.

Side effects that talk to the network live in hooks, not in components, so a
component body stays readable as a description of what is on screen.

## Server

Route handlers are thin: parse, call a service, shape a response. Business logic
lives in `apps/api/src/services`. A handler longer than about fifteen lines is
doing something a service should be doing.

No secrets in code. `DAILY_SALT` and `SESSION_SECRET` come from the environment,
are validated at boot, and the process refuses to start without them rather than
falling back to a default — a default secret that ships is worse than a crash.

## Comments

Comment the why, never the what. A comment explaining that a loop iterates over
songs is noise; a comment explaining that the day boundary is IST because the
audience is Indian is the reason the next person does not "fix" it.

## Git

Conventional commit subjects — `feat:`, `fix:`, `docs:`, `refactor:`, `chore:`,
`test:` — written in the imperative and under about seventy characters. One
logical change per commit. The catalog JSON gets its own commits, never mixed
with code, so a bad catalog change can be reverted cleanly.

## Tests

Vitest. Not everything needs a test, but six things do, because they are the
places where a silent bug ruins the game rather than breaking it: the
normalisation and matching functions, the daily permutation being stable for a
given day and salt, verdict precedence, session token signing and rejection of
tampered tokens, the candidate matcher in `scripts/lib/score.ts`, and the clip
classifier in `scripts/lib/audio.ts`.

The matcher's tests are regressions, not hypotheticals. Every case in
`scripts/lib/score.test.ts` is a result a provider actually returned. When the
resolver picks something wrong, add the real title and album as a case before
changing the scoring, otherwise the next fix will bring the old bug back.

The functions that shell out to ffmpeg are not unit tested; the rules they feed
are. `classifyClip` is pure for that reason — deciding whether a clip is fit to
play is testable without a network or a codec, while measuring one is not worth
mocking. Running `npm run measure:catalog` for real is the test of the ffmpeg
calls themselves.

`scripts/` is typechecked too — `npm run typecheck` covers it. Operational code
that writes to the catalog is exactly the code you do not want untyped.

## Never do these

Do not send the answer to the client before the game is over, in any field, in
any shape. Do not put an upstream audio URL in a client-visible response. Do not
seed the daily puzzle from anything a client can compute. Do not edit
`catalog.json` by hand without running the validator. Do not add a dependency
that needs a paid account. Do not write an `audio` block into the catalog for a
clip nobody has listened to.
