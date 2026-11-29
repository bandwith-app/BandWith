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
import { getSongs, countSongs, getBandGenres } from '../songs';
import { createClient } from '@supabase/supabase-js';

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

// Hub SQL review round 2, E: with a search, archived rows were dropped in the
// app after the limit, so a search could return fewer rows than asked.
describe('a search with a limit', () => {
  it('fills the limit with songs that are not archived', async () => {
    await state.client.from('songs').insert([
      { id: `${BAND}-a1`, band_id: BAND, title: 'Blue Archived', status: 'archived' },
      { id: `${BAND}-b1`, band_id: BAND, title: 'Blue Bayou', status: 'ready' },
      { id: `${BAND}-b2`, band_id: BAND, title: 'Blue Moon', status: null },
    ]);
    expect(titles((await getSongs(BAND, { search: 'Blue', limit: 2 })).data)).toEqual(['Blue Bayou', 'Blue Moon']);
  });

  it('asks the server for both at once: not archived AND (title OR artist)', async () => {
    const urls: string[] = [];
    const real = createClient('https://example.supabase.co', 'sb_publishable_test', {
      global: { fetch: (async (u: RequestInfo | URL) => { urls.push(String(u)); return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }); }) as typeof fetch },
    });
    const saved = state.client;
    state.client = real;
    try {
      await getSongs('band-x', { search: 'Blue', limit: 5 });
    } finally {
      state.client = saved;
    }
    const q = new URL(urls[0]).searchParams;
    expect(q.getAll('or')).toEqual(['(and(or(status.is.null,status.neq.archived),or(title.ilike.%Blue%,artist.ilike.%Blue%)))']);
    expect(q.get('limit')).toBe('5');
  });
});

// Hub SQL review round 2, D: the genre suggestions read archived rows too.
describe('genre suggestions', () => {
  it('leave archived songs out', async () => {
    await state.client.from('songs').insert([
      { id: `${BAND}-g1`, band_id: BAND, title: 'Kept', genre: 'Funk', status: 'ready' },
      { id: `${BAND}-g2`, band_id: BAND, title: 'Gone', genre: 'Polka', status: 'archived' },
    ]);
    const genres = (await getBandGenres(BAND)).map((g) => g.genre);
    expect(genres).toContain('Funk');
    expect(genres).not.toContain('Polka');
  });
});
