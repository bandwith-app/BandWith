import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, act, fireEvent, waitFor, within } from '@testing-library/react';

// Dec 20 feedback, case 58: I corrected the whole text, tapped outside and it
// was gone; with the lyrics and a note both filled only the note was sent.
// Now the sheet asks before closing (Send / Keep as a draft / Discard) and
// sends every tab I filled together. Made-up song (New York).
const m = vi.hoisted(() => ({ send: vi.fn(async (_i: Record<string, unknown>) => ({ data: {}, error: null as Error | null })) }));
vi.mock('@/lib/services/songSuggestions', async (orig) => {
  const real = await orig<typeof import('@/lib/services/songSuggestions')>();
  return { ...real, suggestSongChange: m.send };
});
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SuggestSongChangeSheet } from '../SuggestSongChangeSheet';
import { openSuggestChange, closeSuggestChange, useSuggestChangeTarget } from '@/lib/services/songSuggestions';

const song = { id: 's1', band_id: 'b1', title: 'Ferry Lights', lyrics: 'Every horn a little louder\nOn the water', key: 'C', bpm: 96, duration_seconds: 214 };

const Probe = () => {
  const target = useSuggestChangeTarget();
  return <span data-testid="open">{target ? 'open' : 'closed'}</span>;
};

beforeEach(() => localStorage.clear());
afterEach(() => {
  act(() => closeSuggestChange());
  cleanup();
  m.send.mockClear();
});

const lyricsBox = () => screen.getByRole('textbox', { name: /Lyrics with chords/ });
const fillBoth = async () => {
  render(
    <>
      <SuggestSongChangeSheet />
      <Probe />
    </>,
  );
  act(() => openSuggestChange(song));
  fireEvent.change(await screen.findByRole('textbox', { name: /Lyrics with chords/ }), { target: { value: 'Every horn a bit louder\nOn the water' } });
  fireEvent.click(screen.getByRole('button', { name: /^Note for the band/ }));
  fireEvent.change(screen.getByRole('textbox', { name: /Note for the whole band/ }), { target: { value: 'We end on the chorus twice' } });
};

