// The walk on a foldable: turned to two columns, the Track page stays open.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

type Row = Record<string, any>;
const db = vi.hoisted(() => ({ row: null as Row | null, writes: [] as Row[], net: 'ok' as 'ok' | 'down', before: null as null | (() => void) }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const eqs: [string, unknown][] = [];
    let fields: Row | null = null;
    const run = async () => {
      if (db.net === 'down') return { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } };
      if (table !== 'songs') return { data: [], error: null };
      if (!fields) return { data: db.row ? { ...db.row } : null, error: null };
      const go = db.before;
      db.before = null;
      go?.();
      if (!db.row || eqs.some(([k, v]) => (db.row![k] ?? null) !== v)) return { data: [], error: null };
      db.writes.push(fields);
      db.row = { ...db.row, ...fields, updated_at: `t${db.writes.length + 1}` };
      return { data: [{ ...db.row }], error: null };
    };
    const chain: any = new Proxy({}, {
      get: (_, k: string) => {
        if (k === 'then') return (yes: any, no: any) => run().then(yes, no);
        if (k === 'maybeSingle' || k === 'single') return run;
        if (k === 'update') return (f: Row) => ((fields = f), chain);
        if (k === 'eq' || k === 'is') return (c: string, v: unknown) => (eqs.push([c, v]), chain);
        return () => chain;
      },
    });
    return chain;
  };
  return {
    isDemoMode: false,
    supabase: { from, rpc: async () => ({ data: null, error: null }), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } },
    getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
  };
});
const band = vi.hoisted(() => ({
  selectedBand: { id: 'band-1', name: 'Velvet Static', members: [{ user_id: 'marta', is_active: true, stage_name: null, profile: { full_name: 'Marta C.' } }] },
  isAdmin: true,
}));
vi.mock('@/lib/BandContext', async () => ({ default: (await import('react')).createContext(undefined), useBand: () => band, useOptionalBand: () => band }));
const layout = vi.hoisted(() => ({ wide: false }));
vi.mock('@/lib/deviceRegions', async (orig) => ({ ...(await orig<object>()), useRailLayout: () => ({ wide: layout.wide, twoPane: layout.wide }) }));
vi.mock('@/lib/track/deck', () => ({ Deck: class { constructor() { return new Proxy(this, { get: (_, k) => (k === 'then' ? undefined : () => 0) }); } } }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn(), notifySongUpdated: vi.fn() }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<object>()), getBandGenres: vi.fn(async () => [{ genre: 'Soul' }]) }));
vi.mock('@/lib/services/songFiles', async (orig) => ({ ...(await orig<object>()), removeSongFiles: vi.fn(async () => ({ error: null })) }));
vi.mock('@/lib/services/lineTimings', async (orig) => ({ ...(await orig<object>()), loadLineSync: vi.fn(async () => ({ source: null })) }));
const toast = vi.hoisted(() => vi.fn((..._: unknown[]) => 'kept-note'));
vi.mock('@/lib/appToast', async (orig) => ({ ...(await orig<object>()), showAppToast: toast }));

import { SongEditorPage } from '../SongEditorPage';
import { BROKEN_CHARTS } from '@/lib/__fixtures__/brokenCharts';
import { resetMoreTools } from '../EditorScreen';
import type { Song } from '@/lib/services/songs';
import type { SongStep } from '@/lib/songEdit';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';

const setOnline = (on: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });
const chart = { v: 1, source: 'ireal', title: 'Brooklyn Nights', key: 'G', time: '4/4', sections: [{ name: 'A', bars: [{ chords: ['G'] }, { chords: ['Em7', 'D'] }] }] };
const SONG: Row = {
  id: 'song-1', band_id: 'band-1', title: 'Brooklyn Nights', artist: 'Velvet Static', key: 'Bb', bpm: 96, time_signature: '4/4', count_in_bars: 1, pickup_beats: 0,
  duration_seconds: 214, status: 'ready', priority: 'normal', lyrics: '# Verse 1\n[Bb]Lights on the [F]bridge', notes: 'Watch the ending\nChords: https://tabs.example.com/brooklyn',
  genre: 'Soul', audio_url: null, chart_url: null, youtube_url: null, spotify_id: null, chord_chart: null, line_timing: null, updated_at: 't1',
};
const onDone = vi.fn();
const element = (liveV2: boolean) => <SongEditorPage song={{ ...db.row } as unknown as Song} pane={false} step="tempo" stepRev={0} onDone={onDone} onSaved={onSaved} onSetStatus={onSetStatus} liveV2={liveV2} />;
const onSaved = vi.fn();
const onSetStatus = vi.fn(async () => true);
const open = (over: Row = {}, step: SongStep | null = null, liveV2 = false) => {
  db.row = { ...SONG, ...over };
  return render(<SongEditorPage song={{ ...db.row } as unknown as Song} pane={false} step={step} stepRev={0} onDone={onDone} onSaved={onSaved} onSetStatus={onSetStatus} liveV2={liveV2} />);
};
const save = () => screen.getByRole('button', { name: 'Save' });
const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
beforeEach(() => {
  localStorage.clear();
  resetMoreTools();
  Object.assign(db, { row: null, writes: [], net: 'ok', before: null });
  layout.wide = false;
  vi.stubGlobal('AudioBuffer', class { length: number; sampleRate: number; numberOfChannels = 1; duration: number; data: Float32Array; constructor(o: { length: number; sampleRate: number }) { this.length = o.length; this.sampleRate = o.sampleRate; this.duration = o.length / o.sampleRate; this.data = new Float32Array(o.length); } getChannelData() { return this.data; } });
});
afterEach(cleanup);

it('turned from one column to two, the Track page is still there', async () => {
  const view = open({ audio_url: null }, 'tempo', true);
  await act(async () => {
    fireEvent.click(await screen.findByRole('button', { name: /^(Make the words follow|Count the song in bars)/ }));
  });
  expect(await screen.findByRole('button', { name: 'Back to the song' })).toBeTruthy();
  layout.wide = true;
  await act(async () => {
    view.rerender(element(true));
  });
  expect(screen.queryByRole('button', { name: 'Back to the song' })).not.toBeNull();
});
