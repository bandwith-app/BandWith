import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { SongReadinessRow, SetlistReadinessRow } from '../LiveReadiness';
import { rowThenLines } from '@/lib/__fixtures__/liveReadySongs';
import { audioKey } from '@/lib/tempoMap';
import { lyricsHash } from '@/lib/lineTiming';

afterEach(cleanup);

// Live-ready songs (docs/plans/live-ready-songs.md §4, decision D5).
const noBar1 = { bpm: 120, lyrics: rowThenLines.lyrics, audio_url: 'band/s1/ferry.m4a', first_downbeat_ms: null, duration_seconds: 30 };

describe('Ready for Live, on the song page', () => {
  it('a ready song: one compact row with a check', () => {
    render(<SongReadinessRow song={{ ...noBar1, first_downbeat_ms: 0 }} isAdmin onEdit={vi.fn()} />);
    const row = screen.getByRole('button', { name: /Ready for Live/ });
    expect(row.textContent).toContain('Ready');
    expect(row.hasAttribute('data-live-ready')).toBe(true);
  });

  it('admins: the count, and the list opens with the fix and "Edit the song"', () => {
    const onEdit = vi.fn();
    render(<SongReadinessRow song={{ ...noBar1, bpm: null }} isAdmin onEdit={onEdit} />);
    fireEvent.click(screen.getByRole('button', { name: /Ready for Live/ }));
    const sheet = screen.getByRole('dialog', { name: /Ready for Live/ });
    // No BPM (the length can't be checked without one) and no bar 1: two things to fix.
    expect(screen.getByRole('button', { name: /Ready for Live/ }).textContent).toContain('2 things to fix');
    expect(within(sheet).getByText('Tap the tempo in the song’s form.')).toBeTruthy();
    expect(within(sheet).getByText('Set where bar 1 is in the song’s form, under Tempo map.')).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Edit the song' }));
    expect(onEdit).toHaveBeenCalled();
  });

  it('no lyrics and no chart: ready, with what chords would add (information, hub #448)', () => {
    render(<SongReadinessRow song={{ bpm: 120, lyrics: '', audio_url: null }} isAdmin onEdit={vi.fn()} />);
    const row = screen.getByRole('button', { name: /Ready for Live/ });
    expect(row.textContent).toContain('Ready');
    fireEvent.click(row);
    const sheet = screen.getByRole('dialog', { name: /Ready for Live/ });
    expect(within(sheet).getByText('No chords to show. Add lyrics with chords or a chord chart.')).toBeTruthy();
  });

  it('members: the status, no fixes', () => {
    render(<SongReadinessRow song={noBar1} isAdmin={false} onEdit={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Ready for Live/ }));
    const sheet = screen.getByRole('dialog', { name: /Ready for Live/ });
    expect(within(sheet).getByText('Not set: the track and the screen can be off by the count-in.')).toBeTruthy();
    expect(within(sheet).queryByText('Set where bar 1 is in the song’s form, under Tempo map.')).toBeNull();
    expect(within(sheet).queryByRole('button', { name: 'Edit the song' })).toBeNull();
  });
});

describe('Ready for Live: lines synced for other words (Sync lines, part 3)', () => {
  const stale = { ...noBar1, first_downbeat_ms: 0, line_timing: { v: 1, hash: 'deadbeef', at: [0], mode: 'tap' } };

  it('admins: "Lines need a new sync", and how to fix it', () => {
    render(<SongReadinessRow song={stale} isAdmin onEdit={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Ready for Live/ }).textContent).toContain('1 thing to fix');
    fireEvent.click(screen.getByRole('button', { name: /Ready for Live/ }));
    const sheet = screen.getByRole('dialog', { name: /Ready for Live/ });
    expect(within(sheet).getByText('Lines need a new sync: the words changed.')).toBeTruthy();
    expect(within(sheet).getByText('Sync the lines again in the song’s form, under Sync lines.')).toBeTruthy();
  });

  it('members: the status only', () => {
    render(<SongReadinessRow song={stale} isAdmin={false} onEdit={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Ready for Live/ }));
    const sheet = screen.getByRole('dialog', { name: /Ready for Live/ });
    expect(within(sheet).getByText('Lines need a new sync: the words changed.')).toBeTruthy();
    expect(within(sheet).queryByText('Sync the lines again in the song’s form, under Sync lines.')).toBeNull();
  });
});

