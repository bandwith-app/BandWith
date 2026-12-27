import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ review: vi.fn(async (..._a: unknown[]) => ({ data: { status: 'accepted' }, error: null })), toast: vi.fn() }));
vi.mock('@/lib/appToast', () => ({ showAppToast: m.toast }));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/services/mySongs', () => ({ reviewSongVersion: m.review }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { VersionReview } from '../VersionReview';
import type { SongSuggestion } from '@/lib/songSuggestions';
import type { SongFields } from '@/lib/mySongs/versions';

// Made-up songs (New York).
const chart = (...chords: string[]) => ({ v: 1, source: 'ireal', title: 'Harbor Lights', sections: [{ label: 'A', bars: chords.map((c) => ({ chords: [c] })) }] }) as unknown as SongFields['chord_chart'];
const song = { title: 'Harbor Lights', key: 'G', chord_chart: chart('G', 'D') } as SongFields;
const version = (proposed: Record<string, unknown>, original: Record<string, unknown> = { chord_chart: song.chord_chart, key: 'G' }) =>
  ({ id: 'v1', band_id: 'b1', song_id: 's1', song_title: 'Harbor Lights', kind: 'version', proposed, original, message: null, status: 'pending', created_by: 'u2', created_at: '2026-12-10T15:00:00Z', author: { full_name: 'Marta C.' } }) as unknown as SongSuggestion;
const show = (s: SongSuggestion) => render(<VersionReview s={s} song={song} onBack={vi.fn()} onDone={vi.fn()} />);
const take = () => screen.getByRole('switch', { name: 'Take it: Chord chart' });

afterEach(() => {
  cleanup();
  m.review.mockClear();
});

describe('a version with another chart', () => {
  it('both charts are drawn before anything is accepted', async () => {
    show(version({ chord_chart: chart('G', 'E-') }));
    const [band, theirs] = [screen.getByRole('group', { name: 'The band’s' }), screen.getByRole('group', { name: 'Marta C.’s' })];
    expect(within(band).getByText('D')).toBeTruthy();
    expect(within(theirs).queryByText('D')).toBeNull();
    expect(theirs.querySelectorAll('[data-bar]')).toHaveLength(2);
    expect(take().getAttribute('aria-checked')).toBe('true');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Accept 1 change' })));
    expect(m.review).toHaveBeenCalledWith('v1', 'accept', expect.objectContaining({ parts: ['chart'] }));
  });
  it('the chart taken away: said, beside the band’s', () => {
    show(version({ chord_chart: null }));
    expect(within(screen.getByRole('group', { name: 'Marta C.’s' })).getByText('No chart')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'The band’s' }).querySelectorAll('[data-bar]')).toHaveLength(2);
  });
  it.each([
    ['no bars in it', { v: 1, sections: 'x' }],
    ['a sign nobody can draw', { ...(chart('G') as object), sections: [{ label: 'A', bars: [{ chords: ['G'], text: undefined, ending: { a: 1 } }] }] }],
  ])('one that can’t be drawn (%s) is left out unless the admin says so', (_n, bad) => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    show(version({ chord_chart: bad, key: 'A' }));
    expect(screen.getByText('This chart can’t be shown here.')).toBeTruthy();
    expect(take().getAttribute('aria-checked')).toBe('false');
    expect(screen.getByRole('button', { name: 'Accept 1 change' })).toBeTruthy();
    fireEvent.click(take());
    expect(screen.getByRole('button', { name: 'Accept 2 changes' })).toBeTruthy();
    quiet.mockRestore();
  });
  it('the band changed its chart meanwhile: both are drawn there too', () => {
    show(version({ chord_chart: chart('G', 'E-') }, { chord_chart: chart('C') }));
    expect(screen.getByText('Choose first: Chord chart')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Accept' }) as HTMLButtonElement).disabled).toBe(true);
    expect(document.querySelectorAll('[data-bar]')).toHaveLength(4);
  });
});

describe('a version with other words', () => {
  const words = 'One\nPaper {bv}(ooh){/bv} boats\n{v2}Hey{/v2}';
  const showWords = (lyrics: string) =>
    render(<VersionReview s={version({ lyrics }, { lyrics: words })} song={{ ...song, lyrics: words }} onBack={vi.fn()} onDone={vi.fn()} />);
  it('accepted: the answer knows the band’s song and what is written on it, only the parts taken', async () => {
    render(<VersionReview s={version({ lyrics: 'One\nPaper ships', key: 'A' }, { lyrics: words, key: 'G' })} song={{ ...song, lyrics: words }} onBack={vi.fn()} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Take it: Key' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Accept 1 change' })));
    expect(m.review).toHaveBeenCalledWith('v1', 'accept', expect.objectContaining({ song: { id: 's1', title: 'Harbor Lights', to: { lyrics: 'One\nPaper ships' } } }));
  });
  it('the line times couldn’t go: said', async () => {
    m.review.mockResolvedValueOnce({ data: { status: 'accepted' }, error: null, times: { state: 'lost' } } as never);
    showWords('One\nPaper {bv}(ooh){/bv} ships\n{v2}Hey{/v2}');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Accept 1 change' })));
    expect(m.toast).toHaveBeenLastCalledWith(expect.stringContaining('the line times couldn’t be saved'), 'error');
  });
  it('says on how many lines who sings what is lost', () => {
    showWords('One\nPaper (ooh) ships\nHey');
    expect(screen.getByText('Who sings what changes on 1 line. Mark it again after you accept.')).toBeTruthy();
  });
  it('nothing lost, nothing said', () => {
    showWords('Uno\nPaper (ooh) boats\nHo');
    expect(screen.queryByText(/Who sings what/)).toBeNull();
  });
});
