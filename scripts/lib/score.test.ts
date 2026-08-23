import { describe, expect, it } from 'vitest';
import {
  cleanProviderTitle,
  extractFilmFromTitle,
  pickBest,
  scoreCandidate,
} from './score';
import type { RawCandidate, ResolveTarget } from './types';

/**
 * Every case here comes from a real result of `npm run verify:audio`. The first
 * matcher accepted the wrong recording twice and rejected a correct one once, so
 * these are regressions, not hypotheticals.
 */

function target(overrides: Partial<ResolveTarget> = {}): ResolveTarget {
  return {
    songId: 'test-song',
    title: 'Tum Hi Ho',
    film: 'Aashiqui 2',
    year: 2013,
    singers: ['Arijit Singh'],
    ...overrides,
  };
}

function candidate(overrides: Partial<RawCandidate> = {}): RawCandidate {
  return {
    source: 'itunes',
    providerTrackId: '1',
    previewUrl: 'https://audio.example/preview.m4a',
    rawTitle: 'Tum Hi Ho',
    album: 'Aashiqui 2 (Original Motion Picture Soundtrack)',
    artist: 'Arijit Singh',
    releaseYear: 2013,
    trackDurationMs: 262000,
    providerUrl: null,
    ...overrides,
  };
}

describe('extractFilmFromTitle', () => {
  it('reads the film out of the provider suffix', () => {
    expect(extractFilmFromTitle('Ek Do Teen (From "Baaghi 2")')).toBe('Baaghi 2');
    expect(extractFilmFromTitle('Tere Bina [From "Guru"]')).toBe('Guru');
    expect(extractFilmFromTitle('Nadaan Parindey (From Rockstar)')).toBe('Rockstar');
  });

  it('returns null when there is no suffix', () => {
    expect(extractFilmFromTitle('Tum Hi Ho')).toBeNull();
    expect(extractFilmFromTitle('Malhari [Remix]')).toBeNull();
  });
});

describe('cleanProviderTitle', () => {
  it('strips suffixes we must not store in the catalog', () => {
    expect(cleanProviderTitle('Tum Hi Ho (From "Aashiqui 2")')).toBe('Tum Hi Ho');
    expect(cleanProviderTitle('Dum Maro Dum [Akade Festival Mix]')).toBe('Dum Maro Dum');
    expect(cleanProviderTitle('Malhari - Single')).toBe('Malhari');
  });
});

