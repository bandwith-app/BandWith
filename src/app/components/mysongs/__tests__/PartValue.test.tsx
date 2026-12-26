import { describe, expect, it } from 'vitest';
import { longSummary, shortValue, versionWords } from '../PartValue';

describe('a part in a few characters', () => {
  it('a key is written as everywhere else', () => {
    expect(shortValue({ key: 'Ebm' } as never, 'key')).toBe('E♭m');
    expect(shortValue({ key: null } as never, 'key')).toBe('–');
  });
  it('one chord changed in a song with its chords on their own lines is one line', () => {
    const t = ((x: string, v?: Record<string, string | number>) => x.replace(/\{(\w+)\}/g, (_, k) => String(v?.[k] ?? ''))) as never;
    const from = 'Am         G\nHello from the river\nF           C\nAll the way home';
    const to = '[Am]Hello from [G]the river\n[Dm]All the way [C]home';
    expect(longSummary({ lyrics: from } as never, { lyrics: to } as never, 'words', t)).toBe('1 line changed');
  });
});

describe('how two versions differ, in plain words', () => {
  const t = ((x: string, v?: Record<string, string | number>) => x.replace(/\{(\w+)\}/g, (_, k) => String(v?.[k] ?? ''))) as never;
  const song = { title: 'Porch Song', artist: 'Theo Castellan', lyrics: '[G]One\n[D]Two\n[Em]Three', key: 'G', bpm: 96, notes: null } as never as Record<string, unknown>;
  const words = (more: Record<string, unknown>, parts?: never) => versionWords({ ...song, ...more } as never, song as never, t, parts);
  it('nothing when they are the same', () => expect(words({})).toBe(''));
  it('how many lines, and which key instead of which', () => {
    expect(words({ lyrics: '[G]One\n[D]Six\n[Em]Seven', key: 'G' })).toBe('2 lines different');
    // In another key every chord is another one: the key says it, only the line that differs is counted.
    expect(words({ lyrics: '[A]One\n[E]Two\n[F#m]Nine', key: 'A' })).toBe('1 line different · Key: A instead of G');
    expect(words({ bpm: 104 })).toBe('Tempo: 104 instead of 96 BPM');
  });
  it('what only one of them has', () => {
    expect(words({ notes: 'Capo 2' })).toBe('Note: only here');
    expect(words({ lyrics: null })).toBe('Lyrics & chords: not here');
    expect(words({ artist: 'T. Castellan' })).toBe('Artist: T. Castellan instead of Theo Castellan');
  });
  it('only the parts asked about', () => expect(words({ bpm: 104, key: 'A', lyrics: '[A]One\n[E]Two\n[F#m]Three' }, ['tempo'] as never)).toBe('Tempo: 104 instead of 96 BPM'));
});
