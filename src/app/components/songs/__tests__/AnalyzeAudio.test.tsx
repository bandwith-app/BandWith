import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

/*
 * Chord Analyzer prototype (12-15), behind a local dev flag: chords from the
 * musician's own recording, every unclear beat decided by them, applied to
 * the song editor's Structure tab (block 3: it replaced the Lyrics & chords
 * sheet), undone in one tap, and saved by the editor's one Save, only over the
 * song it opened (saveSongDraft, guarded on updated_at). Made-up song (NY).
 */
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1' }, isAdmin: true }),
  useOptionalBand: () => ({ selectedBand: { id: 'band-1' }, isAdmin: true }),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<typeof import('@/lib/services/songs')>()), getBandGenres: vi.fn(async () => []) }));
const edit = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock('@/lib/songDraftSave', () => ({ saveSongDraft: edit.save }));
const az = vi.hoisted(() => ({ load: vi.fn(), run: vi.fn() }));
vi.mock('@/lib/chordAnalyzer/load', async (orig) => ({ ...(await orig<typeof import('@/lib/chordAnalyzer/load')>()), loadForAnalysis: az.load }));
vi.mock('@/lib/chordAnalyzer/runAnalysis', () => ({ runAnalysis: az.run }));

import { SongEditor } from '../SongEditor';
import type { SongDraft } from '@/lib/songDraft';
import { CHORD_ANALYZER_KEY } from '@/lib/chordAnalyzer/flag';
import type { Song } from '@/lib/services/songs';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';

// Signed in, as the app says it to the offline queue (a song's save looks there first).
beforeEach(() => setOfflineQueueUser('me'));

const oldChart = { v: 1, source: 'ireal', title: 'Houston Street', time: '4/4', sections: [{ label: 'A', bars: [{ chords: ['D-7'] }] }] };
const song = { id: 's1', band_id: 'band-1', title: 'Houston Street', bpm: 120, time_signature: '4/4', key: 'C', lyrics: 'Down on Houston', chord_chart: oldChart, status: 'ready', updated_at: 't1' } as unknown as Song;

// 8 s at 120 BPM from 0: four bars, sixteen beats.
const cells = Array.from({ length: 16 }, (_, i) => ({
  fromMs: i * 500,
  toMs: (i + 1) * 500,
  state: i === 5 ? 'uncertain' : i === 9 ? 'quiet' : 'candidate',
  token: i === 5 || i === 9 ? null : i < 8 ? 'C' : 'A-',
  margin: 0.2,
}));

afterEach(() => {
  cleanup();
  // The flag, and the unsaved chart the editor keeps on the device: each test starts without them.
  localStorage.clear();
  edit.save.mockReset();
  az.load.mockReset();
  az.run.mockReset();
});

const openEditor = (s: Song = song, onDone = vi.fn(), onSaved = vi.fn()) =>
  render(<SongEditor song={s} pane={false} step="structure" onDone={onDone} onSaved={onSaved} onSetStatus={vi.fn()} liveV2={false} />);
const openSheet = () => openEditor();

