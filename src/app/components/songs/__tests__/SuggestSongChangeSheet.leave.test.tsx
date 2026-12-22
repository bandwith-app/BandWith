/**
 * Dec 20 feedback 23 (suggest a change): a tap outside a half-typed
 * suggestion asks first; an untouched sheet closes at once. The question is
 * this sheet's own (Send, Keep as a draft, Discard), and every other way out
 * (a notification, the menu) asks it too. Made-up song.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, act, fireEvent, waitFor, within } from '@testing-library/react';

const m = vi.hoisted(() => ({ send: vi.fn(async () => ({ data: null, error: null, queued: false })) }));
vi.mock('@/lib/services/songSuggestions', async (orig) => {
  const real = await orig<typeof import('@/lib/services/songSuggestions')>();
  return { ...real, suggestSongChange: m.send };
});

import { SuggestSongChangeSheet } from '../SuggestSongChangeSheet';
import { runGuarded } from '@/lib/unsavedGuard';
import { openSuggestChange, closeSuggestChange, useSuggestChangeTarget } from '@/lib/services/songSuggestions';

const song = { id: 's1', band_id: 'b1', title: 'Ferry Lights', lyrics: '[C]Avenue lights', start: 'note' as const };
const scrim = () => document.querySelector('.bw-rail-sheet.bg-black\\/60') as HTMLElement;
const Open: React.FC = () => <span>{useSuggestChangeTarget() ? 'sheet open' : 'sheet closed'}</span>;

afterEach(() => {
  act(() => closeSuggestChange());
  cleanup();
  m.send.mockClear();
  localStorage.clear();
});

describe('suggest a change: leaving (23)', () => {
  it('untouched: a tap outside closes at once', async () => {
    render(<><Open /><SuggestSongChangeSheet /></>);
    act(() => openSuggestChange(song));
    await screen.findByRole('textbox');
    fireEvent.click(scrim());
    expect(screen.getByText('sheet closed')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Send your suggestion?' })).toBeNull();
  });

  it('typed: a tap outside asks; Keep editing keeps the text, Discard closes', async () => {
    render(<><Open /><SuggestSongChangeSheet /></>);
    act(() => openSuggestChange(song));
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'Count in 4 on the second verse' } });
    fireEvent.click(scrim());
    const q = await screen.findByRole('dialog', { name: 'Send your suggestion?' });
    expect(screen.getByText('sheet open')).toBeTruthy();
    fireEvent.click(within(q).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Send your suggestion?' })).toBeNull());
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('Count in 4 on the second verse');
    fireEvent.click(scrim());
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Send your suggestion?' })).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.getByText('sheet closed')).toBeTruthy());
    expect(m.send).not.toHaveBeenCalled();
  });

  it('a lyrics correction typed asks too', async () => {
    render(<><Open /><SuggestSongChangeSheet /></>);
    act(() => openSuggestChange({ ...song, start: 'text' as const }));
    fireEvent.change(await screen.findByRole('textbox', { name: /Lyrics with chords/ }), { target: { value: '[C]Avenue lights\n[G]Hudson nights' } });
    fireEvent.click(scrim());
    expect(await screen.findByRole('dialog', { name: 'Send your suggestion?' })).toBeTruthy();
  });

  const typed = async () => {
    render(<><Open /><SuggestSongChangeSheet /></>);
    act(() => openSuggestChange(song));
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'Count in 4 on the second verse' } });
  };
  const question = () => screen.findByRole('dialog', { name: 'Send your suggestion?' });

  it('typed, and a notification opens another page: it waits for the answer', async () => {
    await typed();
    const go = vi.fn();
    const stay = vi.fn();
    act(() => runGuarded(go, stay));
    fireEvent.click(within(await question()).getByRole('button', { name: 'Keep editing' }));
    expect(stay).toHaveBeenCalledTimes(1);
    expect(go).not.toHaveBeenCalled();
    expect(screen.getByText('sheet open')).toBeTruthy();
    act(() => runGuarded(go, stay));
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Discard' }).length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByRole('button', { name: 'Discard' }).pop()!);
    expect(go).toHaveBeenCalledTimes(1);
    expect(screen.getByText('sheet closed')).toBeTruthy();
  });

  it('sent from that question: it goes to the page asked for at once', async () => {
    await typed();
    const go = vi.fn();
    act(() => runGuarded(go));
    await act(async () => fireEvent.click(within(await question()).getByRole('button', { name: 'Send suggestion' })));
    expect(m.send).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledTimes(1);
    expect(screen.getByText('sheet closed')).toBeTruthy();
  });

  it('not sent: the sheet stays with the reason, and the other page doesn’t open', async () => {
    m.send.mockResolvedValueOnce({ data: null, error: new Error('no') as never, queued: false });
    await typed();
    const go = vi.fn();
    const stay = vi.fn();
    act(() => runGuarded(go, stay));
    await act(async () => fireEvent.click(within(await question()).getByRole('button', { name: 'Send suggestion' })));
    expect(go).not.toHaveBeenCalled();
    expect(stay).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert').textContent).toContain('Could not send the suggestion.');
  });

  it('a note it opened with, untouched, closes at once', async () => {
    render(<><Open /><SuggestSongChangeSheet /></>);
    act(() => openSuggestChange({ ...song, note: 'Slow the last bar' }));
    await screen.findByRole('textbox');
    fireEvent.click(scrim());
    expect(screen.getByText('sheet closed')).toBeTruthy();
  });
});
