/**
 * Walk 6-F1: a waiting song sent while its sheet was open, and changed by a
 * bandmate meanwhile. Save asks what the song's editor asks, then writes the
 * answer over what they saved.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, act } from '@testing-library/react';

const svc = vi.hoisted(() => ({ quickAddSong: vi.fn() }));
vi.mock('@/lib/services/quickAddSong', async (original) => ({ ...(await original<typeof import('@/lib/services/quickAddSong')>()), quickAddSong: svc.quickAddSong }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-admin' }, profile: null }), useOptionalAuth: () => null }));

import { AddSongSheet } from '@/app/components/songs/QuickAddSong';
import { draftOf } from '@/lib/songDraft';
import type { Song } from '@/lib/services/songs';

afterEach(cleanup);

const was = { id: 's1', band_id: 'band-1', title: 'Paper Comet', status: 'ready' } as Song;
const theirs = { ...was, lyrics: 'Their words', updated_at: '2026-12-28T10:00:00Z' } as Song;
const conflict = { theirs, draft: { ...draftOf(was), lyrics: 'My words' }, conflicts: [{ field: 'lyrics', mine: 'My words', theirs: 'Their words' }], by: null };

describe('a sent song changed by a bandmate', () => {
  it.each([
    ['Use mine', 'My words'],
    ['Use theirs', 'Their words'],
  ])('asks, and %s is written over their save', async (choice, words) => {
    svc.quickAddSong.mockReset().mockResolvedValueOnce({ conflict }).mockResolvedValueOnce({ song: theirs });
    const onSaved = vi.fn();
    render(<AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin onSaved={onSaved} waiting={was} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    });
    screen.getByText('Someone changed this song');
    screen.getByText('Their words');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: choice }));
    });
    expect(svc.quickAddSong.mock.calls[1][0].resolved).toMatchObject({ base: { updated_at: theirs.updated_at }, draft: { lyrics: words } });
    expect(onSaved).toHaveBeenCalledWith(theirs);
  });
});

describe('a sent song deleted meanwhile (walk 6, noticed)', () => {
  it('Close no longer says the song stays as it was', async () => {
    svc.quickAddSong.mockReset().mockResolvedValue({ error: new Error('This song is no longer in your library.'), gone: true });
    render(<AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin onSaved={() => {}} waiting={was} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    });
    // One tick on the chosen status, not two.
    expect(screen.getByRole('button', { name: 'Ready' }).querySelectorAll('svg')).toHaveLength(1);
    fireEvent.change(screen.getByLabelText(/song title/i), { target: { value: 'Paper Comet II' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    });
    screen.getByText('Discard this song?');
    expect(screen.queryByText('The song stays as it was.')).toBeNull();
  });
});
