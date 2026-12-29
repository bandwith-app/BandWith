import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, within } from '@testing-library/react';

// Dec 20 feedback, case 59: a suggested new song showed only "Includes:
// Lyrics, Chord chart, Recording" and had to be accepted without opening any
// of them. Case 61: edits made in "Accept with changes" were lost on Back,
// with no question. Made-up songs (New York).
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: { id: 'b1' }, isAdmin: true }), useOptionalBand: () => ({ selectedBand: { id: 'b1' }, isAdmin: true }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
const m = vi.hoisted(() => ({ review: vi.fn(async (..._a: unknown[]) => ({ error: null }) as { error: null; conflict?: Record<string, unknown> }), openLyrics: vi.fn(), playTrack: vi.fn(async () => {}), openResource: vi.fn(async () => true) }));
vi.mock('@/lib/services/songSuggestions', async (orig) => ({ ...(await orig<typeof import('@/lib/services/songSuggestions')>()), reviewSongSuggestion: m.review }));
vi.mock('@/lib/lyrics', async (orig) => ({ ...(await orig<typeof import('@/lib/lyrics')>()), openLyrics: m.openLyrics }));
vi.mock('@/lib/audioPlayer', async (orig) => ({ ...(await orig<typeof import('@/lib/audioPlayer')>()), playTrack: m.playTrack }));
vi.mock('@/lib/services/songFiles', async (orig) => ({ ...(await orig<typeof import('@/lib/services/songFiles')>()), openSongResource: m.openResource }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<typeof import('@/lib/services/songs')>()), getBandGenres: vi.fn(async () => []) }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SuggestionDetail } from '../SongSuggestionsView';
import type { SongSuggestion } from '@/lib/songSuggestions';
import { runGuarded } from '@/lib/unsavedGuard';
import type { Song } from '@/lib/services/songs';

const chart = { v: 1, source: 'ireal', title: 'Night Bus', key: 'D-', sections: [{ label: 'A', bars: [{ chords: ['D-7'] }] }] };
const newSong = {
  id: 'n1', band_id: 'b1', title: 'Night Bus', artist: 'The Ferry Lights', status: 'suggested', duration_seconds: 178,
  lyrics: 'Last bus out of Flatbush\nHeadlights on the rain', chord_chart: chart, audio_url: 'sb://song-files/b1/suggestions/u2/audio/night-bus.mp3', chart_url: 'sb://song-files/b1/suggestions/u2/chart/night-bus.pdf',
} as unknown as Song;
const suggested = {
  id: 'g1', band_id: 'b1', song_id: 'n1', song_title: 'Night Bus', kind: 'new_song', proposed: {}, original: {}, message: null, status: 'pending',
  reason: null, applied: null, created_by: 'u2', created_at: '2026-12-10T15:00:00Z', reviewed_by: null, reviewed_at: null, author: { full_name: 'Marta C.' },
} as unknown as SongSuggestion;

const lyricSong = { id: 's1', band_id: 'b1', title: 'Ferry Lights', lyrics: 'Every horn a little louder\nOn the water', status: 'ready' } as unknown as Song;
const correction = {
  ...suggested, id: 'g2', song_id: 's1', song_title: 'Ferry Lights', kind: 'lyrics',
  proposed: { lyrics: 'Every horn louder\nOn the water' }, original: { lyrics: lyricSong.lyrics },
} as unknown as SongSuggestion;

afterEach(() => {
  cleanup();
  Object.values(m).forEach((f) => f.mockClear());
});

describe('a suggested new song opens before Accept / Decline (59)', () => {
  it('lyrics, chart and recording each open from the review', async () => {
    render(<SuggestionDetail s={suggested} song={newSong} isAdmin isMine={false} onBack={vi.fn()} onDone={vi.fn()} />);
    expect(screen.queryByText(/^Includes:/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Lyrics.*Open/ }));
    expect(m.openLyrics).toHaveBeenCalledWith(expect.objectContaining({ title: 'Night Bus', lyrics: newSong.lyrics }));
    fireEvent.click(screen.getByRole('button', { name: /^Chord chart.*Open/ }));
    expect(m.openLyrics).toHaveBeenLastCalledWith(expect.objectContaining({ chart, view: 'structure' }));
    fireEvent.click(screen.getByRole('button', { name: /^Chart.*Open/ }));
    expect(m.openResource).toHaveBeenCalledWith(newSong.chart_url);
    const play = screen.getByRole('button', { name: /^Recording.*Play 2:58/ });
    await act(async () => fireEvent.click(play));
    expect(m.playTrack).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1', title: 'Night Bus', bandId: newSong.band_id, song: newSong }), newSong.audio_url);
    expect(screen.getByRole('button', { name: 'Accept' })).toBeTruthy();
  });

  it('a chart that doesn’t open says so, under the rows', async () => {
    m.openResource.mockResolvedValueOnce(false);
    render(<SuggestionDetail s={suggested} song={newSong} isAdmin isMine={false} onBack={vi.fn()} onDone={vi.fn()} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Chart.*Open/ })));
    expect(screen.getByText('Chart didn’t open. Check your connection and try again.')).toBeTruthy();
  });
});

