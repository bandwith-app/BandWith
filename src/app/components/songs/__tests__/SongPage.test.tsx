import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static' }, isAdmin: true }),
  useOptionalBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static' }, isAdmin: true }),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/personalLayer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/personalLayer')>()),
  usePersonalLayer: () => ({ notes: [], files: [] }),
}));
vi.mock('@/lib/services/songs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/songs')>()),
  getSongUsage: vi.fn(async () => ({ setlists: ['Wedding main set', 'Friday club', 'Gala'], gigs: [] })),
}));
const lyricsSpy = vi.hoisted(() => vi.fn());
vi.mock('@/lib/lyrics', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/lyrics')>()),
  openLyrics: lyricsSpy,
}));

import { SongPage, type SongPageProps } from '../SongPage';
import type { Song } from '@/lib/services/songs';

const song = {
  id: 'song-1',
  band_id: 'band-1',
  title: 'Superstition',
  artist: 'Stevie Wonder',
  key: 'Ebm',
  bpm: 100,
  time_signature: '4/4',
  duration_seconds: 228,
  status: 'ready',
  priority: 'normal',
  lyrics: '## Verse 1\n[Ebm7]Down to Canal [Ab7]Street,\nlights are coming on',
  notes: 'Dana: horn stabs on the 2nd chorus',
  audio_url: 'https://example.com/superstition.mp3',
} as unknown as Song;

const props = (over: Partial<SongPageProps> = {}): SongPageProps => ({
  song,
  isAdmin: true,
  pane: false,
  onClose: vi.fn(),
  onPlay: vi.fn(),
  onOpenChart: vi.fn(),
  onEdit: vi.fn(),
  onSuggestChange: vi.fn(),
  onSetStatus: vi.fn(),
  onDelete: vi.fn(),
  onOpenExternal: vi.fn(),
  ...over,
});

afterEach(() => {
  cleanup();
  lyricsSpy.mockClear();
});

