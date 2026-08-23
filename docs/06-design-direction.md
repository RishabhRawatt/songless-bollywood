# 06 · Design direction

> Status: proposed · Last updated 2026-08-23
>
> This is the visual thesis, not built code. Phase 3 implements it. Reviewing it
> before then is cheap; changing it after the UI is built is not.
>
> One exception: the reveal dialog is built, and it departs from the thesis. See
> "Built ahead of this document" below before Phase 3 touches it.

## The thesis

Songless is a dark grey app with green accents. It looks like a utility, which is
the right choice for a catalog with no shared visual memory. Hindi film music has
the opposite problem: it has an enormous shared visual memory, and ignoring it
would waste the best asset this project has.

So the interface is not a web app. It is a **cassette inlay card** — the folded
paper insert from a T-Series or Saregama tape, with its printed track listing,
its loud process-colour ink, and its side timings. Every element maps to
something real: the six guess rows are the numbered track list, the unlocked
duration is a side timing, the progress indicator is the tape itself moving
between two reels.

The reason to spend the boldness here is that the whole emotional payload of this
game is nostalgia, and for this catalog the cassette *is* the nostalgia. Anyone
who grew up buying Hindi film music bought it on one of these.

## Tokens

**Colour** — drawn from cassette inlay process printing, which was cheap, loud,
and slightly misregistered.

| Token | Hex | Use |
|---|---|---|
| `paper` | `#EFE6D2` | Card stock ground |
| `ink` | `#1F1B16` | Printed text, warm near-black, never `#000` |
| `marigold` | `#F2A81D` | Right film — the amber verdict |
| `vermilion` | `#D2321E` | Wrong — the red verdict, and the record dot |
| `peacock` | `#0E6E6E` | Right singer — the blue verdict |
| `tape` | `#3A322A` | Reel window, exposed tape |
| `leaf` | `#1A7A4A` | Correct — the one colour from outside the ink set |

Correct was specified here as `marigold` at full saturation, on the theory that a
cassette inlay has four process inks and a fifth is a cheat. That lost an argument with
the built game on 2026-08-23: marigold was already the same-film verdict, so the two
outcomes that matter most read as the same colour, and green is what a player expects a
right answer to be. `leaf` is the exception, and it is only used for correct.

The win should still read as a stamp rather than a status pill — a full-saturation fill
with `paper` text knocked out — which is Phase 3's to build. The provisional rows tint
at 16% and colour the left rule.

**Type** — three roles, none of them a default.

Display is **Khand**, a condensed Indian Type Foundry face that carries the
compressed, shout-y proportions of Hindi film poster lettering. It sets the
wordmark and the track titles and nothing else. Body is **Mulish**, a low-contrast
humanist sans that stays quiet next to Khand and reads well at small sizes on a
phone. Utility is **Space Mono** for timings, attempt counters, and the share
grid — anything that is a measurement rather than a word.

Once the answer is revealed, the film title also sets in Devanagari, in **Anek
Devanagari**, beneath the Latin. This is worth the extra font load: it is the
single detail that will tell an Indian player this was built for them and not
translated at them.

**Layout** — one centred card, portrait proportioned like an actual inlay,
roughly 3:4 at desktop and full-bleed on mobile. The card has a printed margin
and a hairline crop rule, because inlay cards had both.

```
┌──────────────────────────────────┐
│  ·  ·  ·  ·  crop rule ·  ·  ·   │
│   [ wordmark, Khand, oversized ] │
│                                  │
│   ╭────── reel window ───────╮   │
│   │  ◉◉◉◉◉         ◉        │   │  ← signature
│   │  SIDE A · 0:00–0:08      │   │
│   ╰──────────────────────────╯   │
│                                  │
│   01 ▓▓▓▓▓▓▓▓▓▓▓▓▓  guess row   │
│   02 ▓▓▓▓▓▓▓▓▓▓▓▓▓              │
│   03 …                           │
│                                  │
│        (▶)      [ skip ]         │
│   ┌ search a song ────────────┐  │
└──────────────────────────────────┘
```

## Signature element

The reel window. Two spools of tape sit in a cut-out; the left one starts full.
Each burned attempt transfers a visible amount of tape to the right spool and the
side timing beneath it reprints with the newly unlocked duration. It is the
progress bar, the attempt counter, and the duration display in one object, and it
is the thing someone would describe to a friend.

The numbering on the guess rows is justified here in a way it usually is not:
attempts genuinely are a sequence, and a track listing genuinely is numbered.

## Built ahead of this document: the reveal spins a record

Phase 1 built one screen this document did not plan. Finishing a game opens a dialog
with the album cover, a vinyl record turning out from behind the sleeve, and the whole
30-second preview instead of the 8 seconds the game allowed —
`apps/web/src/components/RecordDialog.tsx`, styled provisionally in `tokens.css` like
the rest of Phase 1.

The record was asked for and agreed on 2026-08-23, and it contradicts the signature
element above: a cassette inlay has a reel, not a disc. That is recorded here rather
than left for Phase 3 to trip over, with the argument on both sides.

- **For the record.** A spinning disc reads as "music is playing" to anyone, with no
  context needed; a spinning reel needs its inlay card around it before it reads as
  anything. The reveal is also the one moment that is about the song rather than about
  the puzzle, so borrowing an object from outside the inlay is defensible exactly
  there and nowhere else.
- **For the reel.** The reel window is the signature, and a signature absent from the
  game's best moment is not much of one. There is a version of this where the sleeve
  is a J-card and the disc is a spool taking up tape: same motion, same reading, one
  visual language.

Phase 3 picks one, deliberately. The behaviour underneath is not what is in question:
the dialog is where the full clip plays, the disc turns only while it is playing, and
it does not turn at all under `prefers-reduced-motion`.

Confetti arrived with it and stays — a burst in the four process inks, fired once on a
correct guess. A loss opens the same dialog, because the song is worth hearing either
way, and prints "Out of attempts." with no confetti and no celebration. Nothing here
renders before the server has said the game is over; the cover art in particular is
the film's title in picture form, which is why it comes from a route that refuses to
serve a game still in progress (`docs/05-api-contract.md`).

## Motion

One orchestrated page load: the card settles in and the reels spin up briefly, as
if the tape were being cued. After that, motion happens only when tape transfers
on a guess. No ambient animation, no scroll effects, nothing decorative.

Under `prefers-reduced-motion`, reels do not rotate — tape position changes
instantly and the timing reprints. The information is identical either way.

## Quality floor

Responsive to a 360px phone, visible keyboard focus on every control, the search
field operable entirely by keyboard with arrow-key selection, verdicts never
communicated by colour alone — each row carries a printed word as well as a fill,
which matters for the roughly one in twelve Indian men with colour vision
deficiency. Contrast on `ink` over `paper` clears AA comfortably; `marigold` is
used as a fill behind `ink`, never as text on `paper`.

## Copy voice

Plain, warm, in the interface's own voice. Buttons say what happens: "Play",
"Skip", "Guess". The empty search field reads "Search a song" and the failure
state reads "That clip would not load. Try again." — what went wrong and what to
do, no apology. When a game is lost the reveal does not say "Sorry!", it names the
song and the film and offers the outbound link. The share text carries the grid
and the attempt count and never the title.
