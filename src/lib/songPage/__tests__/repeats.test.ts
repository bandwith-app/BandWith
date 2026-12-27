import { describe, expect, it } from 'vitest';
import { parseLyrics } from '@/lib/lyrics';
import { normalizeLyrics } from '@/lib/songFormat';
import { repeatedSections } from '../repeats';

const of = (lyrics: string) => repeatedSections(parseLyrics(normalizeLyrics(lyrics)));

describe('a section’s name written again, with nothing under it', () => {
  it('says the first words of the one it repeats, without chords and voices', () => {
    expect(of('[Verse 1]\n[G]Last train out\n\n[Chorus]\n[C] [G]\n{bv}[C]Take me down [G]the river{/bv}\n\n[Verse 2]\nRain again\n\n[Chorus]')).toEqual([null, null, null, 'Take me down the river']);
  });
  it('in another language, and with how many times it is played', () => {
    expect(of('[Ritornello]\nTake me down\n\n[Ponte]\nHold on\n\n[Rit. x2]')).toEqual([null, null, 'Take me down']);
  });
  it('the last one with words is the one repeated', () => {
    expect(of('# Chorus 1\nTake me down\n\n# Chorus 2\nBring me back\n\n# Chorus')).toEqual([null, null, 'Bring me back']);
  });
  it('a verse of its own, or a part never written, says nothing', () => {
    expect(of('# Verse 1\nLast train\n\n# Verse 2\n\n# Solo\n\n# Solo')).toEqual([null, null, null, null]);
  });
  it('a part of chords alone is the same again', () => {
    expect(of('# Intro\n[G] [D]\n\n# Verse 1\nLast train\n\n# Intro')).toEqual([null, null, '']);
  });
});
