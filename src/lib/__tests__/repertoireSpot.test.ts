import { describe, expect, it } from 'vitest';
import { newestRows, songPartsOf } from '@/lib/repertoireSpot';

describe('repertoireSpot', () => {
  it('lights every part that changed, down the page', () => {
    expect(songPartsOf(['tempo', 'key'])).toEqual(['details']);
    expect(songPartsOf(['lyrics', 'key'])).toEqual(['details', 'words']);
    expect(songPartsOf(['chords'])).toEqual(['words']);
    expect(songPartsOf(['media'])).toEqual(['files']);
    expect(songPartsOf([])).toEqual(['title']);
    expect(songPartsOf(['somethingNew'])).toEqual(['title']);
  });

  const row = (id: string, min: number) => ({ id, created_at: new Date(Date.UTC(2026, 11, 20, 12, min)).toISOString() });

  it('finds the songs just added among the ones that stayed', () => {
    expect(newestRows([row('a', 0), row('new', 9), row('b', 0)], 1)).toEqual(['new']);
    expect(newestRows([row('n1', 9), row('a', 0), row('n2', 9)], 2).sort()).toEqual(['n1', 'n2']);
  });

  it('lights no row it can’t tell apart', () => {
    expect(newestRows([row('a', 0), row('b', 0)], 1)).toEqual([]);
    expect(newestRows([row('a', 0)], 1)).toEqual([]);
    expect(newestRows([row('a', 0), { id: 'b', created_at: '' }], 1)).toEqual([]);
    expect(newestRows([row('a', 0), row('b', 5)], 0)).toEqual([]);
    expect(newestRows([row('a', 0), row('b', 5)], undefined)).toEqual([]);
  });
});
