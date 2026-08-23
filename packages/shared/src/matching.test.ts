import { describe, expect, it } from 'vitest';
import { computeVerdict } from './matching';
import type { SongMeta } from './types';

/**
 * Verdict precedence is one of the six things docs/07-conventions.md requires a
 * test for, because getting it wrong does not break the game — it silently shows
 * players a weaker hint than they earned.
 */
function song(partial: Partial<SongMeta> & { songId: string }): SongMeta {
  return {
    title: 'Some Song',
    film: 'Some Film',
    year: 2013,
    singers: ['Some Singer'],
    musicDirector: 'Some Composer',
    aliases: [],
    ...partial,
  };
}

const answer = song({
  songId: 'kabira-yeh-jawaani-hai-deewani',
  title: 'Kabira',
  film: 'Yeh Jawaani Hai Deewani',
  singers: ['Tochi Raina', 'Rekha Bhardwaj'],
});

describe('computeVerdict', () => {
  it('scores the same song as CORRECT', () => {
    expect(computeVerdict(answer, answer)).toBe('CORRECT');
  });

  it('scores a different song from the same film as SAME_FILM', () => {
    const guess = song({
      songId: 'badtameez-dil-yeh-jawaani-hai-deewani',
      title: 'Badtameez Dil',
      film: 'Yeh Jawaani Hai Deewani',
      singers: ['Benny Dayal'],
    });
    expect(computeVerdict(answer, guess)).toBe('SAME_FILM');
  });

  it('scores a shared singer from another film as SAME_SINGER', () => {
    const guess = song({
      songId: 'namak-ishq-ka-omkara',
      film: 'Omkara',
      singers: ['Rekha Bhardwaj'],
    });
    expect(computeVerdict(answer, guess)).toBe('SAME_SINGER');
  });

  it('prefers SAME_FILM when the guess shares both film and singer', () => {
    // The whole point of a strict precedence: film is the stronger hint, so a
    // guess that matches both must not be demoted to the weaker colour.
    const guess = song({
      songId: 'ilahi-yeh-jawaani-hai-deewani',
      film: 'Yeh Jawaani Hai Deewani',
      singers: ['Rekha Bhardwaj'],
    });
    expect(computeVerdict(answer, guess)).toBe('SAME_FILM');
  });

  it('scores an unrelated song as WRONG', () => {
    const guess = song({
      songId: 'malhari-bajirao-mastani',
      film: 'Bajirao Mastani',
      singers: ['Vishal Dadlani'],
    });
    expect(computeVerdict(answer, guess)).toBe('WRONG');
  });

  it('matches film and singer through transliteration, not exact spelling', () => {
    // "Yeh Jawaani Hai Deewani" and "Ye Jawani Hai Diwani" are the same film, and
    // a player who types the second spelling has earned the amber.
    const guess = song({
      songId: 'some-other-song',
      film: 'Ye Jawani Hai Diwani',
      singers: ['Someone Else'],
    });
    expect(computeVerdict(answer, guess)).toBe('SAME_FILM');
  });

  it('does not treat a shared music director as a hint', () => {
    // Deliberately not a tier: see docs/02-game-design.md.
    const guess = song({
      songId: 'kun-faya-kun-rockstar',
      film: 'Rockstar',
      singers: ['A R Rahman'],
      musicDirector: 'Pritam',
    });
    expect(computeVerdict({ ...answer, musicDirector: 'Pritam' }, guess)).toBe('WRONG');
  });
});
