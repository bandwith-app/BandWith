import { describe, expect, it } from 'vitest';
import { lyricHeading } from '../lyricHeading';
import { parseLyrics } from '../lyrics';

describe('lyricHeading', () => {
  it('reads what the pattern it replaces read, on every short line', () => {
    const was = (l: string) => l.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/)?.[1] ?? null;
    const letters = ['#', ' ', 'a', '\t'];
    let lines = [''];
    for (let n = 0; n < 8; n++) {
      for (const l of lines) if ((lyricHeading(l)?.[1] ?? null) !== was(l)) expect([l, lyricHeading(l)?.[1] ?? null]).toEqual([l, was(l)]);
      lines = lines.flatMap((l) => letters.map((c) => l + c));
    }
    for (const l of ['## Chorus ##', '# Verse 1 # x', '   ###### Bridge', '####### no', '#no', '# C# minor #', '    # four spaces'])
      expect([l, lyricHeading(l)?.[1] ?? null]).toEqual([l, was(l)]);
  });

  it('a line of thousands of "#" does not hold up the song', () => {
    const from = performance.now();
    parseLyrics(`# ${'#'.repeat(60_000)}x\nHold the rail`);
    expect(performance.now() - from).toBeLessThan(1500);
  });
});
