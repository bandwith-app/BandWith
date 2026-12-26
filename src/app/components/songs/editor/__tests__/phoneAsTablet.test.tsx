// What a tablet can do in the editor, a phone can too (12-26: no device with less): the colors of the
// words, of the chords and of the styles, how the song reads, the chord shapes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy({}, { get: (_, k: string) => (k === 'then' ? (yes: any) => Promise.resolve({ data: [], error: null }).then(yes) : k === 'maybeSingle' || k === 'single' ? async () => ({ data: null, error: null }) : () => chain) });
  return {
    isDemoMode: false,
    supabase: { from: () => chain, rpc: async () => ({ data: null, error: null }), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } },
    getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
  };
});
const band = vi.hoisted(() => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: [] }, isAdmin: true }));
vi.mock('@/lib/BandContext', async () => ({ default: (await import('react')).createContext(undefined), useBand: () => band, useOptionalBand: () => band }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));

import type { Song } from '@/lib/services/songs';
import { SongEditorPage } from '../SongEditorPage';

const WORDS = '# Verse 1\n[G]Paper lamps on [D]Canal\n[G]Slow, conductor, slow';
const chart = { v: 1, source: 'manual', title: 'Paper Lamps', key: 'G', time: '4/4', sections: [{ name: 'Verse 1', bars: [{ chords: ['G'] }, { chords: ['D'] }] }] };
const open = (over: object = {}, step: 'words' | 'structure' = 'words') =>
  render(<SongEditorPage song={{ id: 's1', band_id: 'band-1', title: 'Paper Lamps', key: 'G', bpm: 96, time_signature: '4/4', lyrics: WORDS, chord_chart: null, band_marks: null, status: 'ready', updated_at: 't1', ...over } as unknown as Song} pane={false} step={step} stepRev={0} onDone={vi.fn()} onSaved={vi.fn()} onSetStatus={vi.fn(async () => true)} liveV2={false} />);
const box = () => screen.getByRole('textbox', { name: 'Lyrics' }) as HTMLTextAreaElement;
const select = (what: string) => {
  const i = box().value.indexOf(what);
  act(() => box().focus());
  act(() => box().setSelectionRange(i, i + what.length));
  fireEvent(document, new Event('selectionchange'));
};
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const row = (name: string) => within(screen.getByRole('group', { name }));
const inked = () => [...document.querySelectorAll('.bw-words-drawn .bw-ink')].map((e) => e.textContent);
const preview = () => screen.queryByRole('complementary', { name: 'Preview' });

beforeEach(() => {
  localStorage.clear();
  Range.prototype.getClientRects = function () {
    const [left, right] = [this.startOffset * 10, this.endOffset * 10];
    return [{ left, right, top: 0, bottom: 20, width: right - left, height: 20 }] as unknown as DOMRectList;
  };
});
afterEach(() => {
  cleanup();
  delete (Range.prototype as Partial<Range>).getClientRects;
});

describe('colors on a phone', () => {
  it('words selected: the styles first, the same colors one tap away in their place; both stay for the next words', () => {
    open();
    select('lamps on');
    expect(screen.getByRole('group', { name: 'Styles' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Color of the words' })).toBeNull();
    press('Color of the words');
    expect(screen.queryByRole('group', { name: 'Styles' })).toBeNull();
    expect(row('Color of the words').getAllByRole('button').map((b) => b.getAttribute('data-ink'))).toEqual(['none', 'blue', 'teal', 'green', 'violet', 'wine', 'olive', 'grey']);
    fireEvent.click(row('Color of the words').getByRole('button', { name: 'Blue' }));
    expect(inked()).toEqual(['lamps', 'on']);
    select('Canal');
    fireEvent.click(row('Color of the words').getByRole('button', { name: 'Wine' }));
    expect(inked()).toEqual(['lamps', 'on', 'Canal']);
    expect(screen.getByRole('button', { name: 'Color of the words' })).toHaveAttribute('aria-expanded', 'true');
    press('Color of the words');
    expect(screen.getByRole('group', { name: 'Styles' })).toBeInTheDocument();
    // Undo takes back one color, as any change.
    press('Undo');
    expect(inked()).toEqual(['lamps', 'on']);
  });

  it('nothing selected: no colors in the way', () => {
    open();
    act(() => box().focus());
    expect(screen.queryByRole('button', { name: 'Color of the words' })).toBeNull();
  });

  it('a chord picked: its color, or all of them; then back to the chords', () => {
    open();
    fireEvent.click(document.querySelector('[data-chord="1:0:0"]')!);
    press('Color of the chord');
    fireEvent.click(row('Color of this chord').getByRole('button', { name: 'Wine' }));
    expect(row('Color of this chord').getByRole('button', { name: 'Wine' })).toHaveAttribute('aria-pressed', 'true');
    // Another chord: its own color, without starting again.
    fireEvent.click(document.querySelector('[data-chord="1:3:0"]')!);
    expect(row('Color of this chord').getByRole('button', { name: 'No color' })).toHaveAttribute('aria-pressed', 'true');
    press('All the chords');
    fireEvent.click(row('Color of all the chords').getByRole('button', { name: 'Olive' }));
    expect(screen.getByTestId('song-editor')).toHaveAttribute('data-inked');
    press('Done');
    expect(screen.getByRole('textbox', { name: 'New chord' })).toBeInTheDocument();
  });

  it('a style’s color is with its name', () => {
    open();
    select('lamps');
    press('Name the styles');
    expect(screen.getByRole('group', { name: 'Color of Backing' })).toBeInTheDocument();
  });
});

describe('how it reads, on a phone', () => {
  it('from the words, in their place; back to them with the button, or one step back', () => {
    open();
    press('Preview');
    expect(preview()).toHaveAttribute('data-preview-page', 'chords');
    expect(screen.getByTestId('song-editor')).toHaveAttribute('data-preview', 'over');
    press('Back to the words');
    expect(preview()).toBeNull();
    press('Preview');
    press('Close the editor');
    expect(preview()).toBeNull();
    expect(box()).toBeInTheDocument();
  });

  it('from the chart it shows the bars, until who reads is chosen', () => {
    open({ chord_chart: chart }, 'structure');
    press('Preview');
    expect(preview()).toHaveAttribute('data-preview-page', 'structure');
    fireEvent.click(row('Who reads it').getByRole('button', { name: 'Singer' }));
    expect(preview()).toHaveAttribute('data-preview-page', 'lyrics');
    press('Back to the chart');
    press('Preview');
    expect(preview()).toHaveAttribute('data-preview-page', 'lyrics');
  });

  it('an empty song has nothing to show yet', () => {
    open({ lyrics: '' });
    expect(screen.queryByRole('button', { name: 'Preview' })).toBeNull();
  });
});

it('the chord shapes of the song open from the words and from the chart, all together', () => {
  open({ chord_chart: chart }, 'structure');
  press('Shapes');
  expect([...document.querySelectorAll('[data-chord-card]')].map((e) => e.getAttribute('data-chord-card'))).toEqual(['G', 'D']);
  press('Back to the chart');
  fireEvent.click(screen.getByRole('tab', { name: 'Lyrics & chords' }));
  press('Shapes');
  press('Back to the words');
  expect(box()).toBeInTheDocument();
});

it('the phone is not sent to a bigger screen', () => {
  open();
  fireEvent.click(screen.getByRole('tab', { name: 'Details' }));
  expect(screen.getByRole('button', { name: /More tools/ })).not.toHaveTextContent(/tablet|computer/);
});
