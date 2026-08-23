# Bollywood Songless

Guess the Hindi film song from a 0.1-second clip. Wrong or skipped guesses unlock
0.5s, 1s, 2s, 4s, and 8s. Six attempts, one song a day, plus unlimited practice.

The Heardle-style games that got popular were all built on Western catalogs. This
one is for Hindi film music, where the interesting problems are different: no
clean free audio API, no canonical Latin spelling for any title, and songs that
people identify by film rather than by artist.

**Status: playable.** Six attempts, the real IST daily, and practice mode all work;
the interface is deliberately plain until the design phase. The audio source has
been verified — iTunes covers Hindi film music, Deezer does not — and 15 of the 18
catalog songs have a clip a human approved and ffmpeg measured.

## Getting started

```bash
npm install
winget install ffmpeg    # or your platform's equivalent; the resolver needs it

cp .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# paste into SESSION_SECRET, run again, paste a different value into DAILY_SALT

npm run dev              # api on :8787, web on :5173
```

Open http://localhost:5173 and you can play immediately — the committed catalog
ships with 15 approved clips, and the API prints its playable count at boot.

To add more songs, `npm run resolve:catalog` searches iTunes for every song
that has no clip yet, scores the results, and writes a listening sheet to
`scripts/out/resolve-review.md`. Listen to each clip, set its `status` to
`approve` in `scripts/out/resolve-decisions.json`, and run
`npm run promote:catalog` to write them into the catalog. Nothing reaches a player
unheard, and `npm run promote:catalog -- --dry-run` shows you what would change.

Finally `npm run measure:catalog`, which asks a different question of the clips
you just promoted: is the URL still alive, how long is the preview really, and does
sound start at 0:00. Those are measurements rather than judgements, so it corrects
them without anyone listening again. It needs ffmpeg and says so if it is missing.

`npm run verify:audio` is the Phase 0 diagnostic and has already been run; re-run
it if the providers seem to have drifted. It touches nothing but its own report.

`docs/09-runbook.md` walks through all of the above step by step, with the output
you should expect at each one and what to do when a clip turns out to be wrong.

## Layout

```
apps/web/          React + Vite frontend
apps/api/          Express service: sessions, audio proxy, guess scoring
packages/shared/   Types, game constants, transliteration matching
scripts/           Audio verification and catalog curation
scripts/lib/       Provider search, candidate scoring, catalog read/write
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
