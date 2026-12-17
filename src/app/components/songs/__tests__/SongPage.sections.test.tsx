import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

/*
 * Song editor redesign (12-15): the song page is the song's home, each section
 * with its own pencil and sheet. These are the data bugs the audit found, each
 * pinned by a test that failed on the old Edit form:
 *   · a link recording and a Spotify track were invisible and could not be removed
 *   · file slots were not tappable
 *   · a chart link and an uploaded chart replaced each other silently
 *   · Edit was hidden under Options
 *   · Ready-for-Live warnings and the chord editor led to "the song's form"
 */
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
  getSongUsage: vi.fn(async () => ({ setlists: [], gigs: [] })),
}));
const live = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/liveV2', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/liveV2')>()),
  useLiveV2: () => live.on,
}));
vi.mock('@/lib/services/lineTimings', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/lineTimings')>()),
  loadLineSync: vi.fn(async () => ({ source: null })),
}));
const edit = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock('@/lib/songEdit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/songEdit')>()),
  saveSongEdit: edit.save,
}));

import { OPEN_SONG_SECTION, SongPage, type SongPageProps } from '../SongPage';
import type { Song } from '@/lib/services/songs';

const song = {
  id: 'song-1',
  band_id: 'band-1',
  title: 'Brooklyn Nights',
  artist: 'Velvet Static',
  key: 'Bb',
  bpm: 96,
  time_signature: '4/4',
  duration_seconds: 214,
  status: 'ready',
  priority: 'normal',
  lyrics: '[Bb]Lights on the [F]bridge',
  notes: 'Watch the ending\nChords: https://tabs.example.com/brooklyn',
  audio_url: 'https://drive.example.com/brooklyn-demo',
  spotify_id: '4uLU6hMCjMI75M1A2tKUQC',
  chart_url: null,
  youtube_url: null,
} as unknown as Song;

const props = (over: Partial<SongPageProps> = {}): SongPageProps => ({
  song,
  isAdmin: true,
  pane: false,
  onClose: vi.fn(),
  onPlay: vi.fn(),
  onOpenChart: vi.fn(),
  onSuggestChange: vi.fn(),
  onSetStatus: vi.fn(),
  onDelete: vi.fn(),
  onOpenExternal: vi.fn(),
  ...over,
});

afterEach(() => {
  cleanup();
  edit.save.mockReset();
  live.on = false;
});

