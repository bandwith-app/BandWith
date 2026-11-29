import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Q2 clean-up (hub SQL review, blocking 1): archived songs (the catalogue
 * rows archive.sql sets to 'archived') leave every list of the library.
 * Before, only two screens filtered them out; getSongs returned them all.
 */
const state = vi.hoisted(() => ({ client: null as any }));
vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return state.client;
  },
  getSafeUser: async () => ({ data: { user: { id: 'user-1' } } }),
}));

import { createDemoClient } from '@/lib/demo/demoClient';
import { getSongs, countSongs } from '../songs';

// The demo database lives for the whole file: a band of its own per test.
let BAND = '';
let n = 0;

beforeEach(async () => {
  BAND = `band-archived-${++n}`;
  state.client ??= createDemoClient();
  await state.client.from('songs').insert([
    { id: `${BAND}-ready`, band_id: BAND, title: 'Valerie', status: 'ready' },
    { id: `${BAND}-learning`, band_id: BAND, title: 'Superstition', status: 'learning' },
    { id: `${BAND}-none`, band_id: BAND, title: 'Old row', status: null },
    { id: `${BAND}-archived`, band_id: BAND, title: 'Mr. Brightside', status: 'archived' },
  ]);
});

const titles = (rows: { title: string }[] | null) => (rows ?? []).map((r) => r.title).sort();

describe('archived songs stay out of the library', () => {
  it('getSongs leaves them out by default (a song without a status stays)', async () => {
    const { data, error } = await getSongs(BAND);
    expect(error).toBeNull();
    expect(titles(data)).toEqual(['Old row', 'Superstition', 'Valerie']);
  });

  it('the list columns and a search leave them out too', async () => {
    expect(titles((await getSongs(BAND, { columns: 'list' })).data)).toEqual(['Old row', 'Superstition', 'Valerie']);
    expect(titles((await getSongs(BAND, { search: 'Bright' })).data)).toEqual([]);
  });

  it('asked for by status, or with includeArchived, they are there', async () => {
    expect(titles((await getSongs(BAND, { status: 'archived' })).data)).toEqual(['Mr. Brightside']);
    expect(titles((await getSongs(BAND, { includeArchived: true })).data)).toHaveLength(4);
  });

  it('the repertoire count leaves them out', async () => {
    expect(await countSongs(BAND)).toBe(3);
    expect(await countSongs(BAND, 'ready')).toBe(1);
  });
});
