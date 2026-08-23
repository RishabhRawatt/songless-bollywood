# 04 · Audio sources

> Status: **verified against the live APIs** · Last updated 2026-08-22
>
> `npm run verify:audio` was run from a machine with network access on
> 2026-08-22. The numbers in "What the verification found" are measured, not
> assumed. Anything that contradicts them in this document has been corrected.

## What we need

Roughly ten seconds of audio from the beginning of a song, for a few hundred
Hindi film songs, for free, with no credit card, from a source that will still
work in a year, delivered in a format the Web Audio API can decode, and obtained
in a way that does not invite a takedown.

That is a narrower filter than it looks, and it eliminates most of the obvious
answers.

## Candidates assessed

| Source | Cost | Key | Clip | Verdict |
|---|---|---|---|---|
| iTunes Search API | Free | None | ~30s AAC (`.m4a`) | **Primary — the only one that works** |
| Deezer public API | Free | None | ~30s MP3 | Last resort, contributed nothing |
| Spotify Web API | Free tier | OAuth app | `preview_url`, often null | Rejected |
| JioSaavn unofficial wrappers | Free | None | Full track | Rejected |
| YouTube audio extraction | Free | — | Full track | Rejected outright |
| Self-hosted clips | Storage | — | Anything | Deferred |

## What the verification found

Twenty well-known songs spanning 1970 to 2019 were probed on both providers.

Nineteen of the twenty had a fetchable preview clip on iTunes. Deezer matched
**zero** of the twenty. Every clip in this project therefore comes from iTunes,
and the pipeline is AAC-only in practice — the "MP3 has broader decode support"
argument for Deezer never gets to apply. Deezer stays in the code as a last
resort because it costs nothing to try, not because it is a real fallback.

Of the nineteen, fourteen were confidently correct, one needed a human listen,
and four were the wrong recording. The four are the interesting part, because
they are Bollywood-specific failure modes rather than bad luck:

**Remakes and recreations rank above originals.** Searching for *Ek Do Teen*
(*Tezaab*, 1988) returns the 2018 *Baaghi 2* recreation first. Both are called Ek
Do Teen, both are real film songs, and the newer one is more streamed. The only
reliable defence is the `(From "Film Name")` suffix on the provider's title: if it
names a film we did not ask for, reject the candidate outright.

**Different films share song titles.** Searching for *Tere Bina* (*Guru*, 2007)
returns the *1921* soundtrack song of the same name. Nothing about the title is
wrong; only the film is.

**Remixes and instrumentals hide behind the right title.** *Dum Maro Dum* came
back as `Dum Maro Dum (From "Hare Rama Hare Krishna") [Akade Festival Mix]` — the
film is correct and the recording is useless. *Jashn-E-Bahaaraa* came back as
`(Instrumental - Flute)`, which would be unguessable. A remix in the catalog is
worse than a missing song, because the snippet does not match what the player
remembers.

**Variant labels are not remixes and need a human.** iTunes returned
`Zindagi Ek Safar Hai Suhana (Male Vocals)`. It is a legitimate recording from the
right film, but there is also a female version, and only a person can say which
one the audience hears in their head. Anything carrying a bracketed label that is
neither the film name nor a `From` suffix is held for review rather than approved.

The one genuine miss was *Tujhe Dekha To Ye Jaana Sanam*, and the cause was our
query, not the catalog: concatenating a long title with a long film name
(`Tujhe Dekha To Ye Jaana Sanam Dilwale Dulhania Le Jayenge`) ranks badly. The
resolver now falls back to title-only and then title-plus-singer.

Two operational findings. **iTunes preview URLs are ephemeral CDN links**
(`mzaf_*.m4a`) and will eventually rot, so every catalog entry stores
`providerTrackId` alongside the URL — that is what lets us re-resolve the exact
same recording later instead of searching again and risking a different one. And
**ffmpeg is required for curation**: without it, clip length is unmeasured and the
opening-silence check does not run, which is the one check standing between the
player and an unwinnable 0.1-second stage.

### iTunes Search API — primary

No registration, no key, no quota dashboard. Querying the Indian storefront is
what makes it viable for this project, because Apple Music India carries a deep
Hindi film catalog that the US storefront ranks poorly.

```
GET https://itunes.apple.com/search
      ?term=tum+hi+ho+aashiqui+2
      &country=IN
      &media=music
      &entity=song
      &limit=15
```

The useful fields are `previewUrl` (about 30 seconds, AAC in an `.m4a`
container), `trackId`, `trackName`, `collectionName` — which for film music is
usually the soundtrack album and therefore the film — `artistName`, `releaseDate`
and `trackViewUrl`.

Three practical notes. The rate limit is undocumented and roughly twenty requests
per minute per IP, so the resolver sleeps 1.2 seconds between calls and stops at
the first confident match rather than trying every query strategy. `trackName`
frequently carries a `(From "Film Name")` suffix that must be stripped before the
title is stored — and read before it is stripped, because it is the strongest
signal we get. And `releaseDate` is the release date of *that release*: for a
compilation album it is the compilation's year, not the film's, so a year mismatch
on an otherwise confirmed match is expected rather than suspicious.

### Deezer public API — last resort

Also keyless. Returns a 30-second MP3.

```
GET https://api.deezer.com/search?q=kal ho naa ho
```

`data[].preview` is the clip, `data[].album.title` the album, `data[].artist.name`
the credited artist. It matched none of the twenty probe songs, so treat any
Deezer result with suspicion. Its search payload also carries no release date,
which means the year check — our second line of defence against remakes — cannot
run on a Deezer candidate at all. In practice that means a Deezer result is only
usable when its film is confirmed outright.

### Why the others are out