describe('scoreCandidate', () => {
  it('accepts a match whose film is confirmed by the title suffix', () => {
    const scored = scoreCandidate(
      target(),
      candidate({ rawTitle: 'Tum Hi Ho (From "Aashiqui 2")', album: 'Aashiqui 2' }),
    );
    expect(scored.confidence).toBe('high');
  });

  // The first matcher flagged this as suspect because the album is a compilation.
  // The title suffix names the film, which is the signal that survives compilations.
  it('accepts a correct song sitting on a compilation album', () => {
    const scored = scoreCandidate(
      target({
        title: 'Gulabi Aankhen',
        film: 'The Train',
        year: 1970,
        singers: ['Mohammed Rafi'],
      }),
      candidate({
        rawTitle: 'Gulabi Ankhen (From "The Train")',
        album: 'Golden Collection - Mohammed Rafi',
        releaseYear: 2011,
        artist: 'Mohammed Rafi',
      }),
    );
    expect(scored.confidence).toBe('high');
    expect(scored.reasons.join(' ')).toMatch(/reissue or compilation/);
  });

  // The 2018 Baaghi 2 recreation ranks above the 1988 Tezaab original.
  it('rejects a recreation released under another film', () => {
    const scored = scoreCandidate(
      target({
        title: 'Ek Do Teen',
        film: 'Tezaab',
        year: 1988,
        singers: ['Alka Yagnik'],
      }),
      candidate({
        rawTitle: 'Ek Do Teen (From "Baaghi 2")',
        album: 'Baaghi 2 (Original Motion Picture Soundtrack)',
        releaseYear: 2018,
      }),
    );
    expect(scored.confidence).toBe('reject');
    expect(scored.reasons.join(' ')).toMatch(/remake|different song/);
  });

  // Two unrelated films both have a song called Tere Bina.
  it('rejects a same-title song from a different film', () => {
    const scored = scoreCandidate(
      target({ title: 'Tere Bina', film: 'Guru', year: 2007, singers: ['A. R. Rahman'] }),
      candidate({
        rawTitle: 'Tere Bina',
        album: '1921 (Original Motion Picture Soundtrack)',
        releaseYear: 2018,
      }),
    );
    expect(scored.confidence).toBe('reject');
  });

  it('rejects remixes, covers and unplugged cuts', () => {
    const variants = [
      'Dum Maro Dum [Akade Festival Mix]',
      'Tum Hi Ho (Unplugged)',
      'Tum Hi Ho - Lofi Flip',
      'Tum Hi Ho (Cover Version)',
      'Tum Hi Ho (Live)',
    ];
    for (const rawTitle of variants) {
      const scored = scoreCandidate(target(), candidate({ rawTitle }));
      expect(scored.confidence, rawTitle).toBe('reject');
    }
  });

  it('rejects a remix hiding in the album name', () => {
    const scored = scoreCandidate(
      target(),
      candidate({ rawTitle: 'Tum Hi Ho', album: 'Bollywood Remix Party' }),
    );
    expect(scored.confidence).toBe('reject');
  });

  // "Tum" is a real, different song. A substring match must not pass.
  it('rejects a shorter title from the same film', () => {
    const scored = scoreCandidate(
      target(),
      candidate({ rawTitle: 'Tum (From "Aashiqui 2")' }),
    );
    expect(scored.confidence).toBe('reject');
  });

  it('holds a longer form of the same title for review rather than auto-approving', () => {
    const scored = scoreCandidate(
      target({
        title: 'Tujhe Dekha To Ye Jaana Sanam',
        film: 'Dilwale Dulhania Le Jayenge',
        year: 1995,
        singers: ['Lata Mangeshkar'],
      }),
      candidate({
        rawTitle: 'Tujhe Dekha To (From "Dilwale Dulhania Le Jayenge")',
        album: 'Dilwale Dulhania Le Jayenge',
        releaseYear: 1995,
      }),
    );
    expect(scored.confidence).toBe('review');
  });

  it('holds an unconfirmed film for review when the year fits', () => {
    const scored = scoreCandidate(
      target({ title: 'Kal Ho Naa Ho', film: 'Kal Ho Naa Ho', year: 2003 }),
      candidate({
        rawTitle: 'Kal Ho Na Ho',
        album: 'Bollywood Superhits',
        releaseYear: 2003,
      }),
    );
    expect(scored.confidence).toBe('review');
  });

  it('rejects an unconfirmed film when the year is wrong too', () => {
    const scored = scoreCandidate(
      target(),
      candidate({ rawTitle: 'Tum Hi Ho', album: 'Sad Songs', releaseYear: 2022 }),
    );
    expect(scored.confidence).toBe('reject');
  });

  // Deezer's search payload has no release date, so year can never confirm it.
  it('rejects a Deezer result whose film is unconfirmed, since it has no year', () => {
    const scored = scoreCandidate(
      target(),
      candidate({ source: 'deezer', album: 'Hindi Hits', releaseYear: null }),
    );
    expect(scored.confidence).toBe('reject');
  });

  it('matches a film against a soundtrack album suffix', () => {
    const scored = scoreCandidate(
      target({ title: 'Tere Bina', film: 'Guru', year: 2007 }),
      candidate({
        rawTitle: 'Tere Bina',
        album: 'Guru (Original Motion Picture Soundtrack)',
        releaseYear: 2007,
      }),
    );
    expect(scored.confidence).toBe('high');
  });

  // Real result: iTunes returned "Zindagi Ek Safar Hai Suhana (Male Vocals)".
  // Not a remix, so the keyword list misses it, but it is a different recording.
  it('holds a labelled variant for review', () => {
    for (const label of ['Male Vocals', 'Female Version', 'Part 2', 'Sad Version']) {
      const scored = scoreCandidate(
        target(),
        candidate({ rawTitle: `Tum Hi Ho (${label})` }),
      );
      expect(scored.confidence, label).toBe('review');
    }
  });

  it('ignores a bracket that just repeats the film or the soundtrack name', () => {
    const scored = scoreCandidate(
      target(),
      candidate({ rawTitle: 'Tum Hi Ho (Aashiqui 2)' }),
    );
    expect(scored.confidence).toBe('high');
  });
});

describe('pickBest', () => {
  it('prefers a confident match, then the earliest release', () => {
    const reissue = scoreCandidate(
      target(),
      candidate({ providerTrackId: 'reissue', releaseYear: 2014 }),
    );
    const original = scoreCandidate(
      target(),
      candidate({ providerTrackId: 'original', releaseYear: 2013 }),
    );
    const weaker = scoreCandidate(
      target(),
      candidate({
        providerTrackId: 'weak',
        album: 'Bollywood Superhits',
        releaseYear: 2013,
      }),
    );

    expect(pickBest([weaker, reissue, original])?.candidate.providerTrackId).toBe(
      'original',
    );
  });

  it('returns null when everything was rejected', () => {
    const rejected = scoreCandidate(
      target(),
      candidate({ rawTitle: 'Something Else Entirely' }),
    );
    expect(pickBest([rejected])).toBeNull();
  });
});
