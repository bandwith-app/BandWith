// A new score file starts at 0 (the database's rule, 346); what was transposed after picking it is written on it.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ writes: [] as unknown[], error: null as unknown }));
vi.mock('../supabase', () => ({
  supabase: { from: (table: string) => ({ update: (row: unknown) => ({ eq: (_c: string, id: string) => (h.writes.push([table, row, id]), Promise.resolve({ error: h.error })) }) }) },
}));
vi.mock('../score/store', () => ({ loadScores: () => Promise.resolve(true), heldScore: () => ({ path: 'old' }) }));
vi.mock('../services/songScores', () => ({
  saveScore: () => Promise.resolve({ problem: null }),
  removeScore: () => Promise.resolve(null),
  assignParts: () => Promise.resolve({ problem: null }),
}));

import { saveDigital } from '../score/draft';

const song = { id: 's1', band_id: 'b1' };
const replace = { file: {} as never, players: {}, on: 'old' };

beforeEach(() => {
  h.writes = [];
  h.error = null;
});

describe('saving a replaced score', () => {
  it('writes nothing more: it is at 0', async () => {
    expect(await saveDigital('u', song, replace)).toBeNull();
    expect(h.writes).toEqual([]);
  });

  it('writes what was transposed after the file was picked', async () => {
    expect(await saveDigital('u', song, { ...replace, shift: 2 })).toBeNull();
    expect(h.writes).toEqual([['songs', { score_shift: 2 }, 's1']]);
  });

  it('says when that could not be written, apart from a score that didn’t go up', async () => {
    h.error = { message: 'no' };
    expect(await saveDigital('u', song, { ...replace, shift: 2 })).toBe('shift');
  });
});