describe('Ready for Live, on a setlist', () => {
  const songs = [
    { title: 'Ferry Lights', bpm: 120, lyrics: rowThenLines.lyrics },
    { title: 'Route 9 Diner', lyrics: rowThenLines.lyrics },
    { title: 'Montauk Highway', lyrics: rowThenLines.lyrics },
  ];

  it('"2 songs aren’t ready for Live", opening the songs and what they miss', () => {
    render(<SetlistReadinessRow songs={songs} isAdmin />);
    const row = screen.getByRole('button', { name: /2 songs aren’t ready for Live/ });
    fireEvent.click(row);
    const sheet = screen.getByRole('dialog', { name: /Ready for Live/ });
    expect(within(sheet).getByText('Route 9 Diner')).toBeTruthy();
    expect(within(sheet).getByText('Montauk Highway')).toBeTruthy();
    expect(within(sheet).queryByText('Ferry Lights')).toBeNull();
    expect(within(sheet).getAllByText('Tap the tempo in the song’s form.').length).toBe(2);
  });

  it('all ready: a quiet line; one song: singular', () => {
    render(<SetlistReadinessRow songs={songs.slice(0, 1)} isAdmin={false} />);
    expect(screen.getByText('All songs are ready for Live').closest('[data-live-ready]')).not.toBeNull();
    cleanup();
    render(<SetlistReadinessRow songs={songs.slice(0, 2)} isAdmin={false} />);
    expect(screen.getByRole('button', { name: /1 song isn’t ready for Live/ })).toBeTruthy();
  });
});

// Live-ready songs, part 4 (docs/plans/live-ready-songs.md §6, D4): a cut track.
describe('Ready for Live: a cut track (D4)', () => {
  const LYRICS = '[Verse]\nRiver up the line\nLights along the shore\n\n[Chorus]\nHudson, carry me\nHome\n\n[Verse 2]\nMorning on the train\nCoffee in the cold\n\n[Chorus]\nHudson, carry me\nHome';
  const cut = { bpm: 120, lyrics: LYRICS, audio_url: 'band/s1/hudson-cut.m4a', first_downbeat_ms: 0, duration_seconds: 12 };

  it('admins: a track much shorter than the song offers to mark its sections', () => {
    render(<SongReadinessRow song={cut} isAdmin onEdit={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Ready for Live/ }));
    const sheet = screen.getByRole('dialog', { name: /Ready for Live/ });
    expect(within(sheet).getByText('The track looks much shorter than the lyrics (a cut version?).')).toBeTruthy();
    expect(within(sheet).getByText('Mark the sections this track plays in the song’s form, under Sections on this track.')).toBeTruthy();
  });

  it('sections marked: the length is checked on them; lines tapped before the cut need a new sync', () => {
    const marked = { v: 1, audio: audioKey(cut.audio_url), order: [{ at: 0, label: 'Verse' }, { at: 1, label: 'Chorus' }] };
    const tap = { v: 1, hash: lyricsHash(LYRICS), mode: 'tap', at: [0, 4, 8, 12, 16, 20, 24, 28] };
    render(<SongReadinessRow song={{ ...cut, track_arrangement: marked, line_timing: tap }} isAdmin onEdit={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Ready for Live/ }));
    const sheet = screen.getByRole('dialog', { name: /Ready for Live/ });
    expect(within(sheet).getByText('Close to the length of the sections marked on the track.')).toBeTruthy();
    expect(within(sheet).getByText('Tapped along the whole track: it now plays only some sections.')).toBeTruthy();
    expect(within(sheet).getByText('Sync the lines again in the song’s form, under Sync lines.')).toBeTruthy();
  });
});
