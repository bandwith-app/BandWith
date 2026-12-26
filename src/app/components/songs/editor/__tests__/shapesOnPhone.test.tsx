// A chord's shape, drawn on a phone: from the chord itself (the tools over the page are for wide screens).
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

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

const chart = { v: 1, source: 'ireal', title: 'Harbor Lights', key: 'G', time: '4/4', sections: [{ label: 'A', bars: [{ chords: ['G'] }, { chords: ['Am7', 'D'] }] }] };
const open = (over: object = {}) =>
  render(<SongEditorPage song={{ id: 's1', band_id: 'band-1', title: 'Harbor Lights', key: 'G', bpm: 88, time_signature: '4/4', lyrics: null, chord_chart: chart, band_marks: null, updated_at: 't1', ...over } as unknown as Song} pane={false} step="structure" stepRev={0} onDone={vi.fn()} onSaved={vi.fn()} onSetStatus={vi.fn()} liveV2={false} />);
const bar = (at: string) => fireEvent.click(document.querySelector(`[data-cell="${at}"]`)!);
const way = (chord: string) => document.querySelector<HTMLElement>(`[data-draw-shape="${chord}"]`)!;
const save = () => screen.getByRole('button', { name: 'Save' });
const still = () => [save().getAttribute('aria-disabled'), (save() as HTMLButtonElement).disabled];
const sheet = () => within(screen.getByRole('dialog', { name: /G/ }));

beforeEach(() => {
  localStorage.clear();
  // The words laid out: ten pixels a letter.
  Range.prototype.getClientRects = function () {
    const [left, right] = [this.startOffset * 10, this.endOffset * 10];
    return [{ left, right, top: 0, bottom: 20, width: right - left, height: 20 }] as unknown as DOMRectList;
  };
});
afterEach(() => {
  cleanup();
  delete (Range.prototype as Partial<Range>).getClientRects;
});

it('from a bar’s chord: the shape it has is there, its strings open at once, and the new one is one change, with one Undo', () => {
  open();
  const at = still();
  bar('0:0');
  expect(way('G')).toHaveTextContent('Draw its shape');
  expect(way('G').querySelector('[data-shape="320003"]')).toBeTruthy();
  fireEvent.click(way('G'));
  fireEvent.click(sheet().getByRole('button', { name: 'Fret 3, string 2' }));
  fireEvent.click(sheet().getByRole('button', { name: 'Use this' }));
  expect(document.querySelector('[data-chord-card="G"] [data-shape="320033"]')).toBeTruthy();
  expect(still()).not.toEqual(at);
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(document.querySelector('[data-chord-card="G"] [data-shape="320003"]')).toBeTruthy();
  expect(still()).toEqual(at);
  fireEvent.click(screen.getByRole('button', { name: 'Back to the chart' }));
  bar('0:1');
  expect([way('Am7'), way('D')].every(Boolean)).toBe(true);
});

it('looked at and left as it was: nothing to save, nothing to undo', () => {
  open();
  const at = still();
  bar('0:0');
  fireEvent.click(way('G'));
  fireEvent.click(sheet().getByRole('button', { name: 'Use this' }));
  expect(still()).toEqual(at);
  expect(screen.getByRole('button', { name: 'Undo' })).toHaveAttribute('aria-disabled', 'true');
});

it('a chord only the chart has is there too, when the words have others', () => {
  open({ lyrics: '# Verse 1\n[C]Paper [F]boats' });
  bar('0:1');
  fireEvent.click(way('Am7'));
  expect(document.querySelector('[data-chord-card="Am7"]')).toBeTruthy();
});

it('from a chord over the words', () => {
  open({ lyrics: '# Verse 1\n[G]Paper boats', chord_chart: null });
  fireEvent.click(screen.getByRole('tab', { name: 'Lyrics & chords' }));
  fireEvent.click(document.querySelector('[data-chord="1:0:0"]')!);
  fireEvent.click(way('G'));
  expect(sheet().getByRole('button', { name: 'Use this' })).toBeTruthy();
});

