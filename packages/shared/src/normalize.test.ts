import { describe, expect, it } from 'vitest';
import { editDistance, normalize } from './normalize';
import { computeVerdict } from './matching';
import type { SongMeta } from './types';

describe('normalize', () => {
  it('folds long-vowel spelling variants', () => {
    expect(normalize('Kal Ho Naa Ho')).toBe(normalize('kal ho na ho'));
    expect(normalize('Deewani Mastani')).toBe(normalize('Diwani Mastani'));
  });

  it('folds interchangeable consonants', () => {
    expect(normalize('Zindagi')).toBe(normalize('Jindagi'));
    expect(normalize('Woh Lamhe')).toBe(normalize('Voh Lamhe'));
    expect(normalize('Phir Le Aaya Dil')).toBe(normalize('Fir Le Aya Dil'));
  });

  it('drops optional trailing h', () => {
    expect(normalize('Tujhe Dekha Toh')).toBe(normalize('Tujhe Dekha To'));
  });

  it('strips provider suffixes', () => {
    expect(normalize('Tum Hi Ho (From "Aashiqui 2")')).toBe(normalize('Tum Hi Ho'));
  });

  it('does not collapse genuinely different songs', () => {
    expect(normalize('Tum Hi Ho')).not.toBe(normalize('Tum Ho'));
  });
});

describe('editDistance', () => {
  it('returns over the cap instead of an exact large distance', () => {
    expect(editDistance('kalhonaho', 'kalhonaho')).toBe(0);
    expect(editDistance('kalhonaho', 'kalhonah')).toBe(1);
    expect(editDistance('kalhonaho', 'totallyunrelated')).toBeGreaterThan(2);
  });
});

const song = (over: Partial<SongMeta> & Pick<SongMeta, 'songId'>): SongMeta => ({
  title: 'T',
  film: 'F',
  year: 2000,
  singers: ['S'],
  musicDirector: 'M',
  aliases: [],
  ...over,
});

describe('computeVerdict', () => {
  const answer = song({
    songId: 'deewani-mastani-bajirao-mastani',
    film: 'Bajirao Mastani',
    singers: ['Shreya Ghoshal'],
  });

  it('reports CORRECT on an exact song match', () => {
    expect(computeVerdict(answer, answer)).toBe('CORRECT');
  });

  it('prefers SAME_FILM over SAME_SINGER when both match', () => {
    const other = song({
      songId: 'malhari-bajirao-mastani',
      film: 'Bajirao Mastani',
      singers: ['Shreya Ghoshal'],
    });
    expect(computeVerdict(answer, other)).toBe('SAME_FILM');
  });

  it('reports SAME_SINGER when only a singer overlaps', () => {
    const other = song({
      songId: 'ghoomar-padmaavat',
      film: 'Padmaavat',
      singers: ['Shreya Ghoshal'],
    });
    expect(computeVerdict(answer, other)).toBe('SAME_SINGER');
  });

  it('reports WRONG when nothing overlaps', () => {
    expect(computeVerdict(answer, song({ songId: 'x' }))).toBe('WRONG');
  });
});
