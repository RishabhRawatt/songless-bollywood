# 04 · Audio sources

> Status: **assumptions unverified** · Last updated 2026-08-21
>
> This section was written without network access. Every claim about a live API
> below is from prior knowledge and **must be confirmed by running
> `npm run verify:audio` before any code is built on top of it.** If the results
> disagree with this document, the document is wrong — update it.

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
| iTunes Search API | Free | None | ~30s AAC (`.m4a`) | **Primary** |
| Deezer public API | Free | None | ~30s MP3 | **Fallback** |
| Spotify Web API | Free tier | OAuth app | `preview_url`, often null | Rejected |
| JioSaavn unofficial wrappers | Free | None | Full track | Rejected |
| YouTube audio extraction | Free | — | Full track | Rejected outright |
| Self-hosted clips | Storage | — | Anything | Deferred |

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
      &limit=10
```

The useful fields are `previewUrl` (about 30 seconds, AAC in an `.m4a`
container), `trackName`, `collectionName` — which for film music is usually the
soundtrack album and therefore the film — `artistName`, and `releaseDate`.

Two practical notes. The rate limit is undocumented and roughly twenty requests
per minute per IP, so the catalog resolver must throttle and cache rather than
fire a burst. And `trackName` frequently carries a `(From "Film Name")` suffix
that has to be stripped before the title is stored.

### Deezer public API — fallback

Also keyless. Returns a 30-second MP3, which has slightly broader browser decode
support than AAC, so it is the better clip when both sources have the song.

```
GET https://api.deezer.com/search?q=kal ho naa ho
```

`data[].preview` is the clip, `data[].album.title` the film, `data[].artist.name`
the credited artist. Coverage of older Hindi film music is patchier than Apple's
Indian storefront, which is why it is second rather than first.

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

The audio source is the least stable part of the system, so it sits behind one
interface and nothing else in the codebase knows which provider answered.

```ts
export interface AudioSourceAdapter {
  readonly name: 'itunes' | 'deezer';
  search(query: SongQuery): Promise<AudioCandidate[]>;
}

export type SongQuery = { title: string; film?: string; year?: number };

export type AudioCandidate = {
  source: 'itunes' | 'deezer';
  previewUrl: string;
  title: string;
  album: string;
  artist: string;
  durationMs: number;
};
```

The resolver tries adapters in order and stops at the first candidate a human
approves. Swapping providers later means writing one file, not touching game
logic.

## Verifying before building

`scripts/verify-audio-sources.ts` is the first thing to run on your machine. It
takes a list of well-known Hindi film songs, queries both providers, and reports
for each one whether a preview URL came back, how long the clip is, what content
type it serves, and whether the first 100 milliseconds are silent.

Its output answers the only question that matters right now: is there enough
Bollywood audio behind these free endpoints to build a game on? If the answer is
no, stop and reconsider the source before writing a single component.

## Curation workflow

The resolver never writes to the catalog directly. It writes candidates to a
review file with the preview URL attached, a human listens to the first eight
seconds of each, and approved entries are promoted into
`apps/api/src/data/catalog.json` with the title cleaned, the film corrected, the
singers filled in properly — providers routinely credit only one — and aliases
added for likely misspellings.

Reject a candidate if it is a remix, cover, reprise, unplugged or lo-fi version,
if the preview opens with more than about 200 milliseconds of silence, if the
preview starts mid-chorus in a way that gives the song away instantly, or if the
track is obscure enough that a broad listener would not know it.

Roughly one in three search results is unusable. Budget for that.