it('on a phone held sideways it is beside the chords, so the tools are no taller', () => {
  const was = window.matchMedia;
  window.matchMedia = ((q: string) => ({ matches: /max-height/.test(q), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })) as unknown as typeof window.matchMedia;
  try {
    open({ lyrics: '# Verse 1\n[G]Paper boats' });
    const beside = (chord: string, row: string) => within(way(chord).closest<HTMLElement>('[data-chord-row]')!).getByRole('group', { name: row });
    bar('0:1');
    expect(beside('Am7', 'Chord of the bar')).toBeTruthy();
    expect(way('D')).toHaveAccessibleName('Draw D by hand');
    fireEvent.click(screen.getByRole('tab', { name: 'Lyrics & chords' }));
    fireEvent.click(document.querySelector('[data-chord="1:0:0"]')!);
    expect(beside('G', 'Chords of the song')).toBeTruthy();
    expect(way('G')).toHaveTextContent('Draw its shape');
    fireEvent.click(way('G'));
    expect(sheet().getByRole('button', { name: 'Use this' })).toBeTruthy();
  } finally {
    window.matchMedia = was;
  }
});

/** What song-editing.css goes by with the largest text on a phone held sideways (seen in e2e/specs/b3-song-editor.spec.ts). */
it('every tool has the row with its Done marked, so it can stay in reach while the rest scrolls', () => {
  open({ lyrics: '# Verse 1\n[G]Paper boats' });
  const root = screen.getByTestId('song-editor');
  const done = () => within(document.querySelector<HTMLElement>('[data-editor-foot="picker"]')!).getByRole('button', { name: 'Done' });
  expect(root).not.toHaveAttribute('data-tools-open');
  bar('0:1');
  expect(root).toHaveAttribute('data-tools-open');
  for (const tool of ['Chords', 'Signs', 'Phrase', 'Repeats', 'Bar']) {
    fireEvent.click(within(screen.getByRole('group', { name: 'What to change' })).getByRole('button', { name: tool }));
    // The tall ones scroll in themselves at every text size.
    expect(root.hasAttribute('data-tools-tall'), tool).toBe(tool === 'Signs' || tool === 'Phrase');
    expect(done().closest('[data-done-row]'), tool).toBeTruthy();
  }
  fireEvent.click(screen.getAllByRole('button', { name: /^Whole section/ })[0]);
  expect(document.querySelector('[data-bars-pad="section"]')).toBeTruthy();
  expect(done().closest('[data-done-row]'), 'a section').toBeTruthy();
  fireEvent.click(done());
  fireEvent.click(screen.getByRole('tab', { name: 'Lyrics & chords' }));
  expect(root).not.toHaveAttribute('data-tools-open');
  expect(document.querySelector('[data-find-paste]')).toBeTruthy();
  fireEvent.click(document.querySelector('[data-chord="1:0:0"]')!);
  expect(done().closest('[data-done-row]'), 'a word').toBeTruthy();
  fireEvent.click(within(screen.getByRole('group', { name: 'What to change' })).getByRole('button', { name: 'Signs' }));
  expect(done().closest('[data-done-row]'), 'a word’s signs').toBeTruthy();
  // Drawn as its check there: the word is still its name.
  expect(save().querySelector('[data-save-word]')).toHaveTextContent('Save');
});

it('the sheet names the chord as it is written: a minor one is not in capitals', () => {
  open({ lyrics: '# Verse 1\n[Em]Paper [F]boats' });
  bar('0:1');
  fireEvent.click(way('Am7'));
  const title = screen.getByRole('dialog', { name: /Am7/ }).querySelector('h2')!;
  expect(title).toHaveTextContent('Am7');
  expect(title.querySelector('.normal-case')).toHaveTextContent('Am7');
});
