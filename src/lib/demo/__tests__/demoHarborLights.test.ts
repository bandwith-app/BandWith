import { describe, it, expect } from 'vitest';
import { buildSeed } from '../seed';

/**
 * 12-14 store capture: Harbor Lights, the demo's made-up song, showed Italian
 * section labels ("[Strofa]", "Rit.:") and "The Demo Band" as its composer.
 * The demo feeds the store screenshots, the Academy and the e2e suite: its
 * words are English, in the editor's "# Section" form like the other made-up
 * songs, and it carries a believable songwriter credit.
 */
describe('demo data: Harbor Lights', () => {
  const songs = buildSeed().songs;
  const harbor = songs.find((s) => s.title === 'Harbor Lights')!;

  it('labels its sections in English, the way the other demo songs do', () => {
    expect(harbor.lyrics).not.toMatch(/Strofa|Rit\.|Ritornello/i);
    const heads = String(harbor.lyrics).split('\n').filter((l) => l.startsWith('#'));
    expect(heads).toEqual(['# Verse 1', '# Chorus', '# Verse 2']);
    // Its chords still sit over the words (the chord editor's "chords over words" check).
    expect(harbor.lyrics).toContain('G              D\nHarbor lights are burning low');
  });

  it('has a songwriter credit, not "The Demo Band"', () => {
    expect(harbor.artist).not.toBe('The Demo Band');
    expect(harbor.chord_chart.composer).toBe(harbor.artist);
    expect(harbor.artist).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
  });

  it('no demo song keeps a non-English section label', () => {
    for (const s of songs.filter((x) => x.lyrics)) {
      expect(String(s.lyrics), s.title).not.toMatch(/^\s*(?:#+\s*|\[)?(Strofa|Rit\.?|Ritornello|Ponte|Estrofa|Estribillo|Couplet|Refrain|Strophe)\b/im);
    }
  });
});