Spotify requires an OAuth app, and `preview_url` has been progressively removed
from responses for newer applications — many tracks now return null, and a game
whose audio field is sometimes null is not a game. Their terms also restrict
playback outside their own SDK, which is incompatible with a 100-millisecond
snippet.

The unofficial JioSaavn wrappers have by far the best Hindi catalog and return
full-length streams. They are also undocumented reverse engineering of a private
API, they disappear without notice, and they hand you the entire song rather than
a preview clip, which removes the fig leaf that makes preview usage defensible.
Building a public product on one is asking for both an outage and a letter.

Extracting audio from YouTube violates its terms of service. Not a grey area.

Self-hosting clips is the only option with no third-party risk, and it is the
option with the most copyright exposure, because you would be storing and serving
the audio yourself. It stays on the shelf unless the project ever gets big enough
to license properly.

## Legal position, stated plainly

I am not a lawyer and this is not legal advice.

The defensible reading is that these preview endpoints exist so third parties can
let people sample and then go buy or stream the track, that we use only the
30-second preview and never a full song, that we store nothing beyond a cache of
those previews, and that we link every revealed answer out to Apple Music or
Deezer so the preview does the job it was published to do.

The weak point is that we proxy the clip rather than embedding the provider's
player, which we do for anti-cheat reasons rather than to strip attribution. The
mitigations worth actually implementing are: cache only previews and never full
audio, always show source attribution and an outbound link once the answer is
revealed, keep a reachable contact address, and remove anything on request
without arguing. For a free hobby project that posture is normal. If this ever
carries ads or a subscription, get real advice first.

## Adapter design

The audio source is the least stable part of the system, so provider-shaped data
is normalised the moment it arrives and nothing downstream knows which provider
answered. The live definitions are in `scripts/lib/types.ts`; the shape is:

```ts
export type RawCandidate = {
  source: 'itunes' | 'deezer';
  /** Provider's own id. Stored so a rotted preview URL can be re-resolved. */
  providerTrackId: string;
  previewUrl: string;
  /** Title exactly as the provider gave it, suffixes and all. */
  rawTitle: string;
  album: string;
  artist: string;
  /** Year of *this release*, which for a compilation is not the film's year. */
  releaseYear: number | null;
  trackDurationMs: number;
  providerUrl: string | null;
};
```

`searchItunes` and `searchDeezer` in `scripts/lib/providers.ts` both return this
shape, so `scoreCandidate` in `scripts/lib/score.ts` is the only place that
decides whether a result is the recording we asked for. Adding a provider means
writing one search function; it does not mean touching the matcher.

## Verifying before building

`npm run verify:audio` is the Phase 0 gate. It probes the twenty-song list with
the same matcher the resolver uses, so its verdicts and the resolver's agree by
construction, and reports each song as confidently matched, needing review, or
missing, with the reasons. Output lands in `scripts/out/audio-verification.md`
with a clickable preview link per row.

It reads nothing from the catalog and writes nothing to it. Below 75%
confidently matched it exits non-zero.

## Curation workflow

The API is used **only** during curation, offline, on a developer's machine. It is
never called while somebody is playing: a live search would break the shared
daily answer, break the closed autocomplete list, remove quality control, and
walk into the rate limit.

Curation is three commands with a human in the middle of the first two.

```
npm run resolve:catalog      # search, score, write a review sheet
#   listen to every clip, set status to "approve" in the decisions file
npm run promote:catalog      # write approved clips into catalog.json
npm run measure:catalog      # confirm those clips are fit to play
```

`resolve:catalog` looks at every song in `catalog.json` that has no `audio` block,
searches iTunes (then Deezer if nothing survives), scores the candidates, probes
the winning clip, and measures its length and opening volume with ffmpeg. It
writes two files and touches nothing else:

`scripts/out/resolve-decisions.json` is the machine-readable handoff. Each entry
has a `status` of `approve`, `review`, `missing` or `skip`. The resolver only
writes `approve` itself when the film was confirmed, the title was exact, no
remix or variant label appeared, the clip was fetchable, and it does not open on
near-silence. Everything else is `review` and waits for a person. Re-running the
resolver preserves entries you have already approved or skipped, so your edits
survive; `--force` overrides that.

`scripts/out/resolve-review.md` is the listening sheet: one row per song with the
clip link, the title the provider actually returned, the album, the opening dB,
and a per-song explanation of why anything unapproved was held back, including
the runners-up and the reason each lost.

`promote:catalog` applies only `approve` entries, validates the whole catalog
against the zod schema before writing, backs up the previous version into
`scripts/out/`, and preserves the file's formatting so the diff stays readable.
Run it with `--dry-run` first. Commit the catalog change on its own, separate
from code, so a bad entry can be reverted by itself.

`measure:catalog` is the audit. It walks every song that already has an `audio`
block, re-probes the URL, measures the real clip length, and re-reads the opening
volume, then writes `scripts/out/measure-report.md` and exits non-zero if any clip
is unreachable, opens on near-silence, or is shorter than the longest stage. It
corrects `durationMs` in place and, with `--drop-unusable`, removes the `audio`
block of anything that failed. It changes nothing else — not the URL, not the
provider id, and not `verifiedAt`, which records that a person listened.

That split is the point: choosing *which recording* is a judgement and needs ears,
while length and opening volume are measurements and do not. So a catalog promoted
on a machine without ffmpeg can be repaired later without anyone listening again.
Run it whenever ffmpeg was missing during a resolve, and periodically regardless,
since preview URLs rot.

Approve nothing you have not heard. The matcher is good at rejecting remixes,
recreations and same-title songs from other films; it cannot tell you whether the
clip opens on the hook, and it cannot tell you whether a broad listener would know
the song at all.

Of twenty songs probed, fourteen were safe to auto-approve and five needed either
a human ear or a rejection. Budget for one in four.