// 12-26: what was suggested opens in the song's editor, never as the text it is kept in.
const words = () => document.querySelector<HTMLTextAreaElement>('[data-editor-step="words"] textarea')!;
const closeEditor = () => fireEvent.click(screen.getByRole('button', { name: 'Close the editor' }));

describe('Accept with changes: Back asks before my edits go (61)', () => {
  it('Keep stays with the edits; Discard goes back to the suggestion, still to answer', () => {
    const onBack = vi.fn();
    render(<SuggestionDetail s={correction} song={lyricSong} isAdmin isMine={false} onBack={onBack} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Accept with changes' }));
    fireEvent.change(words(), { target: { value: 'Every horn louder\nOn the Hudson water' } });
    closeEditor();
    expect(onBack).not.toHaveBeenCalled();
    expect(screen.getByText('Keep your edits?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    expect(words().value).toBe('Every horn louder\nOn the Hudson water');
    expect(onBack).not.toHaveBeenCalled();
    closeEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(words()).toBeNull();
    expect(onBack).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Accept with changes' })).toBeTruthy();
  });

  it('a notification or the menu asks too, and goes on only once they are discarded', () => {
    const onBack = vi.fn();
    render(<SuggestionDetail s={correction} song={lyricSong} isAdmin isMine={false} onBack={onBack} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Accept with changes' }));
    fireEvent.change(words(), { target: { value: 'Every horn louder' } });
    const go = vi.fn();
    const stay = vi.fn();
    act(() => runGuarded(go, stay));
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    expect(stay).toHaveBeenCalledTimes(1);
    expect(go).not.toHaveBeenCalled();
    act(() => runGuarded(go, stay));
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(go).toHaveBeenCalledTimes(1);
    // The other page opens; the suggestion isn't also closed by hand.
    expect(onBack).not.toHaveBeenCalled();
  });

  it('gone while it asks (withdrawn meanwhile): whoever asked hears it, and a reload asks before that', () => {
    const view = render(<SuggestionDetail s={correction} song={lyricSong} isAdmin isMine={false} onBack={vi.fn()} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Accept with changes' }));
    fireEvent.change(words(), { target: { value: 'Every horn louder' } });
    const reload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(reload);
    expect(reload.defaultPrevented).toBe(true);
    const stay = vi.fn();
    act(() => runGuarded(vi.fn(), stay));
    view.unmount();
    expect(stay).toHaveBeenCalledTimes(1);
  });

  it('nothing edited: closing the editor asks nothing, and Back leaves', () => {
    const onBack = vi.fn();
    render(<SuggestionDetail s={correction} song={lyricSong} isAdmin isMine={false} onBack={onBack} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Accept with changes' }));
    closeEditor();
    expect(screen.queryByText('Keep your edits?')).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Back' })[0]);
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('what is suggested reads as the song, never as the text it is kept in (12-26)', () => {
  const theSong = { ...lyricSong, lyrics: '# Verse 1\n[G]Every horn a little [D]louder\nOn the water\nHome by nine', chord_chart: chart } as unknown as Song;
  const theirs = '# Verse 1\n[G]Every horn a little [Em]brighter\nOn the water\nHome by nine\nOne more light';
  const s = { ...correction, proposed: { lyrics: theirs }, original: { lyrics: theSong.lyrics } } as unknown as SongSuggestion;
  const show = (over: Partial<SongSuggestion> = {}) => render(<SuggestionDetail s={{ ...s, ...over } as SongSuggestion} song={theSong} isAdmin isMine={false} onBack={vi.fn()} onDone={vi.fn()} />);
  const marked = (op: 'add' | 'del') => [...document.querySelectorAll(`[data-change="${op}"] [data-changed]`)].map((e) => [e.getAttribute('data-changed'), e.textContent]);

  it('the changed word and its chord are marked, the line that is new is new', () => {
    show();
    expect(document.body.textContent).not.toMatch(/\[G\]|\[Em\]|# Verse/);
    expect(marked('del')).toEqual([['chord', 'D'], ['word', 'louder']]);
    expect(marked('add')).toEqual([['chord', 'Em'], ['word', 'brighter']]);
    expect(document.querySelector('[data-change="add"]:last-of-type, [data-change="add"]')).toBeTruthy();
    expect(screen.getByText('One more light')).toBeTruthy();
    for (const name of ['Before', 'After']) {
      fireEvent.click(screen.getByRole('button', { name }));
      expect(document.querySelectorAll('.bw-chord').length).toBeGreaterThan(1);
      expect(document.body.textContent).not.toMatch(/\[G\]|# Verse/);
    }
  });

  it('a chart alone: the two charts, and no words that didn’t change', () => {
    const c2 = { ...chart, sections: [{ label: 'A', bars: [{ chords: ['D-7'] }, { chords: ['G7'] }] }] };
    show({ kind: 'chords', proposed: { chord_chart: c2 } as never, original: { chord_chart: chart } as never });
    expect(document.querySelectorAll('[data-chart-pair], [data-cell]').length).toBeGreaterThan(0);
    expect(screen.queryByText('Home by nine')).toBeNull();
    expect(screen.queryByText('No differences from the current version.')).toBeNull();
  });

  it('accepted from the editor as it was suggested: the same words go, and no chart nobody touched', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Accept with changes' }));
    expect(words().value).toContain('brighter');
    expect(words().value).not.toContain('[Em]');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Accept with these changes' })));
    expect(m.review.mock.calls[0][2]).toMatchObject({ applied: { lyrics: theirs } });
    expect((m.review.mock.calls[0][2] as { applied: object }).applied).not.toHaveProperty('chord_chart');
  });
});

// Audit of #725, M5: the other admin saved new lyrics while this suggestion was open, and Accept replaced them.
describe('the song changed while the suggestion was open', () => {
  const NEWER = 'Every horn a little louder\nOn the river';
  const open = () => {
    const onDone = vi.fn();
    render(<SuggestionDetail s={correction} song={lyricSong} isAdmin isMine={false} onBack={vi.fn()} onDone={onDone} />);
    return onDone;
  };
  const sheet = () => screen.findByRole('dialog', { name: 'The song changed meanwhile' });
  const opts = (call: number) => m.review.mock.calls[call][2] as { seen?: unknown; applied?: unknown };

  it('Accept says which lyrics it writes over; refused, both versions are shown and nothing is accepted', async () => {
    m.review.mockResolvedValueOnce({ error: null, conflict: { lyrics: NEWER, chord_chart: null, notes: null } });
    const onDone = open();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Accept' })));
    expect(opts(0).seen).toEqual({ lyrics: lyricSong.lyrics });
    const d = await sheet();
    expect(d.textContent).toContain('On the river');
    fireEvent.click(within(d).getByRole('button', { name: 'The suggestion' }));
    expect(d.textContent).toContain('Every horn louder');
    expect(onDone).not.toHaveBeenCalled();
    // Chosen knowing both: it writes over the newer text, and only that one.
    await act(async () => fireEvent.click(within(d).getByRole('button', { name: 'Use the suggestion' })));
    expect(opts(1).seen).toEqual({ lyrics: NEWER });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('Keep the song as it is now: nothing sent, the page compares with the newer text', async () => {
    m.review.mockResolvedValueOnce({ error: null, conflict: { lyrics: NEWER, chord_chart: null, notes: null } });
    const onDone = open();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Accept' })));
    fireEvent.click(within(await sheet()).getByRole('button', { name: 'Keep it: Keep the song as it is now' }));
    expect(m.review).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Before' }));
    expect(screen.getAllByText(/On the river/).length).toBeGreaterThan(0);
  });

  it('Accept with changes: my text stays in the box, to save or to change', async () => {
    m.review.mockResolvedValueOnce({ error: null, conflict: { lyrics: NEWER, chord_chart: null, notes: null } });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Accept with changes' }));
    const box = words;
    fireEvent.change(box(), { target: { value: 'Every horn, louder' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Accept with these changes' })));
    const d = await sheet();
    fireEvent.click(within(d).getByRole('button', { name: 'Your version' }));
    expect(d.textContent).toContain('Every horn, louder');
    fireEvent.click(within(d).getByRole('button', { name: 'Keep it: Keep the song as it is now' }));
    expect(box().value).toBe('Every horn, louder');
  });

  it('Accept with changes, the list reloads with newer lyrics while I type: it says what my text was written over (review R1)', async () => {
    const view = render(<SuggestionDetail s={correction} song={lyricSong} isAdmin isMine={false} onBack={vi.fn()} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Accept with changes' }));
    fireEvent.change(words(), { target: { value: 'Every horn, louder' } });
    view.rerender(<SuggestionDetail s={correction} song={{ ...lyricSong, lyrics: NEWER } as Song} isAdmin isMine={false} onBack={vi.fn()} onDone={vi.fn()} />);
    m.review.mockResolvedValueOnce({ error: null, conflict: { lyrics: NEWER, chord_chart: null, notes: null } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Accept with these changes' })));
    expect(opts(0).seen).toEqual({ lyrics: lyricSong.lyrics });
    await act(async () => fireEvent.click(within(await sheet()).getByRole('button', { name: 'Use your version' })));
    expect(opts(1).seen).toEqual({ lyrics: NEWER });
    expect(opts(1).applied).toEqual({ lyrics: 'Every horn, louder' });
  });

  it('Use your version keeps who sings what, marked by the other admin meanwhile (review R7)', async () => {
    const marked = '{bv}Every horn a little louder{/bv}\nOn the water';
    m.review.mockResolvedValueOnce({ error: null, conflict: { lyrics: marked, chord_chart: null, notes: null } });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Accept with changes' }));
    fireEvent.change(words(), { target: { value: 'Every horn a little louder\nOn the ferry' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Accept with these changes' })));
    await act(async () => fireEvent.click(within(await sheet()).getByRole('button', { name: 'Use your version' })));
    expect(opts(1).applied).toEqual({ lyrics: '{bv}Every horn a little louder{/bv}\nOn the ferry' });
  });

  it('Use your version keeps the part of a line I changed, with a line added (second look S4)', async () => {
    const mine = '{bv}Every horn a little louder{/bv}\nOn the water';
    m.review.mockResolvedValueOnce({ error: null, conflict: { lyrics: `${mine}!`, chord_chart: null, notes: null } });
    render(<SuggestionDetail s={correction} song={{ ...lyricSong, lyrics: mine } as Song} isAdmin isMine={false} onBack={vi.fn()} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Accept with changes' }));
    fireEvent.change(words(), { target: { value: 'Every horn a little louder\nOn the water' } });
    fireEvent.change(words(), { target: { value: 'Every horn much louder\nOn the water' } });
    fireEvent.change(words(), { target: { value: 'Every horn much louder\nOn the water\nOnce more' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Accept with these changes' })));
    expect(opts(0).applied).toEqual({ lyrics: '{bv}Every horn much louder{/bv}\nOn the water\nOnce more' });
    await act(async () => fireEvent.click(within(await sheet()).getByRole('button', { name: 'Use your version' })));
    expect(opts(1).applied).toEqual({ lyrics: '{bv}Every horn much louder{/bv}\nOn the water\nOnce more' });
  });

  it('a note accepted as it is is added on the server: nothing to compare', async () => {
    const note = { ...correction, id: 'g3', kind: 'note', proposed: { note: 'Watch bar 8' }, original: { notes: '' } } as unknown as SongSuggestion;
    render(<SuggestionDetail s={note} song={lyricSong} isAdmin isMine={false} onBack={vi.fn()} onDone={vi.fn()} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Accept' })));
    expect(opts(0).seen).toBeUndefined();
  });
});

describe('what the band changed after the suggestion was sent (12-27)', () => {
  const bars = (b: string) => ({ v: 1, source: 'ireal', title: 'x', key: 'G', sections: [{ label: 'A', bars: [{ chords: ['G'] }, { chords: [b] }] }] });
  const s = { ...correction, kind: 'chords', proposed: { chord_chart: bars('E-') }, original: { lyrics: lyricSong.lyrics, chord_chart: bars('D') } } as unknown as SongSuggestion;
  const show = (now: string) => render(<SuggestionDetail s={s} song={{ ...lyricSong, chord_chart: bars(now) } as unknown as Song} isAdmin isMine={false} onBack={vi.fn()} onDone={vi.fn()} />);

  it('its chart: said, and one tap doesn’t write over it', async () => {
    show('C');
    expect(screen.getByRole('note').textContent).toContain('The song changed after this suggestion');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Accept' })));
    expect(m.review).not.toHaveBeenCalled();
    const d = await screen.findByRole('dialog', { name: 'The band’s chart changed' });
    await act(async () => fireEvent.click(within(d).getByRole('button', { name: 'Use the suggestion' })));
    expect(m.review).toHaveBeenCalledTimes(1);
    expect((m.review.mock.calls[0][2] as { seen: unknown }).seen).toEqual({ lyrics: lyricSong.lyrics, chord_chart: bars('C') });
  });

  it('its chart is still the one of then: one tap', async () => {
    show('D');
    expect(screen.queryByRole('note')).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Accept' })));
    expect(m.review).toHaveBeenCalledTimes(1);
  });

  it('who sings a line: the band’s singer of now, not the one of then', async () => {
    const then = '{v2}Every horn a little louder{/v2}\nOn the water';
    const words2 = { ...correction, proposed: { lyrics: then.replace('water', 'river') }, original: { lyrics: then } } as unknown as SongSuggestion;
    render(<SuggestionDetail s={words2} song={{ ...lyricSong, lyrics: '{bv}Every horn a little louder{/bv}\nOn the water' } as Song} isAdmin isMine={false} onBack={vi.fn()} onDone={vi.fn()} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Accept' })));
    expect((m.review.mock.calls[0][2] as { applied: unknown }).applied).toEqual({ lyrics: '{bv}Every horn a little louder{/bv}\nOn the river' });
  });
});
