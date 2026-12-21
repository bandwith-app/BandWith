/**
 * Case 64 (12-20 feedback, S-C8): from "From rehearsals" I set the new key;
 * the button said Saved, but the open song kept showing the old key. Now
 * the song page gets the saved song at once (and every list through
 * SONG_SAVED), so another save there never starts from the old key.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'u-admin' } }) }));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => ({ isAdmin: true, selectedBand: { id: 'b1' } }) }));
vi.mock('@/lib/flags', () => ({ useBandFlag: () => true }));
const NOTE = {
  id: 'n1', bandId: 'b1', eventId: 'e1', date: '2026-12-18', sessionId: null,
  songId: 's1', songTitle: 'Ferry Lights', preset: 'key', section: null, line: null, body: 'D',
  scope: 'band', status: 'open', markedAtS: null, createdBy: 'u-admin', okBy: null, okAt: null,
  createdAt: '2026-12-18T20:00:00Z', assignees: [],
};
vi.mock('@/app/components/event/useBandNotes', () => ({ useBandNotes: () => ({ notes: [NOTE], practised: vi.fn() }) }));
vi.mock('@/app/components/dashboard/ToPractiseCard', () => ({
  PractiseNoteRow: () => <li>Key note</li>,
  shortDay: () => 'Dec 18',
}));
vi.mock('@/app/components/dashboard/RehearsalNotes', () => ({ noteHeadline: () => 'Key · D' }));
const svc = vi.hoisted(() => ({ updateSong: vi.fn() }));
vi.mock('@/lib/services/songs', () => ({ updateSong: svc.updateSong }));
vi.mock('@/lib/services/songSuggestions', () => ({ openSuggestChange: vi.fn() }));

import { FromRehearsalStrip } from '../FromRehearsalStrip';

beforeEach(() => {
  svc.updateSong.mockReset();
  svc.updateSong.mockResolvedValue({ data: { id: 's1', key: 'D' }, error: null });
});
afterEach(cleanup);

describe('From rehearsals: the key set on the song shows at once (case 64)', () => {
  it('Set on the song: Saved, and the open song gets the new key', async () => {
    const onSaved = vi.fn();
    const seen = vi.fn();
    window.addEventListener('bw:song-saved', seen);
    render(<FromRehearsalStrip songId="s1" bandId="b1" title="Ferry Lights" onSaved={onSaved} />);
    fireEvent.click(screen.getByRole('button', { name: 'Set on the song: Key: D' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Saved: Key: D' })).toBeTruthy());
    expect(svc.updateSong).toHaveBeenCalledWith('s1', { key: 'D' });
    expect(onSaved).toHaveBeenCalledWith({ key: 'D' });
    // Lists and readers patch the song too.
    expect(seen).toHaveBeenCalled();
    expect((seen.mock.calls[0][0] as CustomEvent).detail).toEqual({ id: 's1', patch: { key: 'D' } });
    window.removeEventListener('bw:song-saved', seen);
  });

  it('a save that wrote nothing (no row) is not "Saved"', async () => {
    svc.updateSong.mockResolvedValue({ data: null, error: null });
    const onSaved = vi.fn();
    render(<FromRehearsalStrip songId="s1" bandId="b1" title="Ferry Lights" onSaved={onSaved} />);
    fireEvent.click(screen.getByRole('button', { name: 'Set on the song: Key: D' }));
    await waitFor(() => expect(screen.getByText('Not saved')).toBeTruthy());
    expect(onSaved).not.toHaveBeenCalled();
  });
});
