/**
 * Review 12-22 (N2): a tempo set from a rehearsal note went straight to the
 * song, so lines timed by a .lrc file stayed on the old beats and lit at the
 * wrong moment of the recording.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'u-admin' } }) }));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => ({ isAdmin: true, selectedBand: { id: 'b1' } }) }));
vi.mock('@/lib/flags', () => ({ useBandFlag: () => true }));
const NOTE = {
  id: 'n1', bandId: 'b1', eventId: 'e1', date: '2026-12-18', sessionId: null,
  songId: 's1', songTitle: 'Paper Boats', preset: 'tempo', section: null, line: null, body: '120',
  scope: 'band', status: 'open', markedAtS: null, createdBy: 'u-admin', okBy: null, okAt: null,
  createdAt: '2026-12-18T20:00:00Z', assignees: [],
};
vi.mock('@/app/components/event/useBandNotes', () => ({ useBandNotes: () => ({ notes: [NOTE], practised: vi.fn() }) }));
vi.mock('@/app/components/dashboard/ToPractiseCard', () => ({ PractiseNoteRow: () => <li>Tempo note</li>, shortDay: () => 'Dec 18' }));
vi.mock('@/app/components/dashboard/RehearsalNotes', () => ({ noteHeadline: () => 'Tempo' }));
const svc = vi.hoisted(() => ({ updateSong: vi.fn(async () => ({ data: { id: 's1' }, error: null })), row: { data: null as unknown, error: null as unknown } }));
vi.mock('@/lib/services/songs', () => ({ updateSong: svc.updateSong }));
vi.mock('@/lib/services/songSuggestions', () => ({ openSuggestChange: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => svc.row }) }) }) } }));

import { FromRehearsalStrip } from '../FromRehearsalStrip';

afterEach(() => {
  cleanup();
  svc.updateSong.mockClear();
});

const timing = { v: 1, hash: 'x', at: [2, 6], mode: 'tap', from: 'lrc', ms: [2000, 6000] };

describe('a tempo set from a rehearsal note', () => {
  it('lines timed by a .lrc file keep their moment of the recording', async () => {
    svc.row = { data: { bpm: 60, time_signature: '4/4', chord_chart: null, audio_url: 'song-files/b1/a.mp3', tempo_map: null, first_downbeat_ms: null, line_timing: timing }, error: null };
    const onSaved = vi.fn();
    render(<FromRehearsalStrip songId="s1" bandId="b1" title="Paper Boats" onSaved={onSaved} />);
    fireEvent.click(screen.getByRole('button', { name: /^Set on the song/ }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const patch = { bpm: 120, line_timing: { ...timing, at: [4, 12] } };
    expect(svc.updateSong).toHaveBeenCalledWith('s1', patch);
    expect(onSaved).toHaveBeenCalledWith(patch);
  });

  it('the timing can’t be read: nothing is written', async () => {
    svc.row = { data: null, error: new Error('Failed to fetch') };
    render(<FromRehearsalStrip songId="s1" bandId="b1" title="Paper Boats" />);
    fireEvent.click(screen.getByRole('button', { name: /^Set on the song/ }));
    await waitFor(() => expect(screen.getByText('Not saved')).toBeTruthy());
    expect(svc.updateSong).not.toHaveBeenCalled();
  });
});
