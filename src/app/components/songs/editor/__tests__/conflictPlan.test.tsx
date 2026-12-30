// A bandmate saved meanwhile while a file and its Track plan were waiting here: the upload made for the
// failed save is removed, so no plan may go on naming it. The real editor, save and offline queue.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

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
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn(), notifySongUpdated: vi.fn() }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<object>()), getBandGenres: vi.fn(async () => [{ genre: 'Soul' }]) }));
vi.mock('@/lib/services/songFiles', async (orig) => ({ ...(await orig<object>()), uploadSongFile: files.upload, removeSongFiles: files.remove }));
const files = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn(async (_refs: string[]) => ({ error: null })) }));
// The Track box is the real one; only what needs a sound card is stood in for.
const SOUND = vi.hoisted(() => ({ ms: 200000, click: null }));
vi.mock('@/lib/track/sound', async (orig) => ({ ...(await orig<object>()), useTrackSound: (slot: unknown) => (slot ? SOUND : undefined) }));
vi.mock('@/lib/track/grid', async (orig) => ({ ...(await orig<object>()), findGrid: vi.fn(async () => ({ bpm: 96, segments: [{ at: 500, bpm: 96 }], bar1: 500, from: 'audio' })), heardOf: () => null }));
vi.mock('../../track/TrackScreen', () => ({ TrackScreen: () => null }));
vi.mock('@/lib/services/lineTimings', async (orig) => ({ ...(await orig<object>()), loadLineSync: vi.fn(async () => ({ source: null })) }));
const toast = vi.hoisted(() => vi.fn((..._: unknown[]) => 'kept-note'));
vi.mock('@/lib/appToast', async (orig) => ({ ...(await orig<object>()), showAppToast: toast }));

import { SongEditorPage } from '../SongEditorPage';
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
const onSaved = vi.fn();
const onSetStatus = vi.fn(async () => true);
const open = (over: Row = {}, step: SongStep | null = null, liveV2 = false) => {
  db.row = { ...SONG, ...over };
  return render(<SongEditorPage song={{ ...db.row } as unknown as Song} pane={false} step={step} stepRev={0} onDone={onDone} onSaved={onSaved} onSetStatus={onSetStatus} liveV2={liveV2} />);
};
const save = () => screen.getByRole('button', { name: 'Save' });
const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const pressSave = async () => {
  await act(async () => {
    fireEvent.click(save());
  });
};
const queued = () => JSON.parse(localStorage.getItem('bw:offline_queue:me') || '[]') as { type: string; payload: any }[];

beforeEach(() => {
  localStorage.clear();
  resetMoreTools();
  Object.assign(db, { row: null, writes: [], net: 'ok', before: null });
  for (const f of [onDone, onSaved, onSetStatus, toast]) f.mockClear();
  setOnline(true);
  setOfflineQueueUser('me');
});
afterEach(() => {
  cleanup();
  setOnline(true);
});


const ref = (n: number) => `sb://song-files/band-1/u${n}-take.m4a`;
const theirFile = 'sb://song-files/band-1/marta-take.m4a';
const theirPlan = (file: string) => ({ v: 1, file, bpm: 120, segments: [{ at: 0, bpm: 120 }], bar1: 0, from: 'hand', sections: [{ name: 'Theirs', bars: 8, lines: [] }], key: '', track: 1, click: 1, ok: { grid: true, sections: false, lyrics: false } });
const giveFile = async (name = 'take.m4a') => {
  await act(async () => {
    fireEvent.change(document.querySelector('[data-files-input]') as HTMLInputElement, { target: { files: [new File([name], name, { type: 'audio/mp4' })] } });
  });
};
const follow = () => screen.getByRole('button', { name: /^Make the words follow/ });
/** A file picked, its plan made on the Track page, and an artist typed. */
const prepare = async (slot: 'audio' | 'track') => {
  open({ backing_track: false }, 'timing');
  if (slot === 'track') fireEvent.click(screen.getByRole('button', { name: /^Add a backing track/ }));
  await giveFile();
  await waitFor(() => follow());
  await act(async () => {
    fireEvent.click(follow());
  });
  await waitFor(() => expect(follow().textContent).toMatch(/Still to check|Ready|check the tempo/));
  tab('Details');
  type('Artist', 'June Calloway');
};
const bandmate = (more: Row) => () => (db.row = { ...db.row, updated_at: `marta-${++marta}`, updated_by: 'marta', ...more });
let marta = 0;
const answer = async (name: string) => {
  const button = await screen.findByRole('button', { name });
  await act(async () => {
    fireEvent.click(button);
  });
};
const removed = () => files.remove.mock.calls.flatMap((c) => c[0]);
/** Nothing written or waiting names an upload that was taken back, or a file only this phone has. */
const noDeadFile = () => {
  const kept = JSON.stringify([db.row, db.writes, queued()]);
  for (const gone of removed()) expect(kept).not.toContain(gone);
  expect(kept).not.toContain('file:');
};

beforeEach(() => {
  localStorage.clear();
  resetMoreTools();
  Object.assign(db, { row: null, writes: [], net: 'ok', before: null });
  for (const f of [onDone, onSaved, onSetStatus, toast, files.remove]) f.mockClear();
  let n = 0;
  files.upload.mockReset().mockImplementation(async () => ({ ref: ref(++n), kind: 'audio', error: null }));
  setOnline(true);
  setOfflineQueueUser('me');
});
afterEach(() => {
  cleanup();
  setOnline(true);
});

