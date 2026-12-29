import React from 'react';
import { playsFromSong } from '@/lib/track/live';
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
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
import { getSongUsage, type Song } from '@/lib/services/songs';
import { reportNetworkStatus } from '@/lib/offline/networkState';

// The pages from before 2.0, still shipped behind the server's switch (app_flags song_page_v2).
beforeEach(() => localStorage.setItem('bw-song-page-v2', 'off'));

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
    // Dec 20 feedback, case 33: the page is for playing: the song's views, only those it has.
    expect(tabs).toEqual(['Lyrics', 'Chords', 'Chart']);
    expect(within(page).queryByRole('button', { name: /^Edit (song info|lyrics|audio|band notes)/ })).toBeNull();
    // The band's note as a strip above the lyrics.
    expect(page.textContent).toContain('Dana: horn stabs on the 2nd chorus');
  });

  it('Practice opens the song full screen and plays its recording', () => {
    const p = props();
    render(<SongPage {...p} />);
    fireEvent.click(screen.getByRole('button', { name: /^Practice/ }));
    // With the key the setlist plays it in: none here.
    expect(p.onPlay).toHaveBeenCalledWith(song, undefined);
    // A recording with nothing set in Track plays as the file it is, as before.
    expect(playsFromSong(song.audio_url!, song, undefined, false)).toBeNull();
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

  it('admins find the status and Delete in Options; editing is the Editor, not in Options', async () => {
    const p = props();
    render(<SongPage {...p} />);
    expect(within(screen.getByTestId('song-page')).getByRole('button', { name: 'Editor' })).toBeTruthy();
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
    // In sight on the page, where admins have the Editor; no Editor for members.
    fireEvent.click(within(page).getByRole('button', { name: 'Suggest a change' }));
    expect(p.onSuggestChange).toHaveBeenCalledWith(song);
    expect(within(page).queryByRole('button', { name: 'Editor' })).toBeNull();
    fireEvent.click(within(page).getByRole('button', { name: 'Options' }));
    expect(await screen.findByRole('button', { name: /^Open in Ultimate Guitar/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Edit$/ })).toBeNull();
  });

  it('the Chart view has Transpose too, and the structure follows it', () => {
    localStorage.clear();
    localStorage.setItem('bw-song-page-v2', 'off');
    render(<SongPage {...props()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Chart' }));
    const panel = screen.getByRole('tabpanel', { name: 'Chart' });
    const group = screen.getByRole('group', { name: 'Transpose' });
    expect(panel.textContent).toContain('E♭m7');
    fireEvent.click(within(group).getByRole('button', { name: 'Transpose up a semitone' }));
    // Ebm7 → Em7, Ab7 → A7: the key shown and every chord of the structure move.
    expect(screen.getByRole('group', { name: 'Transpose' }).textContent).toContain('Em');
    expect(panel.textContent).toContain('Em7');
    expect(panel.textContent).not.toContain('E♭m7');
    expect(panel.textContent).toContain('A7');
    localStorage.clear();
  });

  it('the band’s notes sit before the song, on every view', () => {
    render(<SongPage {...props()} />);
    for (const name of ['Lyrics', 'Chords', 'Chart']) {
      fireEvent.click(screen.getByRole('tab', { name }));
      expect(screen.getByRole('region', { name: 'Band notes' }).textContent).toContain('Dana: horn stabs');
    }
  });

  it('Files: each file says what it is and where it is used; admins can add one (case 45)', () => {
    render(<SongPage {...props({ song: { ...song, chart_url: 'sb://song-files/band-1/0b6c2a1e-1f43-4a7b-9e43-1b2c3d4e5f60-superstition-horns.pdf' } as unknown as Song })} />);
    const files = screen.getByRole('list', { name: 'Files' });
    expect(files.textContent).toContain('superstition.mp3');
    expect(files.textContent).toContain('Recording · Practice, rehearsals, gigs');
    expect(files.textContent).toContain('superstition-horns.pdf');
    expect(files.textContent).toContain('Score · Practice, rehearsals, gigs');
    expect(screen.getByRole('button', { name: 'Add a file' })).toBeTruthy();
    // The score is a view of the song too.
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toContain('Score');
  });

  it('Files with nothing in them say what goes there', () => {
    const words = 'A recording, a score, or a link: here for the whole band.';
    render(<SongPage {...props({ song: { ...song, audio_url: null, chart_url: null, youtube_url: null, spotify_id: null } as unknown as Song })} />);
    expect(screen.getByText(words)).toBeTruthy();
    cleanup();
    render(<SongPage {...props()} />);
    expect(screen.queryByText(words)).toBeNull();
  });

  it('Files: a picture score shows its preview (case 45)', async () => {
    const files = await import('@/lib/services/songFiles');
    const spy = vi.spyOn(files, 'resolveSongFileUrl').mockResolvedValue('https://files.example/harbor-lights.png');
    try {
      render(<SongPage {...props({ song: { ...song, chart_url: 'https://files.example/harbor-lights.png' } as unknown as Song })} />);
      const list = screen.getByRole('list', { name: 'Files' });
      await waitFor(() => expect(list.querySelector('img[data-file-preview]')?.getAttribute('src')).toBe('https://files.example/harbor-lights.png'));
    } finally {
      spy.mockRestore();
    }
  });

  it('members see the files but cannot add one', () => {
    render(<SongPage {...props({ isAdmin: false })} />);
    expect(screen.getByRole('list', { name: 'Files' }).textContent).toContain('Recording · Practice, rehearsals, gigs');
    expect(screen.queryByRole('button', { name: 'Add a file' })).toBeNull();
  });

  it('Editor opens in the page, in place of the song; Back to the song returns (case 34)', async () => {
    render(<SongPage {...props()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Editor' }));
    const editor = await screen.findByTestId('song-editor');
    expect(screen.getByTestId('song-page').contains(editor)).toBe(true);
    expect(screen.queryByRole('dialog', { name: /Edit/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back to the song' }));
    await waitFor(() => expect(screen.queryByTestId('song-editor')).toBeNull());
    expect(screen.getByRole('button', { name: /^Practice/ })).toBeTruthy();
  });
  // Owner, 12-11: practising a song outside Stage, the screen must not sleep.
  it('keeps the screen on while the song is open, on every tab, and lets it sleep once closed', () => {
    const awake = () => document.documentElement.dataset.bwKeepAwake === '1';
    const { rerender } = render(<SongPage {...props()} />);
    expect(awake()).toBe(true);
    for (const name of ['Chords', 'Chart', 'Lyrics']) {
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

  it('no lyrics yet: admins get Add lyrics & chords, which opens the editor on them', async () => {
    const p = props({ song: { ...song, lyrics: null, chord_chart: null } as unknown as Song });
    render(<SongPage {...p} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add lyrics & chords' }));
    expect(await screen.findByTestId('song-editor')).toBeTruthy();
  });

  it('no lyrics yet: members can suggest them', () => {
    const p = props({ isAdmin: false, song: { ...song, lyrics: null, chord_chart: null } as unknown as Song });
    render(<SongPage {...p} />);
    expect(screen.queryByRole('button', { name: 'Add lyrics & chords' })).toBeNull();
    // Shown on every width; only the bar's Suggest a change gives way (it is in Options too).
    expect(screen.getByRole('button', { name: 'Suggest the lyrics' }).className).not.toMatch(/(^|\s)hidden(\s|$)/);
    expect(screen.getByRole('button', { name: 'Suggest a change' }).className).toMatch(/(^|\s)hidden(\s|$)/);
    fireEvent.click(screen.getByRole('button', { name: 'Suggest the lyrics' }));
    expect(p.onSuggestChange).toHaveBeenCalledWith(p.song);
  });

  it('with lyrics there is no add button', () => {
    render(<SongPage {...props()} />);
    expect(screen.queryByRole('button', { name: 'Add lyrics & chords' })).toBeNull();
  });

  describe('Options says what Delete does before the tap', () => {
    const hint = async (over: Partial<Song> = {}) => {
      render(<SongPage {...props({ song: { ...song, ...over } as Song })} />);
      const page = screen.getByTestId('song-page');
      await waitFor(() => expect(getSongUsage).toHaveBeenCalled());
      fireEvent.click(within(page).getByRole('button', { name: 'Options' }));
      return (await screen.findByRole('button', { name: /^Delete/ })).textContent;
    };
    const uploaded = { chart_url: 'sb://song-files/band-1/song-1/chart.pdf' };
    afterEach(() => reportNetworkStatus(true));

    it('no gig plays it: the Undo, and with files what comes after it', async () => {
      expect(await hint()).toBe('DeleteYou can undo for 10 seconds');
      cleanup();
      expect(await hint(uploaded)).toBe('DeleteYou can undo for 10 seconds, then its files are deleted for good');
    });

    it('an upcoming gig plays it: no Undo, in the words of its question', async () => {
      vi.mocked(getSongUsage).mockResolvedValue({ setlists: [], gigs: [{ title: 'Rooftop Session', date: '2026-12-31' }] });
      expect(await hint()).toBe('DeleteThis can’t be undone.');
      cleanup();
      expect(await hint(uploaded)).toBe('DeleteIts uploaded recording and chart are deleted for good. This can’t be undone.');
      vi.mocked(getSongUsage).mockResolvedValue({ setlists: ['Wedding main set', 'Friday club', 'Gala'], gigs: [] });
    });

    it('no signal: the gigs can’t be looked up, so it asks, and there is no Undo', async () => {
      reportNetworkStatus(false);
      expect(await hint()).toBe('DeleteThis can’t be undone.');
    });
  });
});
