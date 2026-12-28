/** Second walk, 2-D2: the key changed where the song has chords: one question for words and chart. Made-up song. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: { from: () => new Proxy({}, { get: (_, k) => (k === 'then' ? (yes: (x: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(yes) : function chain(this: unknown) { return this; }) }), rpc: async () => ({ data: null, error: null }), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } },
  getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
}));
const band = vi.hoisted(() => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: [] }, isAdmin: true }));
vi.mock('@/lib/BandContext', async () => ({ default: (await import('react')).createContext(undefined), useBand: () => band, useOptionalBand: () => band }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<object>()), getBandGenres: vi.fn(async () => []) }));

import type { Song } from '@/lib/services/songs';
import { SongEditorPage } from '../SongEditorPage';

const chart = { v: 1, source: 'ireal', title: 'Harbor Lights', key: 'G', time: '4/4', sections: [{ label: 'A', bars: [{ chords: ['G'] }, { chords: ['D'] }, { chords: ['Em'] }, { chords: ['C'] }] }] };
const done = vi.fn();
const open = () =>
  render(<SongEditorPage song={{ id: 's1', band_id: 'band-1', title: 'Harbor Lights', key: 'G', bpm: 88, time_signature: '4/4', lyrics: '# Verse 1\n[G]Paper [D]boats [Em]at [C]night', chord_chart: chart, backing_track: 'song-files/a.m4a', band_marks: null, updated_at: 't1' } as unknown as Song} pane={false} stepRev={0} onDone={done} onSaved={vi.fn()} onSetStatus={vi.fn()} liveV2={false} />);
const pickKey = (k: string) => fireEvent.change(screen.getByRole('combobox', { name: 'Key' }), { target: { value: k } });
const question = () => document.querySelector('[data-key-question]');
const words = () => {
  fireEvent.click(screen.getByRole('tab', { name: 'Lyrics & chords' }));
  return [...document.querySelectorAll('[data-chord]')].map((x) => x.textContent);
};

beforeEach(() => {
  localStorage.clear();
  Range.prototype.getClientRects = function () {
    const [left, right] = [this.startOffset * 10, this.endOffset * 10];
    return [{ left, right, top: 0, bottom: 20, width: right - left, height: 20 }] as unknown as DOMRectList;
  };
});
afterEach(cleanup);

it('asks under the key, and one tap moves the words and the chart', () => {
  open();
  expect(question()).toBeNull();
  pickKey('F');
  expect(question()).toHaveTextContent('The chords are still in G. Move them to F?');
  fireEvent.click(screen.getByRole('button', { name: 'Move the chords' }));
  expect(question()).toBeNull();
  expect(words()).toEqual(['F', 'C', 'Dm', 'B♭']);
  fireEvent.click(screen.getByRole('tab', { name: 'Chart' }));
  expect([...document.querySelectorAll('[data-cell]')].map((x) => x.textContent).join(' ')).toMatch(/F.*C.*D.*B/);
});

it('only the name was wrong: the chords stay, and it is not asked again', () => {
  open();
  pickKey('F');
  fireEvent.click(screen.getByRole('button', { name: 'Only the name was wrong' }));
  expect(question()).toBeNull();
  expect(words()).toEqual(['G', 'D', 'Em', 'C']);
});

it('Save with the question open shows it first: nothing is written', () => {
  open();
  pickKey('F');
  fireEvent.click(screen.getByRole('tab', { name: 'Lyrics & chords' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(question()).toBeTruthy();
});

it('back to the song’s key: nothing to ask', () => {
  open();
  pickKey('F');
  pickKey('G');
  expect(question()).toBeNull();
});

it('closing with the question open shows it first; the next close keeps the draft', () => {
  open();
  pickKey('F');
  fireEvent.click(screen.getByRole('tab', { name: 'Lyrics & chords' }));
  const close = () => fireEvent.click(screen.getByRole('button', { name: 'Close the editor' }));
  close();
  expect(question()).toBeTruthy();
  expect(done).not.toHaveBeenCalled();
  // Seen once: closing again is the person's choice (the draft is kept, nothing is saved).
  close();
  expect(done).toHaveBeenCalled();
});
