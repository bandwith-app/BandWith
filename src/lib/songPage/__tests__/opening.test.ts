import { describe, expect, it } from 'vitest';
import { nearestTab, ROLE_VIEW, roleOf, songTabs, roleSongView } from '../opening';

const words = '## Verse 1\nHarbor lights are burning low';
const withChords = '## Verse 1\n[G]Harbor lights are [D]burning low';

describe('the views a song has', () => {
  it('the chart made from the chords on the words counts: no song loses a view', () => {
    expect(songTabs({ lyrics: withChords })).toEqual(['lyrics', 'structure']);
    expect(songTabs({ lyrics: words })).toEqual(['lyrics']);
  });
  it('an uploaded score is a view; a song with nothing has none', () => {
    expect(songTabs({ lyrics: words, score: 'song-files/a.pdf' })).toEqual(['lyrics', 'score']);
    expect(songTabs({ lyrics: null })).toEqual([]);
  });
  it('a view the song lacks opens on the nearest', () => {
    expect(nearestTab(['lyrics', 'structure'], 'score')).toBe('structure');
    expect(nearestTab(['lyrics', 'score'], 'structure')).toBe('lyrics');
    expect(nearestTab(['score'], 'lyrics')).toBe('score');
    expect(nearestTab([], 'lyrics')).toBeNull();
  });
});

describe('the first view, by what the person plays', () => {
  it('who only sings reads the words, drums and percussion the chart, everyone else words and chords', () => {
    expect(ROLE_VIEW[roleOf('Vocals')]).toEqual({ tab: 'lyrics', chords: false });
    expect(ROLE_VIEW[roleOf('Drums')].tab).toBe('structure');
    expect(ROLE_VIEW[roleOf('Guitar')]).toEqual({ tab: 'lyrics', chords: true });
  });
  it('who sings and plays has the chords too; nobody knows: words and chords', () => {
    expect(roleOf('Vocals, Guitar')).toBe('plays');
    expect(roleOf(null)).toBe('plays');
  });
  it('Live and the reader start on the same view as the page', () => {
    expect(['Vocals', 'Drums', 'Guitar', 'Trumpet', null].map(roleSongView)).toEqual(['lyrics', 'structure', 'chords', 'chords', 'chords']);
  });
});