describe('Analyze audio (local dev flag)', () => {
  it('is not there unless the developer option is on', () => {
    openSheet();
    expect(screen.queryByRole('button', { name: 'Analyze audio' })).toBeNull();
  });

  it('own file → tempo and downbeat → every unclear beat decided → saved by the editor over the song it opened', async () => {
    localStorage.setItem(CHORD_ANALYZER_KEY, '1');
    az.load.mockResolvedValue({ ok: true, samples: new Float32Array(8 * 11025), durationMs: 8000 });
    az.run.mockResolvedValue(cells);
    edit.save.mockResolvedValue({ saved: song });
    openSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Analyze audio' }));
    const flow = await screen.findByTestId('analyze-audio');
    fireEvent.change(flow.querySelector('[data-analyze-input]') as HTMLInputElement, {
      target: { files: [new File(['x'], 'houston-take.m4a', { type: 'audio/mp4' })] },
    });
    // The song's tempo, 4 full bars from the first downbeat.
    await waitFor(() => expect((within(flow).getByRole('textbox', { name: 'BPM' }) as HTMLInputElement).value).toBe('120'));
    expect(within(flow).getByRole('status').textContent).toContain('4 bars of 4/4');
    fireEvent.click(screen.getByRole('button', { name: 'Find chords: Find the chords' }));
    await waitFor(() => expect(az.run).toHaveBeenCalled());
    const edges = az.run.mock.calls[0][0].edgesMs as number[];
    expect(edges).toHaveLength(17);
    expect(edges[16]).toBe(8000);

    // Two beats to decide; Apply waits for them.
    await screen.findByText('2 beats to check');
    const apply = screen.getByRole('button', { name: 'Apply to draft' });
    expect((apply as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Same as before' })); // beat 6 → C
    fireEvent.click(screen.getByRole('button', { name: 'No chord' })); // beat 10 → N.C.
    fireEvent.click(screen.getByRole('button', { name: 'Apply to draft' }));
    // The sheet had a chart: replacing it asks first.
    fireEvent.click(await screen.findByRole('button', { name: 'Replace the chord chart' }));

    const sheet = screen.getByTestId('song-editor');
    await waitFor(() => expect(within(sheet).getByText('New chords from your recording. Save to keep them.')).toBeTruthy());
    expect(within(sheet).getByText('Source: chords found in a recording, checked by hand')).toBeTruthy();

    // Save: the chart only changed, written over the song as the editor opened it.
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(edit.save).toHaveBeenCalled());
    const [base, draft] = edit.save.mock.calls[0] as [Song, SongDraft];
    expect(base).toMatchObject({ updated_at: 't1', chord_chart: oldChart });
    expect(draft.chart).toMatchObject({ v: 1, source: 'audio-analysis', time: '4/4', bpm: 120 });
    expect(draft.chart!.sections[0].bars[1].chords).toEqual(['C', '/', '/', '/']);
    expect(draft.chart!.sections[0].bars[2].chords).toEqual(['A-', 'N.C.', 'A-', '/']);
    expect(draft.lyrics).toBe('Down on Houston');
    expect(draft.bpm).toBe('120');
  });

  it('the chord choices are drawn in the sheet’s own colors (they were dark on dark in the iOS WebView)', async () => {
    localStorage.setItem(CHORD_ANALYZER_KEY, '1');
    az.load.mockResolvedValue({ ok: true, samples: new Float32Array(8 * 11025), durationMs: 8000 });
    az.run.mockResolvedValue(cells);
    openSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Analyze audio' }));
    const flow = await screen.findByTestId('analyze-audio');
    fireEvent.change(flow.querySelector('[data-analyze-input]') as HTMLInputElement, {
      target: { files: [new File(['x'], 'houston-take.m4a', { type: 'audio/mp4' })] },
    });
    await waitFor(() => expect(within(flow).getByRole('status').textContent).toContain('4 bars of 4/4'));
    fireEvent.click(screen.getByRole('button', { name: 'Find chords: Find the chords' }));
    await screen.findByText('2 beats to check');
    fireEvent.click(screen.getByRole('gridcell', { name: 'Bar 1, beat 1: C' }));
    const picker = screen.getByRole('group', { name: 'Chord for bar 1, beat 1' });
    const chip = (name: string) => within(picker).getByRole('button', { name }).className;
    expect(chip('No chord')).toContain('text-foreground');
    expect(chip('D')).toContain('text-foreground');
    expect(chip('C')).toContain('bg-foreground');
    expect(chip('C')).toContain('text-background');
  });

  it('someone changed the chart meanwhile: nothing saved, the editor stays open and asks which to keep', async () => {
    localStorage.setItem(CHORD_ANALYZER_KEY, '1');
    az.load.mockResolvedValue({ ok: true, samples: new Float32Array(8 * 11025), durationMs: 8000 });
    az.run.mockResolvedValue(cells.map((c) => ({ ...c, state: 'candidate', token: c.token ?? 'G' })));
    edit.save.mockImplementation(async (_b: Song, d: SongDraft) => ({
      conflict: { theirs: { ...song, updated_at: 't2' }, draft: d, by: null, conflicts: [{ field: 'chart', mine: d.chart, theirs: oldChart }] },
    }));
    const onSaved = vi.fn();
    const onClose = vi.fn();
    openEditor(song, onClose, onSaved);
    fireEvent.click(screen.getByRole('button', { name: 'Analyze audio' }));
    const flow = await screen.findByTestId('analyze-audio');
    fireEvent.change(flow.querySelector('[data-analyze-input]') as HTMLInputElement, { target: { files: [new File(['x'], 'a.m4a', { type: 'audio/mp4' })] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Find chords: Find the chords' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Apply to draft' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Replace the chord chart' }));
    const sheet = screen.getByTestId('song-editor');
    await within(sheet).findByText('New chords from your recording. Save to keep them.');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('dialog', { name: 'Someone changed this song' })).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Undo puts the previous chart back; a song not in 4/4 is refused', async () => {
    localStorage.setItem(CHORD_ANALYZER_KEY, '1');
    az.load.mockResolvedValue({ ok: true, samples: new Float32Array(8 * 11025), durationMs: 8000 });
    az.run.mockResolvedValue(cells.map((c) => ({ ...c, state: 'candidate', token: c.token ?? 'G' })));
    openSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Analyze audio' }));
    const flow = await screen.findByTestId('analyze-audio');
    fireEvent.change(flow.querySelector('[data-analyze-input]') as HTMLInputElement, { target: { files: [new File(['x'], 'a.m4a', { type: 'audio/mp4' })] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Find chords: Find the chords' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Apply to draft' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Replace the chord chart' }));
    const sheet = screen.getByTestId('song-editor');
    fireEvent.click(await within(sheet).findByRole('button', { name: 'Undo: put the previous chart back' }));
    expect(within(sheet).getByText('Source: iReal Pro forum')).toBeTruthy();
    cleanup();

    openEditor({ ...song, time_signature: '6/8' } as Song);
    fireEvent.click(screen.getByRole('button', { name: 'Analyze audio' }));
    expect(await screen.findByText('For now this works on songs in 4/4 only.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Choose a recording' })).toBeNull();
  });
});