describe.each(['audio', 'track'] as const)('a conflict with a picked file (%s) and its Track plan', (slot) => {
  it.each(['Use mine', 'Use Marta C.’s'])('they changed the artist, %s: the plan is of the file uploaded again', async (how) => {
    await prepare(slot);
    db.before = bandmate({ artist: 'The Night Ferry' });
    await pressSave();
    await answer(how);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(db.row!.track_plan.file).toBe(ref(2));
    noDeadFile();
  });

  it('two conflicts in a row: the plan is of the last upload', async () => {
    await prepare(slot);
    db.before = bandmate({ artist: 'The Night Ferry' });
    await pressSave();
    await screen.findByRole('button', { name: 'Use mine' });
    db.before = bandmate({ artist: 'Harbor Lights' });
    await answer('Use mine');
    await answer('Use mine');
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(files.upload).toHaveBeenCalledTimes(3);
    expect(db.row!.track_plan.file).toBe(ref(3));
    noDeadFile();
  });

  it('Save again with no connection, without the file: no plan of it is kept', async () => {
    await prepare(slot);
    db.before = bandmate({ artist: 'The Night Ferry' });
    await pressSave();
    await screen.findByRole('button', { name: 'Use mine' });
    setOnline(false);
    db.net = 'down';
    await answer('Use mine');
    const without = await screen.findByRole('button', { name: /^Save without the/ });
    await act(async () => {
      fireEvent.click(without);
    });
    await waitFor(() => expect(queued().length).toBe(1));
    expect(JSON.stringify(queued())).toContain('June Calloway');
    noDeadFile();
  });
});

describe('their file is in the same place', () => {
  const they = (more: Row = {}) => bandmate({ audio_url: theirFile, ...more });

  it('Use theirs: their recording, and no plan of mine that is gone', async () => {
    await prepare('audio');
    db.before = they();
    await pressSave();
    await answer('Use Marta C.’s');
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(db.row!.audio_url).toBe(theirFile);
    expect(db.row!.track_plan ?? null).toBeNull();
    noDeadFile();
  });

  it('Use theirs, with their plan: theirs stays as it was', async () => {
    await prepare('audio');
    db.before = they({ track_plan: theirPlan(theirFile) });
    await pressSave();
    await answer('Use Marta C.’s');
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(db.row!.track_plan).toEqual(theirPlan(theirFile));
    noDeadFile();
  });

  it.each([['no plan of theirs', {}], ['a plan of theirs', { track_plan: theirPlan(theirFile) }]] as [string, Row][])('Use mine, %s: my file and my plan', async (_n, more) => {
    await prepare('audio');
    db.before = they(more);
    await pressSave();
    await answer('Use mine');
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(db.row!.audio_url).toBe(ref(2));
    expect(db.row!.track_plan.file).toBe(ref(2));
    noDeadFile();
  });
});

it('mixed: Keep both notes, my file and its plan go up together', async () => {
  await prepare('audio');
  fireEvent.change(screen.getByRole('textbox', { name: 'Band note' }), { target: { value: 'Count it in' } });
  db.before = bandmate({ notes: 'Start on the bass' });
  await pressSave();
  await answer('Keep both');
  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(db.row!.track_plan.file).toBe(ref(2));
  noDeadFile();
});

it('mixed: they added a backing track beside my recording, which keeps its plan', async () => {
  await prepare('audio');
  db.before = bandmate({ artist: 'The Night Ferry', audio_url: theirFile, backing_track: true });
  await pressSave();
  await answer('Use mine');
  await waitFor(() => expect(onDone).toHaveBeenCalled());
  noDeadFile();
});

it('a backing track saved in the very instant it shows is the one the band plays', async () => {
  await prepare('audio');
  tab('Details');
  fireEvent.click(screen.getByRole('button', { name: /^Add a backing track/ }));
  const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const was = env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT = false;
  let pressed = false;
  const seen = new MutationObserver(() => {
    if (pressed || !document.body.textContent?.includes('minus.m4a')) return;
    pressed = true;
    save().click();
  });
  seen.observe(document.body, { childList: true, subtree: true, characterData: true });
  try {
    const file = new File(['minus.m4a'], 'minus.m4a', { type: 'audio/mp4' });
    fireEvent.change(document.querySelector('[data-files-input]') as HTMLInputElement, { target: { files: [file] } });
    await vi.waitFor(() => expect(onDone).toHaveBeenCalled(), { timeout: 5000 });
  } finally {
    seen.disconnect();
    env.IS_REACT_ACT_ENVIRONMENT = was;
  }
  expect(db.row!.backing_track).toBe(true);
});

it('a backing track picked after the plan was made on the recording: no plan names this phone’s file', async () => {
  await prepare('audio');
  tab('Details');
  fireEvent.click(screen.getByRole('button', { name: /^Add a backing track/ }));
  await giveFile('minus.m4a');
  await screen.findByText('minus.m4a');
  // Played over from the next moment on: on a busy machine Save could come before it.
  await waitFor(() => expect(screen.getByRole('switch', { name: 'Play over it' }).getAttribute('aria-checked')).toBe('true'));
  await pressSave();
  await waitFor(() => expect(onDone).toHaveBeenCalled());
  // The plan stays the recording's, now where the recording is.
  expect(db.row!.audio_url).not.toBe(db.row!.track_plan.file);
  expect([ref(1), ref(2)]).toContain(db.row!.track_plan.file);
  expect(files.upload).toHaveBeenCalledTimes(2);
  noDeadFile();
});

it('the recording taken off again before Save: the song keeps the plan it had, and no name only this phone knows', async () => {
  await prepare('audio');
  tab('Details');
  fireEvent.click(screen.getByRole('button', { name: 'Remove the recording' }));
  await pressSave();
  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(db.row!.artist).toBe('June Calloway');
  expect(db.row!.track_plan ?? null).toBeNull();
  noDeadFile();
});
