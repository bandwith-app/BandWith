import { describe, expect, it } from 'vitest';
import { failedWords } from '../AllBandsList';

const t = ((s: string, p?: Record<string, string>) => s.replace('{band}', p?.band ?? '')) as Parameters<typeof failedWords>[2];
const a = { id: 'a', name: 'Velvet Static' };
const b = { id: 'b', name: 'Pier Six' };
const words = (failed: { name: string }[], mineState: 'read' | 'failed') => failedWords(failed, { mineState, bands: [a, b] as never }, t);

describe('"All" not read, two columns', () => {
  it('one band failed: its name is said', () => {
    expect(words([b], 'read')).toEqual({ message: 'Could not load Pier Six’s songs and setlists', quiet: [] });
  });
  it('only some failed: the list still says which', () => {
    expect(words([b], 'failed')).toEqual({ message: 'Could not load your songs and setlists', quiet: [] });
    expect(words([a, b], 'read').quiet).toEqual([]);
  });
  it('everything failed: said once', () => {
    expect(words([a, b], 'failed')).toEqual({ message: 'Could not load your songs and setlists', quiet: ['Could not load Velvet Static’s songs and setlists', 'Could not load Pier Six’s songs and setlists'] });
  });
});
