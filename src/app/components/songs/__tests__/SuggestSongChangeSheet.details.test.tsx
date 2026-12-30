import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';

// Song editor (12-15): "Suggest a change" also covers the key, the tempo and
// the length. Sent to the admins as a note that says what changes. Made-up song (New York).
const m = vi.hoisted(() => ({ send: vi.fn(async () => ({ data: null, error: null })) }));
vi.mock('@/lib/services/songSuggestions', async (orig) => {
  const real = await orig<typeof import('@/lib/services/songSuggestions')>();
  return { ...real, suggestSongChange: m.send };
});

import { SuggestSongChangeSheet } from '../SuggestSongChangeSheet';
import { openSuggestChange, closeSuggestChange } from '@/lib/services/songSuggestions';

const song = { id: 's1', band_id: 'b1', title: 'Coney Island Baby', lyrics: '[C]Boardwalk', key: 'C', bpm: 96, duration_seconds: 214 };

afterEach(() => {
  act(() => closeSuggestChange());
  cleanup();
  m.send.mockClear();
});

describe('Suggest a change: key, tempo or length', () => {
  it('starts from the song’s values and sends only what changed, to the admin', async () => {
    render(<SuggestSongChangeSheet />);
    act(() => openSuggestChange(song));
    fireEvent.click(await screen.findByRole('button', { name: 'Key, tempo or length' }));
    const send = screen.getByRole('button', { name: /Send suggestion/i });
    expect((send as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('textbox', { name: 'BPM' }) as HTMLInputElement).value).toBe('96');
    fireEvent.change(screen.getByLabelText('Key'), { target: { value: 'D' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'BPM' }), { target: { value: '104' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Send suggestion/i }));
    });
    expect(m.send).toHaveBeenCalledWith(
      expect.objectContaining({ songId: 's1', kind: 'note', note: 'Key: C to D\nBPM: 96 to 104', message: 'bw:details {"v":1,"key":"D","bpm":104}' }),
    );
  });
});
