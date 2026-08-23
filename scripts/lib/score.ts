import { normalize } from '../../packages/shared/src/normalize';
import type { Confidence, RawCandidate, ResolveTarget, ScoredCandidate } from './types';

/**
 * Words that mean "this is not the original recording". Matched on word
 * boundaries against the raw title and album.
 *
 * Bollywood is unusually prone to this: labels release festival mixes, lo-fi
 * flips, unplugged cuts and full recreations of old songs under the same name,
 * and all of them rank highly in search. A remix in the catalog is worse than a
 * missing song, because the snippet will not match what the player remembers.
 */
const NOT_THE_ORIGINAL = [
  'remix',
  'mix',
  'cover',
  'unplugged',
  'reprise',
  'lofi',
  'lo-fi',
  'instrumental',
  'karaoke',
  'live',
  'acoustic',
  'mashup',
  'medley',
  'tribute',
  'recreated',
  'recreation',
  'revisited',
  'nightcore',
  'slowed',
  'sped up',
  'remake',
  'remastered version',
];

/** `Ek Do Teen (From "Baaghi 2")` -> `Baaghi 2` */
export function extractFilmFromTitle(rawTitle: string): string | null {
  const match =
    /[([]\s*from\s*["“'']([^"”'')\]]+)["”'']?\s*[)\]]/i.exec(rawTitle) ??
    /[([]\s*from\s+([^)\]]+)[)\]]/i.exec(rawTitle);
  return match?.[1]?.trim() ?? null;
}

/** Strip `(From "...")`, `[Remix]`, `- Single` and similar provider noise. */
export function cleanProviderTitle(rawTitle: string): string {
  return rawTitle
    .replace(/[([][^)\]]*[)\]]/g, ' ')
    .replace(/\s*-\s*single\s*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function containsNotOriginalKeyword(text: string): string | null {
  const haystack = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  for (const word of NOT_THE_ORIGINAL) {
    if (haystack.includes(` ${word.replace(/[^a-z0-9]+/g, ' ')} `)) return word;
  }
  return null;
}

function filmsMatch(a: string, b: string): boolean {
  const x = normalize(a);
  const y = normalize(b);
  if (x.length === 0 || y.length === 0) return false;
  // Soundtrack albums get suffixed: "Guru (Original Motion Picture Soundtrack)".
  return x === y || x.includes(y) || y.includes(x);
}

/**
 * Bracketed labels that say something about *which recording* this is, once the
 * film name and the `(From "...")` suffix are discounted.
 *
 * "(Male Vocals)", "(Female Version)", "(Part 2)" and friends are real, different
 * recordings of the same title. They are not remixes, so the keyword list will
 * not catch them, and only a human can say whether it is the version people
 * actually remember.
 */
function variantLabels(rawTitle: string, film: string): string[] {
  const labels: string[] = [];
  for (const match of rawTitle.matchAll(/[([]([^)\]]+)[)\]]/g)) {
    const inner = match[1]?.trim();
    if (inner === undefined || inner.length === 0) continue;
    if (/^from\b/i.test(inner)) continue;
    if (/original motion picture|soundtrack/i.test(inner)) continue;
    if (filmsMatch(inner, film)) continue;
    labels.push(inner);
  }
  return labels;
}

/**
 * Decide whether a search result is really the recording we asked for.
 *
 * The ordering matters. A not-the-original keyword rejects outright even when
 * everything else matches, and a confirmed film outranks the release year -
 * compilation albums report the compilation's year, not the film's, so a year
 * mismatch on a confirmed film is expected rather than suspicious.
 */
