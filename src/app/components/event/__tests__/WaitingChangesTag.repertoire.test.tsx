/**
 * Case 317: a song or setlist made with no signal that the server refused
 * (no longer admin, band removed, someone changed the setlist) lands in the
 * same "not saved" list as case 256: its words to copy, Try again, Remove.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, waitFor } from '@testing-library/react';

const sync = vi.hoisted(() => ({ enqueueMutation: vi.fn(async () => 'm1'), processSyncQueue: vi.fn(async () => ({})) }));
vi.mock('@/lib/offline/syncQueue', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/offline/syncQueue')>()),
  enqueueMutation: sync.enqueueMutation,
  processSyncQueue: sync.processSyncQueue,
}));
vi.mock('@/lib/services/liveOutboxApi', () => ({ liveOutboxApi: {}, applyMyOrder: vi.fn() }));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: { auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } },
}));

import { WaitingChangesTag } from '../WaitingChangesTag';
import { keepRefused, readRefusedLiveOps } from '@/lib/liveOutbox';

const refusedSong = {
  kind: 'repertoire' as const,
  what: 'song' as const,
  bandId: 'band-1',
  itemId: '0b9d1a52-3c55-4a43-9c2e-2b8f0c4f9e11',
  title: 'Brooklyn Bridge Blues',
  words: 'Brooklyn Bridge Blues · The Ferries\n\nCross the river slow',
  mutation: { type: 'create_song' as const, payload: { clientId: '0b9d1a52-3c55-4a43-9c2e-2b8f0c4f9e11', bandId: 'band-1', row: { id: '0b9d1a52-3c55-4a43-9c2e-2b8f0c4f9e11', title: 'Brooklyn Bridge Blues' } } },
};

beforeEach(() => {
  localStorage.clear();
  sync.enqueueMutation.mockClear();
  sync.processSyncQueue.mockClear();
  Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(async () => undefined) } });
});
afterEach(cleanup);

const openSheet = () => {
  render(<WaitingChangesTag userId="u-1" />);
  fireEvent.click(screen.getByRole('button', { name: /wasn’t saved|weren’t saved/ }));
  return screen.getByRole('dialog');
};

describe('317: a new song the server refused', () => {
  it('shows what it is and its words, with Copy, Try again and Remove', () => {
    keepRefused('u-1', refusedSong, 'refused');
    const sheet = openSheet();
    expect(within(sheet).getByText('New song')).toBeTruthy();
    expect(within(sheet).getByText(/Cross the river slow/)).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: 'Copy' })).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: 'Remove' })).toBeTruthy();
  });

  it('Try again: back in the queue with its own id, sent now', async () => {
    keepRefused('u-1', refusedSong, 'refused');
    const sheet = openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(sync.enqueueMutation).toHaveBeenCalledTimes(1));
    const [type, payload] = sync.enqueueMutation.mock.calls[0] as unknown as [string, unknown];
    expect(type).toBe('create_song');
    expect(payload).toEqual(refusedSong.mutation.payload);
    await waitFor(() => expect(sync.processSyncQueue).toHaveBeenCalled());
    expect(readRefusedLiveOps('u-1')).toEqual([]);
  });
});
