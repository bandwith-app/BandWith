import { describe, expect, it } from 'vitest';
import { longSummary, shortValue } from '../PartValue';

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
