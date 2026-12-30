import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, waitFor } from '@testing-library/react';
import type { RehearsalNote } from '@/lib/rehearsalNotes';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

const ME = 'u-me';
const state = vi.hoisted(() => ({ notes: [] as unknown[], isAdmin: false, flag: true }));
const practised = vi.fn();
vi.mock('@/app/components/event/useBandNotes', () => ({
  useBandNotes: () => ({ notes: state.notes, hidden: new Set(), hide: vi.fn(), loaded: true, practised, ok: vi.fn() }),
}));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'u-me' } }) }));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => ({ isAdmin: state.isAdmin, selectedBand: { id: 'b' } }) }));
vi.mock('@/lib/flags', () => ({ useBandFlag: () => state.flag }));
const openSuggestChange = vi.fn();
vi.mock('@/lib/services/songSuggestions', () => ({ openSuggestChange: (x: unknown) => openSuggestChange(x) }));
// Written: the row comes back (a save that wrote nothing is not "Saved", case 64).
const updateSong = vi.fn(async () => ({ data: { id: 's1' }, error: null }));
vi.mock('@/lib/services/songs', () => ({ updateSong: (...a: unknown[]) => updateSong(...(a as [])) }));

import { FromRehearsalStrip } from '../FromRehearsalStrip';
import { ToPractiseCard } from '@/app/components/dashboard/ToPractiseCard';
import { toPractise } from '@/lib/toPractise';

let seq = 0;
const note = (over: Partial<RehearsalNote> = {}): RehearsalNote => ({
  id: `n${++seq}`,
  bandId: 'b',
  eventId: 'e',
  date: '2026-11-12',
  sessionId: null,
  songId: 's1',
  songTitle: 'Paper Boats',
  preset: 'ending',
  section: null,
  body: null,
  scope: 'band',
  status: 'open',
  markedAtS: null,
  createdBy: 'u-admin',
  okBy: null,
  okAt: null,
  createdAt: '2026-11-12T20:00:00.000Z',
  assignees: [],
  ...over,
});

beforeEach(() => {
  state.notes = [];
  state.isAdmin = false;
  state.flag = true;
  vi.clearAllMocks();
});
afterEach(cleanup);

describe('Home "To practice" (A3, compact since live v2 Q4)', () => {
  it('one line per song with its count; the song opens; no Practiced on Home', () => {
    const onOpen = vi.fn();
    const mine = note({ id: 'm', scope: 'members', assignees: [{ userId: ME, practisedAt: null }] });
    const groups = toPractise([note({ id: 'b1' }), mine, note({ id: 'x', songId: 's2', songTitle: 'Harbor Lights' })], ME);
    render(<ToPractiseCard groups={groups} onOpenSong={onOpen} onHide={vi.fn()} />);
    const list = screen.getByRole('list', { name: 'To practice' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByRole('button', { name: 'Open Paper Boats' })).toHaveTextContent('Paper Boats · 2 notes');
    expect(within(list).getByRole('button', { name: 'Open Harbor Lights' })).toHaveTextContent('Harbor Lights · 1 note');
    expect(screen.queryByRole('button', { name: /practiced/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open Harbor Lights' }));
    expect(onOpen).toHaveBeenCalledWith('s2');
  });

  it('Hide from Home hands back the song with all its notes', () => {
    const onHide = vi.fn();
    const groups = toPractise([note({ id: 'a' }), note({ id: 'b' })], ME);
    render(<ToPractiseCard groups={groups} onHide={onHide} />);
    fireEvent.click(screen.getByRole('button', { name: 'Hide Paper Boats from Home' }));
    expect(onHide.mock.calls[0][0].notes.map((n: RehearsalNote) => n.id).sort()).toEqual(['a', 'b']);
  });

  it('more than four songs: the rest are counted', () => {
    const groups = toPractise(['a', 'b', 'c', 'd', 'e', 'f'].map((s) => note({ songId: s, songTitle: s.toUpperCase() })), ME);
    render(<ToPractiseCard groups={groups} />);
    expect(screen.getByText('More songs: 2')).toBeInTheDocument();
  });
});

describe('song page "From rehearsals" (A3)', () => {
  it('nothing when the song has no open notes or the feature is off', () => {
    state.notes = [note({ songId: 'other' })];
    const { container } = render(<FromRehearsalStrip songId="s1" bandId="b" title="Paper Boats" />);
    expect(container).toBeEmptyDOMElement();
    state.notes = [note()];
    state.flag = false;
    cleanup();
    expect(render(<FromRehearsalStrip songId="s1" bandId="b" title="Paper Boats" />).container).toBeEmptyDOMElement();
  });

  it('on the page that opens on the music it is one line; from To practice, already open', () => {
    state.notes = [note()];
    const folded = render(<FromRehearsalStrip compact songId="s1" bandId="b" title="Paper Boats" />);
    expect(folded.container.querySelector('details')!.open).toBe(false);
    cleanup();
    const asked = render(<FromRehearsalStrip compact startOpen songId="s1" bandId="b" title="Paper Boats" />);
    expect(asked.container.querySelector('details')!.open).toBe(true);
  });

  it('a member turns a tempo note into a suggestion to the band (108)', () => {
    state.notes = [note({ id: 't', preset: 'tempo', body: 'Tempo: 96' })];
    render(<FromRehearsalStrip songId="s1" bandId="b" title="Paper Boats" />);
    expect(screen.getByText('From rehearsals · 1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Suggest to the band: 96 BPM' }));
    expect(openSuggestChange).toHaveBeenCalledWith(expect.objectContaining({ id: 's1', band_id: 'b', start: 'note', note: expect.stringContaining('96 BPM') }));
    expect(updateSong).not.toHaveBeenCalled();
  });

  it('an admin sets the key on the song', async () => {
    state.isAdmin = true;
    state.notes = [note({ id: 'k', preset: 'key', body: 'down to Bb' })];
    render(<FromRehearsalStrip songId="s1" bandId="b" title="Paper Boats" />);
    fireEvent.click(screen.getByRole('button', { name: 'Set on the song: Key: B♭' }));
    expect(updateSong).toHaveBeenCalledWith('s1', { key: 'Bb' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Saved: Key: B♭' })).toBeInTheDocument());
    expect(openSuggestChange).not.toHaveBeenCalled();
  });
});
