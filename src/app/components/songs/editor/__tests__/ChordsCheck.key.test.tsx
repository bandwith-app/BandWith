import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ChordsCheck } from '../ChordsCheck';
import { SuggestingProvider, type Suggesting } from '../suggesting';
import type { SongDraft } from '@/lib/songDraft';

const G = '[G]Last train out [D]of Croton\n[Em]Windows full of [C]rain [G]again';
const draft = (over: Partial<SongDraft> = {}) => ({ title: 'Harbor Lights', lyrics: G, key: '', chart: null, ...over }) as unknown as SongDraft;
afterEach(cleanup);

it('no key: the one the chords say is offered, and set only by a tap', () => {
  const onChange = vi.fn();
  render(<ChordsCheck draft={draft()} onChange={onChange} />);
  expect(screen.getByText('Sounds like G. Use it as the key?')).toBeTruthy();
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Use it' }));
  expect(onChange).toHaveBeenCalledWith({ key: 'G' });
});

it('not now: it goes, on the other page of the editor too', () => {
  const one = draft({ title: 'Ferry Lights' });
  render(<ChordsCheck draft={one} onChange={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
  expect(screen.queryByText(/Sounds like/)).toBeNull();
  cleanup();
  render(<ChordsCheck draft={one} onChange={vi.fn()} />);
  expect(screen.queryByText(/Sounds like/)).toBeNull();
});

it('a song with a key, on it or on its chart, or chords that say none: nothing', () => {
  const { container, rerender } = render(<ChordsCheck draft={draft({ key: 'G' })} onChange={vi.fn()} />);
  expect(container.textContent).toBe('');
  rerender(<ChordsCheck draft={draft({ lyrics: '[G]la [C]la' })} onChange={vi.fn()} />);
  expect(container.textContent).toBe('');
  rerender(<ChordsCheck draft={draft({ chart: { key: 'G', sections: [{ bars: [{ chords: ['G'] }, { chords: ['D'] }, { chords: ['Em'] }, { chords: ['C'] }] }] } as unknown as SongDraft['chart'] })} onChange={vi.fn()} />);
  expect(screen.queryByText(/Sounds like/)).toBeNull();
});

it('an admin’s answer to a suggestion can’t carry a key: not offered there; a member’s own can', () => {
  const as = (details?: unknown) => (
    <SuggestingProvider value={{ details } as unknown as Suggesting}>
      <ChordsCheck draft={draft()} onChange={vi.fn()} />
    </SuggestingProvider>
  );
  const { rerender } = render(as());
  expect(screen.queryByText(/Sounds like/)).toBeNull();
  rerender(as({}));
  expect(screen.getByText(/Sounds like G/)).toBeTruthy();
});

it('chords in another key: it can be closed, and stays closed when the song is opened again', () => {
  const one = draft({ title: 'Bridge Lights', key: 'G', lyrics: '[A]Lights [E]on the [F#m]bridge [D]tonight' });
  render(<ChordsCheck draft={one} onChange={vi.fn()} />);
  expect(screen.getByText('The chords on the words sound in A, the song is in G.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
  expect(screen.queryByText(/sound in/)).toBeNull();
  cleanup();
  render(<ChordsCheck draft={one} onChange={vi.fn()} />);
  expect(screen.queryByText(/sound in/)).toBeNull();
  expect(localStorage.getItem('bw-chords-as-written')).not.toContain('Bridge');
  // Another key is another question.
  cleanup();
  render(<ChordsCheck draft={{ ...one, key: 'F' } as SongDraft} onChange={vi.fn()} />);
  expect(screen.getByText('The chords on the words sound in A, the song is in F.')).toBeTruthy();
});
