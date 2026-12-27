import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

// A song's options › Add to a setlist: saved as the setlist's page saves, over what was read.
const srv = vi.hoisted(() => ({ save: vi.fn(), toast: vi.fn((..._: unknown[]) => 't'), tell: vi.fn(async (..._: unknown[]) => {}) }));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/offline/repertoireQueue', async (orig) => ({ ...(await orig<typeof import('@/lib/offline/repertoireQueue')>()), saveSetlistOrQueue: srv.save }));
vi.mock('@/lib/appToast', async (orig) => ({ ...(await orig<object>()), showAppToast: srv.toast }));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: srv.tell }));

import { useAddToSetlist } from '../useAddToSetlist';
import type { Setlist, SetlistWithSongs, Song } from '@/lib/services/songs';

const lists = [
  { id: 'sl-1', band_id: 'band-1', name: 'Rooftop set', song_count: 2 },
  { id: 'sl-2', band_id: 'band-1', name: 'Friday club', song_count: 1 },
] as unknown as Setlist[];
const stored = { ...lists[0], songs: [
  { id: 'r2', song_id: 's2', set_number: 2, position: 1, vocal_parts: { lead: ['u1'] } },
  { id: 'r1', song_id: 's1', set_number: 1, position: 1 },
] } as unknown as SetlistWithSongs;
const song = { id: 's9', band_id: 'band-1', title: 'Harbor Lights', duration_seconds: 200 } as unknown as Song;
const read = vi.fn(async (): Promise<{ data: SetlistWithSongs | null; error: Error | null }> => ({ data: stored, error: null }));
const onAdded = vi.fn();
const Host: React.FC<{ of?: Song; openId?: string; bandId?: string }> = ({ of = song, openId, bandId = 'band-1' }) => {
  const to = useAddToSetlist({ setlists: lists, bandId, userId: 'me', openId, read, onAdded });
  return <>{to.actionFor(of).map((a) => <button key={a.key} onClick={a.onSelect}>{a.label}</button>)}{to.sheet}</>;
};
const pick = async (name: string) => {
  fireEvent.click(screen.getByRole('button', { name: 'Add to a setlist' }));
  await act(async () => void fireEvent.click(await screen.findByText(name)));
};

beforeEach(() => {
  srv.save.mockReset().mockResolvedValue({ saved: { rows: [] } });
  srv.toast.mockClear();
  srv.tell.mockClear();
  onAdded.mockClear();
  read.mockReset().mockResolvedValue({ data: stored, error: null });
});
afterEach(cleanup);

it('at the end of the last set, over the setlist as read; the band is told once', async () => {
  render(<Host />);
  await pick('Rooftop set');
  await waitFor(() => expect(srv.toast).toHaveBeenCalledWith('Added to Rooftop set', 'success'));
  expect(srv.save.mock.calls[0][0]).toMatchObject({
    setlistId: 'sl-1', bandId: 'band-1', name: 'Rooftop set', owner: 'me',
    songs: [{ id: 'r1', song_id: 's1', set_number: 1 }, { id: 'r2', song_id: 's2', set_number: 2 }, { song_id: 's9', set_number: 2, key: null }],
    expected: { name: 'Rooftop set', songs: [{ id: 'r1', song_id: 's1', set_number: 1, vocal_parts: null }, { id: 'r2', song_id: 's2', set_number: 2, vocal_parts: { lead: ['u1'] } }] },
  });
  expect(onAdded).toHaveBeenCalledWith('sl-1', song, expect.anything());
  expect(srv.tell).toHaveBeenCalledTimes(1);
});

it('there already: nothing is written, and it says so', async () => {
  render(<Host of={{ ...song, id: 's1' } as Song} />);
  await pick('Rooftop set');
  await waitFor(() => expect(srv.toast).toHaveBeenCalledWith('Harbor Lights is already in Rooftop set', 'info'));
  expect(srv.save).not.toHaveBeenCalled();
});

it('changed by someone else in between: read again, added to theirs', async () => {
  srv.save.mockResolvedValueOnce({ conflict: { name: 'Rooftop set', songs: [] } });
  read.mockResolvedValueOnce({ data: stored, error: null }).mockResolvedValue({ data: { ...stored, songs: [...stored.songs, { id: 'r3', song_id: 's3', set_number: 2, position: 2 }] } as unknown as SetlistWithSongs, error: null });
  render(<Host />);
  await pick('Rooftop set');
  await waitFor(() => expect(srv.toast).toHaveBeenCalledWith('Added to Rooftop set', 'success'));
  expect(srv.save.mock.calls[1][0].songs.map((s: { song_id: string }) => s.song_id)).toEqual(['s1', 's2', 's3', 's9']);
});

it('kept on the phone: said, and the band isn’t told yet', async () => {
  srv.save.mockResolvedValue({ queued: true });
  render(<Host />);
  await pick('Rooftop set');
  await waitFor(() => expect(String(srv.toast.mock.calls[0]?.[0])).toMatch(/^Added to Rooftop set\. /));
  expect(srv.tell).not.toHaveBeenCalled();
});

it('it can’t be read, or saved: nothing is said to be added', async () => {
  read.mockResolvedValue({ data: null, error: new Error('x') });
  render(<Host />);
  await pick('Rooftop set');
  await waitFor(() => expect(srv.toast).toHaveBeenCalledWith(expect.any(String), 'error'));
  expect(srv.save).not.toHaveBeenCalled();
  expect(srv.tell).not.toHaveBeenCalled();
});

it('another band’s song has no such row, and the setlist open here isn’t offered', () => {
  const { rerender } = render(<Host bandId="band-2" />);
  expect(screen.queryByRole('button', { name: 'Add to a setlist' })).toBeNull();
  rerender(<Host openId="sl-1" />);
  fireEvent.click(screen.getByRole('button', { name: 'Add to a setlist' }));
  expect(screen.queryByText('Rooftop set')).toBeNull();
  expect(screen.getByText('Friday club')).toBeTruthy();
});
