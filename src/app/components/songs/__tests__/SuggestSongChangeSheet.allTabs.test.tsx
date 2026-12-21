import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, act, fireEvent, waitFor } from '@testing-library/react';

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
    expect(await screen.findByText('Sent to the admin')).toBeTruthy();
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

  it('a draft keeps only what was filled; a tab whose song changed since is dropped, not sent as an undo', async () => {
    await fillBoth();
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Keep as a draft' }));
    await waitFor(() => expect(screen.getByTestId('open').textContent).toBe('closed'));
    // An admin fixed the lyrics and changed the key meanwhile.
    const changed = { ...song, lyrics: 'Every horn a bit louder\nOn the river', key: 'D' };
    act(() => openSuggestChange(changed));
    expect(((await screen.findByRole('textbox', { name: /Lyrics with chords/ })) as HTMLTextAreaElement).value).toBe(changed.lyrics);
    expect(screen.getByRole('button', { name: /^Lyrics or chords$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Key, tempo or length$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send suggestion' })).toBeTruthy();
  });
});