describe('Suggest a change: every tab goes, nothing is lost', () => {
  it('counts what each tab changes and sends both together', async () => {
    await fillBoth();
    expect(screen.getByRole('button', { name: /^Lyrics or chords · 1/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Note for the band · 1/ })).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send 2 changes' })));
    expect(m.send).toHaveBeenCalledTimes(2);
    const kinds = m.send.mock.calls.map((c) => c[0].kind).sort();
    expect(kinds).toEqual(['lyrics', 'note']);
    expect(m.send.mock.calls.find((c) => c[0].kind === 'note')![0]).toMatchObject({ note: 'We end on the chorus twice' });
    expect(await screen.findByText('Sent to the admins')).toBeTruthy();
    // The form is back to the song as it is: shown, my words would look lost.
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('closing with text asks first; Keep as a draft keeps it for next time', async () => {
    await fillBoth();
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    expect(screen.getByTestId('open').textContent).toBe('open');
    const keep = await screen.findByRole('button', { name: 'Keep as a draft' });
    expect(screen.getAllByRole('button', { name: 'Send 2 changes' }).length).toBeGreaterThan(0);
    fireEvent.click(keep);
    await waitFor(() => expect(screen.getByTestId('open').textContent).toBe('closed'));
    expect(m.send).not.toHaveBeenCalled();
    act(() => openSuggestChange(song));
    expect(((await screen.findByRole('textbox', { name: /Lyrics with chords/ })) as HTMLTextAreaElement).value).toBe('Every horn a bit louder\nOn the water');
    fireEvent.click(screen.getByRole('button', { name: /^Note for the band/ }));
    expect((screen.getByRole('textbox', { name: /Note for the whole band/ }) as HTMLTextAreaElement).value).toBe('We end on the chorus twice');
  });

  it('Discard throws it away; an untouched sheet just closes', async () => {
    await fillBoth();
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.getByTestId('open').textContent).toBe('closed'));
    act(() => openSuggestChange(song));
    expect((lyricsBox() as HTMLTextAreaElement).value).toBe(song.lyrics);
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    await waitFor(() => expect(screen.getByTestId('open').textContent).toBe('closed'));
    expect(screen.queryByRole('button', { name: 'Keep as a draft' })).toBeNull();
  });

  // Audit of #725, M4: the song changed since the draft, and the draft was gone without a word, then erased.
  const keepDraft = async () => {
    await fillBoth();
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Keep as a draft' }));
    await waitFor(() => expect(screen.getByTestId('open').textContent).toBe('closed'));
  };
  // An admin fixed the lyrics and changed the key meanwhile.
  const changed = { ...song, lyrics: 'Every horn a little louder\nOn the river', key: 'D' };
  const card = () => screen.findByRole('region', { name: 'Your draft' });

  it('the song changed since: the draft is shown and asked about, never sent as an undo', async () => {
    await keepDraft();
    act(() => openSuggestChange(changed));
    const c = await card();
    expect(c.textContent).toContain('The song changed since you wrote this draft.');
    expect(c.textContent).toContain('Every horn a bit louder');
    expect(screen.queryByRole('textbox', { name: /Lyrics with chords/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Lyrics or chords · Draft$/ })).toBeTruthy();
    // Only the key changed in the song, not in the draft: nothing to ask there.
    expect(screen.getByRole('button', { name: /^Key, tempo or length$/ })).toBeTruthy();
    // The note is still there to send, alone.
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send suggestion' })));
    expect(m.send.mock.calls.map((x) => x[0].kind)).toEqual(['note']);
  });

  it('sending something else keeps the draft for next time', async () => {
    await keepDraft();
    act(() => openSuggestChange(changed));
    await card();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send suggestion' })));
    act(() => closeSuggestChange());
    act(() => openSuggestChange(changed));
    expect((await card()).textContent).toContain('Every horn a bit louder');
    // The note went: not offered again.
    fireEvent.click(screen.getByRole('button', { name: /^Note for the band$/ }));
    expect((screen.getByRole('textbox', { name: /Note for the whole band/ }) as HTMLTextAreaElement).value).toBe('');
  });

  it('Use my draft: goes on from it; Discard and Keep act on what is written, not on the rest', async () => {
    await keepDraft();
    act(() => openSuggestChange(changed));
    fireEvent.click(within(await card()).getByRole('button', { name: 'Use my draft' }));
    expect((lyricsBox() as HTMLTextAreaElement).value).toBe('Every horn a bit louder\nOn the water');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send 2 changes' })));
    expect(m.send.mock.calls.map((x) => x[0].lyrics ?? null)).toContain('Every horn a bit louder\nOn the water');
    expect(localStorage.length).toBe(0);
  });

  it('Discard after writing a note does not touch a draft still to look at', async () => {
    await keepDraft();
    act(() => openSuggestChange(changed));
    await card();
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.getByTestId('open').textContent).toBe('closed'));
    act(() => openSuggestChange(changed));
    expect((await card()).textContent).toContain('Every horn a bit louder');
  });

  it('Delete the draft: starts from the song as it is now, the note stays', async () => {
    await keepDraft();
    act(() => openSuggestChange(changed));
    fireEvent.click(within(await card()).getByRole('button', { name: 'Delete the draft' }));
    expect((lyricsBox() as HTMLTextAreaElement).value).toBe(changed.lyrics);
    act(() => closeSuggestChange());
    act(() => openSuggestChange(changed));
    expect((lyricsBox() as HTMLTextAreaElement).value).toBe(changed.lyrics);
    expect(screen.getByRole('button', { name: /^Note for the band · 1/ })).toBeTruthy();
  });

  it('a key and tempo draft is shown too, and the sheet opens on it', async () => {
    localStorage.setItem('bw:suggest-draft:me:s1', JSON.stringify({ v: 2, message: '', details: { key: 'E', bpm: '96', duration: 214, base: JSON.stringify(['C', 96, 214]), message: 'It sits better' } }));
    render(<SuggestSongChangeSheet />);
    act(() => openSuggestChange(changed));
    const c = await card();
    expect(c.textContent).toContain('It sits better');
    expect(within(c).getByText('E')).toBeTruthy();
    fireEvent.click(within(c).getByRole('button', { name: 'Use my draft' }));
    expect(screen.getByRole('button', { name: /^Key, tempo or length · 1/ })).toBeTruthy();
  });

  it('opened with one of my notes: the note kept as a draft is still there, before it', async () => {
    await keepDraft();
    act(() => openSuggestChange({ ...song, start: 'note' as const, note: 'Slow the last bar' }));
    expect(((await screen.findByRole('textbox', { name: /Note for the whole band/ })) as HTMLTextAreaElement).value).toBe('We end on the chorus twice\n\nSlow the last bar');
  });

  const KEY = 'bw:suggest-draft:me:s1';
  const details = (over: Record<string, unknown> = {}) => ({ key: 'E', bpm: '96', duration: 214, base: JSON.stringify(['C', 96, 214]), message: '', ...over });

  it('a key draft over a song whose tempo changed proposes the key only (review R4)', async () => {
    localStorage.setItem(KEY, JSON.stringify({ v: 2, message: '', details: details() }));
    render(<SuggestSongChangeSheet />);
    act(() => openSuggestChange({ ...song, bpm: 104 }));
    const c = await card();
    expect(within(c).queryByText('96')).toBeNull();
    fireEvent.click(within(c).getByRole('button', { name: 'Use my draft' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send suggestion' })));
    expect(m.send.mock.calls[0][0].note).toBe('Key: C to E');
  });

  it('opened with the words only: a key draft waits, unshown, and is still there on the song page (review R5)', async () => {
    localStorage.setItem(KEY, JSON.stringify({ v: 2, message: '', details: details() }));
    render(<SuggestSongChangeSheet />);
    const { key: _k, bpm: _b, duration_seconds: _d, ...words } = song;
    act(() => openSuggestChange({ ...words, start: 'note' as const, note: 'Slow the last bar' }));
    await screen.findByRole('textbox', { name: /Note for the whole band/ });
    expect(screen.queryByRole('button', { name: /^Key, tempo or length/ })).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send suggestion' })));
    act(() => closeSuggestChange());
    act(() => openSuggestChange(song));
    expect(screen.getByRole('button', { name: /^Key, tempo or length · 1/ })).toBeTruthy();
  });

  it('a message alone is kept in the draft (review R6)', async () => {
    render(<SuggestSongChangeSheet />);
    act(() => openSuggestChange(song));
    fireEvent.change(await screen.findByRole('textbox', { name: /Message for the admin/ }), { target: { value: 'The second verse is sung twice' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Keep as a draft' }));
    act(() => openSuggestChange(song));
    expect(((await screen.findByRole('textbox', { name: /Message for the admin/ })) as HTMLInputElement).value).toBe('The second verse is sung twice');
  });

  it('a draft emptied by hand does not come back (review R6)', async () => {
    await keepDraft();
    act(() => openSuggestChange(song));
    fireEvent.change(await screen.findByRole('textbox', { name: /Lyrics with chords/ }), { target: { value: song.lyrics } });
    fireEvent.click(screen.getByRole('button', { name: /^Note for the band/ }));
    fireEvent.change(screen.getByRole('textbox', { name: /Note for the whole band/ }), { target: { value: '' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('lyrics sent, the note refused: the kept draft has only the note left (review R6)', async () => {
    await keepDraft();
    act(() => openSuggestChange(song));
    m.send.mockResolvedValueOnce({ data: {}, error: null }).mockResolvedValueOnce({ data: null as never, error: new Error('no') });
    await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'Send 2 changes' })));
    const kept = JSON.parse(localStorage.getItem(KEY)!);
    expect(kept.text).toBeUndefined();
    expect(kept.note).toBe('We end on the chorus twice');
  });

  it('this device can’t keep it: the sheet stays open and says so (review R6)', async () => {
    await fillBoth();
    const set = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Keep as a draft' }));
    set.mockRestore();
    expect(screen.getByTestId('open').textContent).toBe('open');
    expect(screen.getByRole('alert').textContent).toContain('This device couldn’t keep the draft.');
  });

  it('a key draft of a song with no key is not sent from a sheet that can’t show it (second look S2)', async () => {
    localStorage.setItem(KEY, JSON.stringify({ v: 2, message: '', details: details({ bpm: '', duration: undefined, base: JSON.stringify(['', null, null]) }) }));
    render(<SuggestSongChangeSheet />);
    const { key: _k, bpm: _b, duration_seconds: _d, ...words } = song;
    act(() => openSuggestChange({ ...words, start: 'note' as const, note: 'Slow the last bar' }));
    await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'Send suggestion' })));
    expect(m.send).toHaveBeenCalledTimes(1);
    expect(m.send.mock.calls[0][0].note).toBe('Slow the last bar');
    expect(JSON.parse(localStorage.getItem(KEY)!).details.key).toBe('E');
  });

  it('a message kept as a draft stays when only a note is sent (second look S3)', async () => {
    localStorage.setItem(KEY, JSON.stringify({ v: 2, message: 'The second verse is sung twice', detailsMessage: 'Since the spring' }));
    render(<SuggestSongChangeSheet />);
    act(() => openSuggestChange({ ...song, start: 'note' as const, note: 'Slow the last bar' }));
    await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'Send suggestion' })));
    expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({ message: 'The second verse is sung twice', detailsMessage: 'Since the spring' });
  });
});