describe('Edit is reachable from the page', () => {
  it('admins: a pencil on every section opens its sheet', { timeout: 30000 }, async () => {
    render(<SongPage {...props()} />);
    const page = screen.getByTestId('song-page');
    fireEvent.click(within(page).getByRole('button', { name: 'Edit song info' }));
    expect(await screen.findByTestId('song-info-sheet')).toBeTruthy();
    cleanup();
    render(<SongPage {...props()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit lyrics & chords' }));
    expect(await screen.findByTestId('song-lyrics-sheet')).toBeTruthy();
    cleanup();
    render(<SongPage {...props()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Audio & files' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit audio & files' }));
    expect(await screen.findByTestId('song-files-sheet')).toBeTruthy();
  });
});

describe('Audio & files: what is there is visible and removable', () => {
  it('a link recording, the Spotify track and the chords link show on the page', () => {
    render(<SongPage {...props()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Audio & files' }));
    const list = screen.getByRole('list', { name: 'Audio & files' });
    expect(within(list).getByText('Recording').closest('li')!.textContent).toContain('Link');
    expect(within(list).getByText('Spotify').closest('li')!.textContent).toContain('Link');
    expect(within(list).getByText('Chords link').closest('li')!.textContent).toContain('Link');
  });

  it('empty slots are tappable for admins and open the sheet', async () => {
    render(<SongPage {...props()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Audio & files' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add a chart' }));
    expect(await screen.findByTestId('song-files-sheet')).toBeTruthy();
  });

  it('members see no empty slots', () => {
    render(<SongPage {...props({ isAdmin: false })} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Audio & files' }));
    expect(screen.queryByRole('button', { name: 'Add a chart' })).toBeNull();
  });

  it('the sheet shows the link recording and the Spotify track, and saves their removal', async () => {
    edit.save.mockResolvedValue({ saved: { ...song, audio_url: null, spotify_id: null } });
    const onSaved = vi.fn();
    render(<SongPage {...props({ onSaved })} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Audio & files' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit audio & files' }));
    const sheet = await screen.findByTestId('song-files-sheet');
    const recording = within(sheet).getByLabelText('Recording link') as HTMLInputElement;
    expect(recording.value).toBe('https://drive.example.com/brooklyn-demo');
    const spotify = within(sheet).getByLabelText('Spotify') as HTMLInputElement;
    expect(spotify.value).toBe('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC');
    expect((within(sheet).getByLabelText('Chords link') as HTMLInputElement).value).toBe('https://tabs.example.com/brooklyn');
    fireEvent.click(within(within(sheet).getByTestId('slot-recording')).getByRole('button', { name: 'Remove the link' }));
    fireEvent.change(spotify, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(edit.save).toHaveBeenCalled());
    const patch = edit.save.mock.calls[0][1];
    expect(patch.audioUrl).toBeNull();
    expect(patch.spotifyId).toBeNull();
    // The chords link stays where it was, in the band notes (round trip).
    expect(patch.notes).toBe('Watch the ending\nChords: https://tabs.example.com/brooklyn');
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('a chart link over an uploaded chart says it replaces it, before the save', async () => {
    render(<SongPage {...props({ song: { ...song, chart_url: 'sb://song-files/band-1/chart.pdf' } as Song })} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Audio & files' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit audio & files' }));
    const slot = within(await screen.findByTestId('song-files-sheet')).getByTestId('slot-chart');
    // The stored chart is a tappable slot: tap to replace.
    expect(within(slot).getByRole('button', { name: 'Replace chart / sheet music' })).toBeTruthy();
    fireEvent.click(within(slot).getByRole('button', { name: 'Or paste a link' }));
    fireEvent.change(within(slot).getByLabelText('Sheet music link'), { target: { value: 'https://charts.example.com/brooklyn.pdf' } });
    expect(within(slot).getByRole('status').textContent).toBe('The link replaces the uploaded file when you save.');
  });
});

// Audit 09 #7, kept from the old song form: long lyrics are never cut.
describe('Lyrics & chords: long lyrics are never cut', () => {
  it('too long: says so, saves nothing, keeps every character in the field', async () => {
    render(<SongPage {...props()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit lyrics & chords' }));
    const sheet = await screen.findByTestId('song-lyrics-sheet');
    const long = 'Brooklyn nights, the bridge in lights\n'.repeat(700);
    const field = within(sheet).getByRole('textbox', { name: 'Lyrics' }) as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: long } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await within(sheet).findAllByText(/The lyrics are too long to save/)).length).toBeGreaterThan(0);
    expect(edit.save).not.toHaveBeenCalled();
    expect(field.value).toBe(long);
  });

  it('a song whose stored lyrics are over the limit still saves its info', async () => {
    edit.save.mockResolvedValue({ saved: { ...song, title: 'Brooklyn Nights (Live)' } });
    const huge = 'x'.repeat(25000);
    render(<SongPage {...props({ song: { ...song, lyrics: huge } as Song })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit song info' }));
    const sheet = await screen.findByTestId('song-info-sheet');
    fireEvent.change(within(sheet).getByLabelText('Song title *'), { target: { value: 'Brooklyn Nights (Live)' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(edit.save).toHaveBeenCalled());
    expect(edit.save.mock.calls[0][1]).not.toHaveProperty('lyrics');
  });
});

describe('Just for you', () => {
  it('says only you see it', () => {
    render(<SongPage {...props()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Just for you' }));
    expect(within(screen.getByTestId('just-for-you')).getByText('Only you see this')).toBeTruthy();
  });
});

describe('Get ready for Live', () => {
  it('every band: recording, tempo, time signature & count-in; the steps on the recording only with the new Live', async () => {
    edit.save.mockResolvedValue({ saved: song });
    render(<SongPage {...props()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Get ready for Live' }));
    const steps = () => [...document.querySelectorAll('[data-live-step]')].map((el) => el.getAttribute('data-live-step'));
    expect(steps()).toEqual(['recording', 'tempo', 'count']);
    fireEvent.click(screen.getByRole('button', { name: 'Time signature 6/8' }));
    fireEvent.click(screen.getByRole('button', { name: '2 bars' }));
    fireEvent.click(screen.getByRole('button', { name: 'One beat earlier' }));
    expect(screen.getByText('First note on beat 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', { name: 'Played with a backing track' }));
    fireEvent.click(within(document.querySelector('[data-live-step="count"]') as HTMLElement).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(edit.save).toHaveBeenCalled());
    expect(edit.save.mock.calls[0][1]).toMatchObject({ timeSignature: '6/8', countInBars: 2, pickupBeats: 1, backingTrack: true });
    cleanup();
    live.on = true;
    render(<SongPage {...props()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Get ready for Live' }));
    expect(steps()).toEqual(['recording', 'tempo', 'count', 'changes', 'parts', 'timing']);
  });
});

describe('Deep links', () => {
  it('Ready for Live: a warning opens its exact step', async () => {
    live.on = true;
    render(<SongPage {...props({ song: { ...song, bpm: null, audio_url: null } as unknown as Song })} />);
    expect(screen.getByRole('tab', { name: 'Get ready for Live' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Ready for Live/ }));
    const sheet = screen.getByRole('dialog', { name: /Ready for Live/ });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Set the tempo: tap it or take it from the recording.' }));
    expect(screen.getByRole('tab', { name: 'Get ready for Live' }).getAttribute('aria-selected')).toBe('true');
    await waitFor(() => expect(document.querySelector('[data-live-step="tempo"][data-focused]')).not.toBeNull());
  });

  it('the chord editor can open the Lyrics & chords sheet of an open song', async () => {
    render(<SongPage {...props()} />);
    act(() => {
      window.dispatchEvent(new CustomEvent(OPEN_SONG_SECTION, { detail: { id: 'song-1', section: 'lyrics' } }));
    });
    expect(await screen.findByTestId('song-lyrics-sheet')).toBeTruthy();
  });
});
