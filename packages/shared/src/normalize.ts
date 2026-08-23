/**
 * Transliteration-tolerant normalisation for Hindi song titles.
 *
 * Hindi has no canonical Latin spelling, so "Kal Ho Naa Ho" and "kal ho na ho"
 * are the same song and must compare equal. Every rule below exists because a
 * real spelling variant demands it. See docs/02-game-design.md.
 */

/** Digraph and letter unifications, applied in order. */
const SUBSTITUTIONS: ReadonlyArray<readonly [RegExp, string]> = [
  // Aspirated p is written both ways: "phir" / "fir".
  [/ph/g, 'f'],
  // z and j are interchangeable in practice: "zindagi" / "jindagi".
  [/z/g, 'j'],
  // v and w likewise: "woh" / "voh", "hawa" / "hava".
  [/w/g, 'v'],
  // Long vowels get doubled inconsistently: "naa" / "na", "deewani" / "diwani".
  [/aa+/g, 'a'],
  [/ee+/g, 'i'],
  [/ii+/g, 'i'],
  [/oo+/g, 'u'],
  [/uu+/g, 'u'],
];

/**
 * Collapse a title or query to a comparison key.
 *
 * `normalize('Kal Ho Naa Ho') === normalize('kal ho na ho')` // 'kalhonaho'
 */
export function normalize(input: string): string {
  let s = input.toLowerCase();

  // Strip accents so "Aashiquí" folds to "aashiqui".
  s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // Providers append things like `(From "Aashiqui 2")` and `[Remix]`.
  s = s.replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ');
  s = s.replace(/\bfrom\s+["“'][^"”']*["”']/g, ' ');

  for (const [pattern, replacement] of SUBSTITUTIONS) {
    s = s.replace(pattern, replacement);
  }

  // A trailing h after a vowel is silent and optional: "toh" / "to", "yeh" / "ye".
  s = s.replace(/([aeiou])h\b/g, '$1');

  return s.replace(/[^a-z0-9]/g, '');
}

/** Every string that should match a song, normalised and deduplicated. */
export function searchKeysFor(song: {
  title: string;
  film: string;
  aliases?: string[];
}): string[] {
  const raw = [
    song.title,
    song.film,
    `${song.title} ${song.film}`,
    ...(song.aliases ?? []),
  ];
  return [...new Set(raw.map(normalize).filter((k) => k.length > 0))];
}

/**
 * Levenshtein distance, capped for early exit. Used to forgive a typo or two in
 * autocomplete; not used to decide whether a guess is correct.
 */
export function editDistance(a: string, b: string, max = 2): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;

  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);

  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(
        (current[j - 1] ?? 0) + 1,
        (previous[j] ?? 0) + 1,
        (previous[j - 1] ?? 0) + cost,
      );
      current[j] = value;
      if (value < rowMin) rowMin = value;
    }
    // Whole row already worse than the cap; no later row can improve on it.
    if (rowMin > max) return max + 1;
    previous = current;
  }

  return previous[b.length] ?? max + 1;
}
