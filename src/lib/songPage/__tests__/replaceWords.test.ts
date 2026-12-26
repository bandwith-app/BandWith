import { describe, expect, it } from 'vitest';
import { replaceWords } from '../words';

const SONG = ['# Verse 1', '[Am]Harbor lanterns on the [G]water', 'Counting [F]every passing [C]train', '', '# Chorus', '[F]Leave a light on [G]over the river'].join('\n');
const words = (s: string) => s.replace(/\[[^\]]+\]/g, '');

describe('words brought in over a song that has chords', () => {
  it('the same words: every chord stays where it was', () => {
    expect(replaceWords(SONG, words(SONG))).toEqual({ text: SONG, lost: [] });
  });

  it('other capitals, commas and line ends are the same words', () => {
    const next = words(SONG).replace('Harbor lanterns', 'harbor lanterns,').replace(/\n/g, '\r\n');
    const got = replaceWords(SONG, next);
    expect(got.lost).toEqual([]);
    expect(got.text.replace(/\r/g, '')).toBe(SONG.replace('Harbor lanterns', 'harbor lanterns,'));
  });

  it('no section names, one verse more, a word corrected: the chords follow their words', () => {
    const got = replaceWords(SONG, 'Harbor lanterns on the water\nCounting every moving train\nLeave a light on over the river\nNobody waits here anymore');
    expect(got).toEqual({ text: '[Am]Harbor lanterns on the [G]water\nCounting [F]every moving [C]train\n[F]Leave a light on [G]over the river\nNobody waits here anymore', lost: [] });
  });

  it('a line that is not there any more takes its chords with it, and it says which', () => {
    const got = replaceWords(SONG, 'Harbor lanterns on the water\nLeave a light on over the river');
    expect(got.text).toBe('[Am]Harbor lanterns on the [G]water\n[F]Leave a light on [G]over the river');
    expect(got.lost).toEqual(['C', 'F']);
  });

  it('a line of chords alone that is not in the new words is told too', () => {
    const got = replaceWords(`[Bb] [Eb]\n${SONG}`, words(SONG));
    expect(got.text).toBe(SONG);
    expect(got.lost).toEqual(['Bb', 'Eb']);
  });

  it('another song’s words take no chords', () => {
    const got = replaceWords(SONG, 'Every window on the avenue\nWaiting for the morning news');
    expect(got.text).toBe('Every window on the avenue\nWaiting for the morning news');
    expect(got.lost).toEqual(['Am', 'G', 'F', 'C']);
  });

  it('words with chords of their own, and a song with none, are taken as they are', () => {
    expect(replaceWords(SONG, '[D]Harbor lanterns on the water')).toEqual({ text: '[D]Harbor lanterns on the water', lost: [] });
    expect(replaceWords('Harbor lanterns', 'harbor  lanterns \r\n')).toEqual({ text: 'harbor  lanterns \r\n', lost: [] });
  });
});
