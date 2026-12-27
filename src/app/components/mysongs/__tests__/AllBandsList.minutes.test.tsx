// "All": a setlist says the songs this person sees there and their minutes, as its band's list and its page do.
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

const queue = vi.hoisted(() => ({ is: [] as unknown[] }));
vi.mock('@/lib/offline/syncQueue', async (orig) => ({ ...(await orig<object>()), getPendingMutations: async () => queue.is, subscribeToSyncQueue: () => () => {} }));
vi.mock('@/lib/useBandMarks', () => ({ useBandMarks: () => ({}) }));
import { AllBandsList } from '../AllBandsList';

const song = (id: string, seconds: number) => ({ id, band_id: 'a', title: id, duration_seconds: seconds });
const row = (song_id: string, i: number) => ({ id: `r${i}`, setlist_id: 'set', song_id, position: i + 1, set_number: 1 });
const places = {
  bands: [{ id: 'a', name: 'Velvet Static' }], mineId: null, one: [], openBand: null, mineState: 'read', retry: () => {}, nameOf: () => 'Velvet Static', refresh: () => {}, gone: new Set<string>(),
  lists: {
    a: {
      at: 1, songs: [song('s1', 1800), song('s2', 1800), song('s3', 300)],
      // As it was read: before s1 got its length, with a song this member can't read counted in.
      setlists: [{ id: 'set', band_id: 'a', name: 'Rooftop set', song_count: 3, total_duration_seconds: 1800, lengths: { s1: 0, s2: 1800 }, rows: [row('s1', 0), row('hidden', 1), row('s2', 2)] }],
    },
  },
};
afterEach(() => {
  cleanup();
  queue.is = [];
});
const list = (gone: string[] = []) => render(<AllBandsList places={{ ...places, gone: new Set(gone) } as never} view="setlists" query="" onClear={() => {}} openId={null} onOpen={() => {}} />);

it('counts the songs that can be read, as they are now', () => {
  list();
  expect(screen.getByText('2 songs · 1 h')).toBeTruthy();
});
it('saved with no signal and waiting: its songs as saved here', async () => {
  queue.is = [{ type: 'save_setlist', payload: { bandId: 'a', setlistId: 'set', name: 'Rooftop set', songs: [{ id: 'r0', song_id: 's1', set_number: 1 }, { id: 'r2', song_id: 's2', set_number: 1 }, { song_id: 's3', set_number: 1 }] } }];
  list();
  await waitFor(() => expect(screen.getByText('3 songs · 1 h 5 min')).toBeTruthy());
  // A song deleted here leaves the waiting save's count too.
  cleanup();
  list(['s2']);
  await waitFor(() => expect(screen.getByText('2 songs · 35 min')).toBeTruthy());
});

it('a band that couldn’t be read: never "no match" for all of them', () => {
  const two = { ...places, bands: [...places.bands, { id: 'b', name: 'Night Owls' }] };
  const search = (lists: object) => render(<AllBandsList places={{ ...two, lists } as never} view="songs" query="zzz" onClear={() => {}} openId={null} onOpen={() => {}} />);
  search({ ...places.lists, b: 'failed' });
  expect(document.querySelector('[data-no-match]')).toBeEmptyDOMElement();
  expect(screen.getByText(/Night Owls/)).toBeTruthy();
  cleanup();
  search({ ...places.lists, b: { at: 1, songs: [], setlists: [] } });
  expect(document.querySelector('[data-no-match]')).not.toBeEmptyDOMElement();
});

it('my own place couldn’t be asked, or hasn’t answered: never "no match"', () => {
  const retry = vi.fn();
  const search = (mineState: string) => render(<AllBandsList places={{ ...places, mineState, retry } as never} view="songs" query="zzz" onClear={() => {}} openId={null} onOpen={() => {}} />);
  search('failed');
  expect(document.querySelector('[data-no-match]')).toBeEmptyDOMElement();
  screen.getByRole('button', { name: 'Try again' }).click();
  expect(retry).toHaveBeenCalledTimes(1);
  cleanup();
  search('loading');
  expect(document.querySelector('[data-no-match]')).toBeEmptyDOMElement();
  expect(screen.getByRole('status', { name: 'Loading…' })).toBeTruthy();
});
