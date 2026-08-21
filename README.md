# Bollywood Songless

Guess the Hindi film song from a 0.1-second clip. Wrong or skipped guesses unlock
0.5s, 1s, 2s, 4s, and 8s. Six attempts, one song a day, plus unlimited practice.

The Heardle-style games that got popular were all built on Western catalogs. This
one is for Hindi film music, where the interesting problems are different: no
clean free audio API, no canonical Latin spelling for any title, and songs that
people identify by film rather than by artist.

**Status: planning and scaffold.** There is no playable game yet. The plan is
written, the repo is wired, and the first real task is verifying that the audio
source holds up.

## Getting started

```bash
npm install

cp .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# paste into SESSION_SECRET, run again, paste a different value into DAILY_SALT

npm run verify:audio    # Phase 0 gate. Do this before writing any feature code.
npm run dev             # api on :8787, web on :5173
```

`npm run verify:audio` queries iTunes and Deezer for twenty well-known Hindi film
songs and reports how many yield a usable preview clip. If fewer than three
quarters come back clean, stop and reconsider the audio source before building
anything on top of it — see `docs/04-audio-sources.md`. Install ffmpeg first if
you want the opening-silence check, which is worth having.

## Layout

```
apps/web/          React + Vite frontend
apps/api/          Express service: sessions, audio proxy, guess scoring
packages/shared/   Types, game constants, transliteration matching
scripts/           Audio verification and catalog resolution
docs/              Plan, design, architecture, conventions, roadmap
```

## Documentation

Start with `docs/01-plan.md`, which explains what this is, the five problems that
will actually cost time, and what has already been decided. `CLAUDE.md` is the
short version plus the rules that are easiest to break by accident.

## Stack

React 18, TypeScript, Vite, Node, Express, npm workspaces. No database in v1:
the song catalog is a reviewed JSON file and player stats live in the browser.
Postgres arrives with accounts in Phase 4, and the schema is already sketched in
`docs/03-architecture.md` so that is not a rewrite.

## Audio and licensing

Audio comes from the public 30-second preview endpoints that iTunes and Deezer
publish for exactly this kind of sampling. No full songs are stored or served,
every revealed answer links out to the provider, and takedown requests get
honoured without argument. `docs/04-audio-sources.md` states the position and its
weak points plainly. It is not legal advice.
