/**
 * Dec 20 feedback 23 (suggest a change): a tap outside a half-typed
 * suggestion asks first; an untouched sheet closes at once. Made-up song.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, act, fireEvent, waitFor, within } from '@testing-library/react';

const m = vi.hoisted(() => ({ send: vi.fn(async () => ({ data: null, error: null, queued: false })) }));
vi.mock('@/lib/services/songSuggestions', async (orig) => {
  const real = await orig<typeof import('@/lib/services/songSuggestions')>();
  return { ...real, suggestSongChange: m.send };
});

import { SuggestSongChangeSheet } from '../SuggestSongChangeSheet';
import { openSuggestChange, closeSuggestChange, useSuggestChangeTarget } from '@/lib/services/songSuggestions';

const song = { id: 's1', band_id: 'b1', title: 'Ferry Lights', lyrics: '[C]Avenue lights', start: 'note' as const };
const scrim = () => document.querySelector('.bw-rail-sheet.bg-black\\/60') as HTMLElement;
const Open: React.FC = () => <span>{useSuggestChangeTarget() ? 'sheet open' : 'sheet closed'}</span>;

afterEach(() => {
  act(() => closeSuggestChange());
  cleanup();
});

describe('suggest a change: leaving (23)', () => {
  it('untouched: a tap outside closes at once', async () => {
    render(<><Open /><SuggestSongChangeSheet /></>);
    act(() => openSuggestChange(song));
    await screen.findByRole('textbox');
    fireEvent.click(scrim());
    expect(screen.getByText('sheet closed')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Leave without saving?' })).toBeNull();
  });

  it('typed: a tap outside asks; Keep editing keeps the text, Discard closes', async () => {
    render(<><Open /><SuggestSongChangeSheet /></>);
    act(() => openSuggestChange(song));
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'Count in 4 on the second verse' } });
    fireEvent.click(scrim());
    const q = await screen.findByRole('dialog', { name: 'Leave without saving?' });
    expect(screen.getByText('sheet open')).toBeTruthy();
    fireEvent.click(within(q).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Leave without saving?' })).toBeNull());
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('Count in 4 on the second verse');
    fireEvent.click(scrim());
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Leave without saving?' })).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.getByText('sheet closed')).toBeTruthy());
    expect(m.send).not.toHaveBeenCalled();
  });

  it('a lyrics correction typed asks too', async () => {
    render(<><Open /><SuggestSongChangeSheet /></>);
    act(() => openSuggestChange({ ...song, start: 'text' as const }));
    fireEvent.change(await screen.findByRole('textbox', { name: /Lyrics with chords/ }), { target: { value: '[C]Avenue lights\n[G]Hudson nights' } });
    fireEvent.click(scrim());
    expect(await screen.findByRole('dialog', { name: 'Leave without saving?' })).toBeTruthy();
  });
});
