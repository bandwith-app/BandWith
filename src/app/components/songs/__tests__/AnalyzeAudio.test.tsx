import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

/*
 * Chord Analyzer prototype (12-15), behind a local dev flag: chords from the
 * musician's own recording, every unclear beat decided by them, applied to
 * the Lyrics & chords sheet, undone in one tap, and saved only over the chart
 * the sheet opened with (compare-and-swap on updated_at). Made-up song (NY).
 */
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1' }, isAdmin: true }),
  useOptionalBand: () => ({ selectedBand: { id: 'band-1' }, isAdmin: true }),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
const edit = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock('@/lib/songEdit', async (orig) => ({ ...(await orig<typeof import('@/lib/songEdit')>()), saveSongEdit: edit.save }));
const az = vi.hoisted(() => ({ load: vi.fn(), run: vi.fn() }));
vi.mock('@/lib/chordAnalyzer/load', async (orig) => ({ ...(await orig<typeof import('@/lib/chordAnalyzer/load')>()), loadForAnalysis: az.load }));
vi.mock('@/lib/chordAnalyzer/runAnalysis', () => ({ runAnalysis: az.run }));

import { SongLyricsSheet } from '../SongSectionSheets';
import { CHORD_ANALYZER_KEY } from '@/lib/chordAnalyzer/flag';
import type { Song } from '@/lib/services/songs';

const oldChart = { v: 1, source: 'ireal', title: 'Houston Street', time: '4/4', sections: [{ label: 'A', bars: [{ chords: ['D-7'] }] }] };
const song = { id: 's1', band_id: 'band-1', title: 'Houston Street', bpm: 120, time_signature: '4/4', key: 'C', lyrics: 'Down on Houston', chord_chart: oldChart, status: 'ready' } as unknown as Song;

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
  localStorage.removeItem(CHORD_ANALYZER_KEY);
  edit.save.mockReset();
  az.load.mockReset();
  az.run.mockReset();
});

const openSheet = () => render(<SongLyricsSheet song={song} open onClose={vi.fn()} onSaved={vi.fn()} />);

describe('Analyze audio (local dev flag)', () => {
  it('is not there unless the developer option is on', () => {
    openSheet();
    expect(screen.queryByRole('button', { name: 'Analyze audio' })).toBeNull();
  });

  it('own file → tempo and downbeat → every unclear beat decided → saved over the chart the sheet opened with', async () => {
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
    fireEvent.click(screen.getByRole('button', { name: 'Find the chords' }));
    await waitFor(() => expect(az.run).toHaveBeenCalled());
    const edges = az.run.mock.calls[0][0].edgesMs as number[];
    expect(edges).toHaveLength(17);
    expect(edges[16]).toBe(8000);

    // Two beats to decide; Apply waits for them.
    const apply = await screen.findByRole('button', { name: '2 beats to check' });
    expect((apply as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Same as before' })); // beat 6 → C
    fireEvent.click(screen.getByRole('button', { name: 'No chord' })); // beat 10 → N.C.
    fireEvent.click(screen.getByRole('button', { name: 'Apply to draft' }));
    // The sheet had a chart: replacing it asks first.
    fireEvent.click(await screen.findByRole('button', { name: 'Replace the chord chart' }));

    const sheet = screen.getByTestId('song-lyrics-sheet');
    await waitFor(() => expect(within(sheet).getByText('New chords from your recording. Save to keep them.')).toBeTruthy());
    expect(within(sheet).getByText('Source: chords found in a recording, checked by hand')).toBeTruthy();

    // Save: the chart only, written over the chart stored when the sheet opened.
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(edit.save).toHaveBeenCalled());
    const [, patch, opts] = edit.save.mock.calls[0];
    expect(patch.chordChart.value).toMatchObject({ v: 1, source: 'audio-analysis', time: '4/4', bpm: 120 });
    expect(patch.chordChart.value.sections[0].bars[1].chords).toEqual(['C', '/', '/', '/']);
    expect(patch.chordChart.value.sections[0].bars[2].chords).toEqual(['A-', 'N.C.', 'A-', '/']);
    expect(patch).not.toHaveProperty('lyrics');
    expect(patch).not.toHaveProperty('bpm');
    expect(opts.chartBase).toEqual(oldChart);
  });

  it('the chord choices are drawn in the dark sheet’s colors (they were dark on dark in the iOS WebView)', async () => {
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
    fireEvent.click(screen.getByRole('button', { name: 'Find the chords' }));
    await screen.findByRole('button', { name: '2 beats to check' });
    fireEvent.click(screen.getByRole('gridcell', { name: 'Bar 1, beat 1: C' }));
    const picker = screen.getByRole('group', { name: 'Chord for bar 1, beat 1' });
    const chip = (name: string) => within(picker).getByRole('button', { name }).className;
    expect(chip('No chord')).toContain('text-sheet-foreground');
    expect(chip('D')).toContain('text-sheet-foreground');
    expect(chip('C')).toContain('bg-sheet-foreground');
    expect(chip('C')).toContain('text-sheet');
  });

  it('someone changed the song meanwhile: nothing saved, the sheet stays open and says so', async () => {
    localStorage.setItem(CHORD_ANALYZER_KEY, '1');
    az.load.mockResolvedValue({ ok: true, samples: new Float32Array(8 * 11025), durationMs: 8000 });
    az.run.mockResolvedValue(cells.map((c) => ({ ...c, state: 'candidate', token: c.token ?? 'G' })));
    edit.save.mockResolvedValue({ stale: true });
    const onSaved = vi.fn();
    const onClose = vi.fn();
    render(<SongLyricsSheet song={song} open onClose={onClose} onSaved={onSaved} />);
    fireEvent.click(screen.getByRole('button', { name: 'Analyze audio' }));
    const flow = await screen.findByTestId('analyze-audio');
    fireEvent.change(flow.querySelector('[data-analyze-input]') as HTMLInputElement, { target: { files: [new File(['x'], 'a.m4a', { type: 'audio/mp4' })] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Find the chords' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Apply to draft' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Replace the chord chart' }));
    const sheet = screen.getByTestId('song-lyrics-sheet');
    await within(sheet).findByText('New chords from your recording. Save to keep them.');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findAllByText(/Someone changed this song while you were editing/)).length).toBeGreaterThan(0);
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
    fireEvent.click(await screen.findByRole('button', { name: 'Find the chords' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Apply to draft' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Replace the chord chart' }));
    const sheet = screen.getByTestId('song-lyrics-sheet');
    fireEvent.click(await within(sheet).findByRole('button', { name: 'Undo: put the previous chart back' }));
    expect(within(sheet).getByText('Source: iReal Pro forum')).toBeTruthy();
    cleanup();

    render(<SongLyricsSheet song={{ ...song, time_signature: '6/8' } as Song} open onClose={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Analyze audio' }));
    expect(await screen.findByText('For now this works on songs in 4/4 only.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Choose a recording' })).toBeNull();
  });
});