export function scoreCandidate(
  target: ResolveTarget,
  candidate: RawCandidate,
): ScoredCandidate {
  const reasons: string[] = [];
  const filmFromTitle = extractFilmFromTitle(candidate.rawTitle);
  const cleanTitle = cleanProviderTitle(candidate.rawTitle);

  let confidence: Confidence = 'review';

  // 1. Title has to be the right song at all.
  const wantTitle = normalize(target.title);
  const gotTitle = normalize(cleanTitle);
  const titleExact = gotTitle === wantTitle;
  // A loose match is for the case where a provider carries a longer or shorter
  // form of the same title ("Tujhe Dekha To" vs "Tujhe Dekha To Ye Jaana Sanam").
  // It requires a prefix or suffix relation and enough shared text to be
  // meaningful, otherwise "Tum" would match "Tum Hi Ho" - a different song from
  // the same film, which is the easiest possible mistake to make here.
  const [shorter, longer] =
    gotTitle.length <= wantTitle.length ? [gotTitle, wantTitle] : [wantTitle, gotTitle];
  const titleLoose =
    shorter.length >= 8 && (longer.startsWith(shorter) || longer.endsWith(shorter));

  if (!titleExact && !titleLoose) {
    return {
      candidate,
      confidence: 'reject',
      reasons: [`title "${cleanTitle}" is not "${target.title}"`],
      filmFromTitle,
      cleanTitle,
    };
  }
  if (!titleExact) reasons.push(`title is a loose match: "${cleanTitle}"`);

  // 2. Not-the-original keywords reject regardless of anything else.
  const badWord =
    containsNotOriginalKeyword(candidate.rawTitle) ??
    containsNotOriginalKeyword(candidate.album);
  if (badWord) {
    return {
      candidate,
      confidence: 'reject',
      reasons: [`"${badWord}" in title or album - not the original recording`],
      filmFromTitle,
      cleanTitle,
    };
  }

  // 3. Film confirmation. The (From "...") suffix is the strongest signal we get,
  //    because it survives compilation albums.
  const filmConfirmedByTitle =
    filmFromTitle !== null && filmsMatch(filmFromTitle, target.film);
  const filmConfirmedByAlbum = filmsMatch(candidate.album, target.film);
  const filmContradicted =
    filmFromTitle !== null && !filmsMatch(filmFromTitle, target.film);

  if (filmContradicted) {
    return {
      candidate,
      confidence: 'reject',
      reasons: [
        `title says it is from "${filmFromTitle}" but we want "${target.film}" - likely a remake or a different song of the same name`,
      ],
      filmFromTitle,
      cleanTitle,
    };
  }

  const yearDelta =
    candidate.releaseYear === null ? null : Math.abs(candidate.releaseYear - target.year);

  if (filmConfirmedByTitle || filmConfirmedByAlbum) {
    // A loose title never auto-approves: the film is right but the song might be
    // the wrong track off the same soundtrack.
    confidence = titleExact ? 'high' : 'review';
    reasons.push(
      filmConfirmedByTitle
        ? `film confirmed by title suffix: "${filmFromTitle}"`
        : `film confirmed by album: "${candidate.album}"`,
    );
    const labels = variantLabels(candidate.rawTitle, target.film);
    if (labels.length > 0) {
      confidence = 'review';
      reasons.push(
        `title is labelled "${labels.join('", "')}" - confirm this is the version people know`,
      );
    }
    if (yearDelta !== null && yearDelta > 2) {
      // Expected on compilations; worth printing but not worth downgrading.
      reasons.push(`release year ${candidate.releaseYear} is a reissue or compilation`);
    }
  } else if (yearDelta !== null && yearDelta <= 2) {
    confidence = 'review';
    reasons.push(
      `film unconfirmed (album "${candidate.album}") but release year ${candidate.releaseYear} fits - listen before approving`,
    );
  } else {
    confidence = 'reject';
    reasons.push(
      `film unconfirmed (album "${candidate.album}") and release year ${candidate.releaseYear ?? 'unknown'} does not fit ${target.year}`,
    );
  }

  return { candidate, confidence, reasons, filmFromTitle, cleanTitle };
}

/** Best candidate wins: high over review, then the earliest release. */
export function pickBest(scored: ScoredCandidate[]): ScoredCandidate | null {
  const rank: Record<Confidence, number> = { high: 0, review: 1, reject: 2 };
  const usable = scored.filter((s) => s.confidence !== 'reject');
  if (usable.length === 0) return null;

  return (
    [...usable].sort((a, b) => {
      const byConfidence = rank[a.confidence] - rank[b.confidence];
      if (byConfidence !== 0) return byConfidence;
      return (a.candidate.releaseYear ?? 9999) - (b.candidate.releaseYear ?? 9999);
    })[0] ?? null
  );
}