describe('SongPage (Part U · U2.4)', () => {
  it('shows who it is by, how many setlists it is in, its chips and its tabs', async () => {
    render(<SongPage {...props()} />);
    const page = screen.getByTestId('song-page');
    expect(within(page).getByRole('heading', { name: 'Superstition' })).toBeTruthy();
    await waitFor(() => expect(page.textContent).toContain('Stevie Wonder · In 3 setlists'));
    const chips = within(page).getByRole('list', { name: 'Song details' });
    for (const c of ['Ebm', '100 BPM', '4/4', '3:48', 'Ready']) expect(chips.textContent).toContain(c);
    const tabs = within(page).getAllByRole('tab').map((t) => t.textContent);
    // Song editor (12-15): sections by job; the chart is a view of Lyrics & chords.
    expect(tabs).toEqual(['Lyrics & chords', 'Audio & files', 'Get ready for Live', 'Band notes', 'Just for you']);
    // The band's note as a strip above the lyrics.
    expect(page.textContent).toContain('Dana: horn stabs on the 2nd chorus');
  });

  it('Practice opens the song full screen and plays its recording', () => {
    const p = props();
    render(<SongPage {...p} />);
    fireEvent.click(screen.getByRole('button', { name: /^Practice/ }));
    expect(p.onPlay).toHaveBeenCalledWith(song);
    expect(lyricsSpy).toHaveBeenCalledWith(expect.objectContaining({ songId: 'song-1', title: 'Superstition', bandId: 'band-1' }));
  });

  it('Practice gives the reader what it follows the song with: its recording, BPM, meter and length', () => {
    render(<SongPage {...props()} />);
    fireEvent.click(screen.getByRole('button', { name: /^Practice/ }));
    expect(lyricsSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        practice: expect.objectContaining({ bpm: 100, timeSignature: '4/4', durationSeconds: 228, audio: 'https://example.com/superstition.mp3' }),
      }),
    );
  });

  it('admins find the status and Delete in Options; editing sits on the sections, not in Options', async () => {
    const p = props();
    render(<SongPage {...p} />);
    fireEvent.click(within(screen.getByTestId('song-page')).getByRole('button', { name: 'Options' }));
    expect(await screen.findByRole('button', { name: /^Back to learning/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Edit$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Edit chords/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Delete/ }));
    expect(p.onDelete).toHaveBeenCalledWith(song);
  });

  it('members suggest a change instead, and cannot delete', async () => {
    const p = props({ isAdmin: false });
    render(<SongPage {...p} />);
    const page = screen.getByTestId('song-page');
    // In sight on the page, not only in Options; no pencils for members.
    fireEvent.click(within(page).getByRole('button', { name: 'Suggest a change' }));
    expect(p.onSuggestChange).toHaveBeenCalledWith(song);
    expect(page.querySelector('[data-section-edit]')).toBeNull();
    fireEvent.click(within(page).getByRole('button', { name: 'Options' }));
    expect(await screen.findByRole('button', { name: /^Open in Ultimate Guitar/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Edit$/ })).toBeNull();
  });

  it('the Chart view has Transpose too, and the structure follows it', () => {
    localStorage.clear();
    render(<SongPage {...props()} />);
    const panel = screen.getByRole('tabpanel', { name: 'Lyrics & chords' });
    fireEvent.click(within(within(panel).getByRole('group', { name: 'Song view' })).getByRole('button', { name: 'Chart' }));
    const group = within(panel).getByRole('group', { name: 'Transpose' });
    expect(panel.textContent).toContain('E♭m7');
    fireEvent.click(within(group).getByRole('button', { name: 'Transpose up a semitone' }));
    // Ebm7 → Em7, Ab7 → A7: the key shown and every chord of the structure move.
    expect(group.textContent).toContain('Em');
    expect(panel.textContent).toContain('Em7');
    expect(panel.textContent).not.toContain('E♭m7');
    expect(panel.textContent).toContain('A7');
    localStorage.clear();
  });

  it('the Band notes tab shows the band’s notes', () => {
    render(<SongPage {...props()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Band notes' }));
    expect(screen.getByRole('tabpanel', { name: 'Band notes' }).textContent).toContain('Dana: horn stabs');
  });
  // Owner, 12-11: practising a song outside Stage, the screen must not sleep.
  it('keeps the screen on while the song is open, on every tab, and lets it sleep once closed', () => {
    const awake = () => document.documentElement.dataset.bwKeepAwake === '1';
    const { rerender } = render(<SongPage {...props()} />);
    expect(awake()).toBe(true);
    for (const name of ['Audio & files', 'Get ready for Live', 'Band notes', 'Just for you', 'Lyrics & chords']) {
      fireEvent.click(screen.getByRole('tab', { name }));
      expect(awake()).toBe(true);
    }
    rerender(<SongPage {...props({ song: null })} />);
    // The page leaves with its exit animation; once gone, the screen is free.
    return waitFor(() => expect(awake()).toBe(false));
  });

  it('keeps the screen on for a song with no words yet', () => {
    render(<SongPage {...props({ song: { ...song, lyrics: '', notes: '' } as unknown as Song })} />);
    expect(document.documentElement.dataset.bwKeepAwake).toBe('1');
  });
});

describe('SongPage: first-time clarity (ux-band 12-15)', () => {
  it('the key chip keeps its case (Bb, not BB)', () => {
    render(<SongPage {...props({ song: { ...song, key: 'Bb' } as Song })} />);
    const chip = within(screen.getByRole('list', { name: 'Song details' })).getByText('Bb');
    expect(chip.className).toContain('normal-case');
    expect(within(screen.getByRole('list', { name: 'Song details' })).getByText('100 BPM').className).not.toContain('normal-case');
  });

  it('no lyrics yet: admins get Add lyrics & chords, which opens the Lyrics & chords sheet', async () => {
    const p = props({ song: { ...song, lyrics: null, chord_chart: null } as unknown as Song });
    render(<SongPage {...p} />);
    expect(screen.getByText('No lyrics for this song yet.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add lyrics & chords' }));
    expect(await screen.findByTestId('song-lyrics-sheet')).toBeTruthy();
  });

  it('no lyrics yet: members can suggest them', () => {
    const p = props({ isAdmin: false, song: { ...song, lyrics: null, chord_chart: null } as unknown as Song });
    render(<SongPage {...p} />);
    expect(screen.queryByRole('button', { name: 'Add lyrics & chords' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Suggest the lyrics' }));
    expect(p.onSuggestChange).toHaveBeenCalledWith(p.song);
  });

  it('with lyrics there is no add button', () => {
    render(<SongPage {...props()} />);
    expect(screen.queryByRole('button', { name: 'Add lyrics & chords' })).toBeNull();
  });
});
