// Walk D8: a message never lies on what is about to be tapped (the chord picker, the editor's tabs, the
// song picker, Add song): each tells the app where it is, as other bottom bars do (useToastClear).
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

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import type { Song } from '@/lib/services/songs';
import { SongEditorPage } from '../SongEditorPage';
import { AddSongSheet } from '../../QuickAddSong';
import { SongPicker } from '../../../ui/SongPicker';

const chart = { v: 1, source: 'ireal', title: 'Harbor Lights', key: 'G', time: '4/4', sections: [{ label: 'A', bars: [{ chords: ['G'] }, { chords: ['Am7', 'D'] }] }] };
const open = (over: object = {}) =>
  render(<SongEditorPage song={{ id: 's1', band_id: 'band-1', title: 'Harbor Lights', key: 'G', bpm: 88, time_signature: '4/4', lyrics: null, chord_chart: chart, band_marks: null, updated_at: 't1', ...over } as unknown as Song} pane={false} step="structure" stepRev={0} onDone={vi.fn()} onSaved={vi.fn()} onSetStatus={vi.fn()} liveV2={false} />);
const space = () => document.documentElement.style.getPropertyValue('--bw-answer-bar-h');
beforeEach(() => {
  localStorage.clear();
  // The words laid out: ten pixels a letter.
  Range.prototype.getClientRects = function () {
    const [left, right] = [this.startOffset * 10, this.endOffset * 10];
    return [{ left, right, top: 0, bottom: 20, width: right - left, height: 20 }] as unknown as DOMRectList;
  };
  // Everything on screen is 60 px tall, at the foot of the window.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ top: window.innerHeight - 60, bottom: window.innerHeight, left: 0, right: 300, width: 300, height: 60, x: 0, y: 0, toJSON: () => ({}) }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('the editor: its bottom tabs, and the chord picker that takes their place', () => {
  open({ lyrics: '# Verse 1\n[G]Paper boats', chord_chart: null });
  expect(space()).toBe('60px');
  fireEvent.click(screen.getByRole('tab', { name: 'Lyrics & chords' }));
  fireEvent.click(document.querySelector('[data-chord="1:0:0"]')!);
  expect(document.querySelector('[data-editor-foot="picker"]')).toBeTruthy();
  expect(space()).toBe('60px');
});

it('the song picker, before anything is ticked', () => {
  render(<SongPicker isOpen onClose={() => {}} onSelect={() => {}} multiSelect onSelectMultiple={() => {}} />);
  expect(space()).toBe('60px');
});

it('Add song: its bar', () => {
  render(<AddSongSheet open onClose={() => {}} bandId="band-1" isAdmin initialTitle="Paper boats" onSaved={() => {}} />);
  expect(space()).toBe('60px');
});
