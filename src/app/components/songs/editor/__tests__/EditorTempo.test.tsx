// "Tempo & track" as one thing (12-26): the tempo found in the recording, heard, where bar 1 is, the changes. All of
// it waits for the song's own Save, over the real draft and the real save.
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

type Row = Record<string, any>;
const db = vi.hoisted(() => ({ row: null as Row | null, writes: [] as Row[] }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    let fields: Row | null = null;
    const run = async () => {
      if (table !== 'songs') return { data: [], error: null };
      if (!fields) return { data: db.row ? { ...db.row } : null, error: null };
      db.writes.push(fields);
      db.row = { ...db.row, ...fields, updated_at: `t${db.writes.length + 1}` };
      return { data: [{ ...db.row }], error: null };
    };
    const chain: any = new Proxy({}, {
      get: (_, k: string) => {
        if (k === 'then') return (yes: any, no: any) => run().then(yes, no);
        if (k === 'maybeSingle' || k === 'single') return run;
        if (k === 'update') return (f: Row) => ((fields = f), chain);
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
const band = { selectedBand: { id: 'band-1', name: 'Velvet Static', members: [] }, isAdmin: true };
vi.mock('@/lib/BandContext', async () => ({ default: (await import('react')).createContext(undefined), useBand: () => band, useOptionalBand: () => band }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn(), notifySongUpdated: vi.fn() }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<object>()), getBandGenres: vi.fn(async () => []) }));
vi.mock('@/lib/services/songFiles', async (orig) => ({ ...(await orig<object>()), removeSongFiles: vi.fn(async () => ({ error: null })) }));
const ear = vi.hoisted(() => ({ found: null as unknown, open: null as null | ((o?: { whole?: boolean }) => Promise<unknown>), asked: [] as unknown[] }));
vi.mock('@/lib/tempoFinder/listen', async (orig) => {
  const real = await orig<typeof import('@/lib/tempoFinder/listen')>();
  return {
    ...real,
    openSound: vi.fn(async (_s: unknown, o?: { whole?: boolean }) => (ear.open ? ear.open(o) : { samples: new Float32Array(22050 * 60).fill(0.3), sampleRate: 22050, buffer: {} })),
    playableUrl: vi.fn(async () => 'https://files.test/take.mp3'),
    findIn: vi.fn(async (_s: unknown, o: { known: unknown }) => (ear.asked.push(o.known), typeof ear.found === 'function' ? ear.found(o.known) : ear.found)),
  };
});
const played = vi.hoisted(() => ({ plans: [] as { clicks: { at: number; bar: boolean }[]; fileAt: number | null; bar1At: number }[], at: 0, stopped: 0 }));
vi.mock('@/lib/songSound', async (orig) => ({
  ...(await orig<object>()),
  playSong: (plan: never) => (played.plans.push(plan), { stop: () => played.stopped++, now: () => played.at }),
}));

import { SongEditorPage } from '../SongEditorPage';
import { resetMoreTools } from '../EditorScreen';
import { SoundError } from '@/lib/tempoFinder/listen';
import { audioKey, firstBarBpm, msForBeats } from '@/lib/tempoMap';
import type { Song } from '@/lib/services/songs';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';

const TAKE = 'sb://song-files/band-1/1-take.mp3';
const SONG: Row = {
  id: 'song-1', band_id: 'band-1', title: 'Last Train to Bay Ridge', artist: 'Velvet Static', key: 'E', bpm: null, time_signature: '4/4', count_in_bars: 1, pickup_beats: 0,
  duration_seconds: 214, status: 'ready', priority: 'normal', lyrics: 'Lights on the bridge\nDown on Canal', notes: null,
  genre: null, audio_url: TAKE, chart_url: null, youtube_url: null, spotify_id: null, chord_chart: null, line_timing: null, updated_at: 't1',
};
const found = { bpm: 118.2, sure: true, others: [], beats: [], segments: [{ at: 0, bpm: 118.2 }], bar1: { ms: 2031.4, sure: false, countIn: 0 } };
const open = async (over: Row = {}) => {
  db.row = { ...SONG, ...over };
  render(<SongEditorPage song={{ ...db.row } as unknown as Song} pane={false} step={null} stepRev={0} onDone={vi.fn()} onSaved={vi.fn()} onSetStatus={vi.fn(async () => true)} liveV2 />);
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: /^Tempo & track/ })));
  return within(screen.getByRole('region', { name: 'Tempo & track' }));
};
const tap = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const save = async () => {
  await tap(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(db.writes).toHaveLength(1), { timeout: 4000 });
  return db.writes[0];
};

// Not there: the recording is read at once, as when the wave is on the screen.
beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', undefined);
  localStorage.clear();
  setOfflineQueueUser('me');
  resetMoreTools();
  Object.assign(db, { row: null, writes: [] });
  Object.assign(ear, { found, open: null, asked: [] });
  Object.assign(played, { plans: [], at: 0, stopped: 0 });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a song that opens slower than it goes', () => {
  const opening = { ...found, bpm: 90, heard: 120, sure: false, others: [135, 45], segments: [{ at: 300, bpm: 90 }, { at: 10_966.7, bpm: 120 }], bar1: { ms: 300, sure: false, countIn: 0 } };
  const beatsOf = (w: Row) => Array.from({ length: 40 }, (_, n) => msForBeats(w.tempo_map.segments, w.first_downbeat_ms, n));
  it('another count is asked for in the finder’s own, and what it hears is kept', async () => {
    const half = { ...opening, bpm: 45, heard: 60, segments: [{ at: 300, bpm: 45 }, { at: 10_966.7, bpm: 60 }] };
    ear.found = (known: { bpm: number | null }) => (known.bpm === 60 ? half : opening);
    const at = await open({ bpm: null });
    await tap(at.getByRole('button', { name: 'Find the tempo' }));
    await tap(at.getByRole('button', { name: 'Use 45 BPM' }));
    expect(ear.asked[ear.asked.length - 1]).toMatchObject({ bpm: 60 });
    const w = await save();
    expect(w.bpm).toBe(45);
    expect(w.tempo_map.segments).toEqual(half.segments);
  });
  it('heard better once it is known: a few BPM off the button, what is heard wins', async () => {
    const wrong = { ...found, bpm: 63, heard: 64, sure: false, others: [94.5, 126], segments: [{ at: 300, bpm: 63 }, { at: 20_000, bpm: 66 }], bar1: { ms: 300, sure: false, countIn: 0 } };
    ear.found = (known: { bpm: number | null }) => (known.bpm === 96 ? { ...found, bpm: 97.8, segments: [{ at: 700, bpm: 97.8 }], bar1: { ms: 700, sure: false, countIn: 0 } } : wrong);
    const at = await open({ bpm: null });
    await tap(at.getByRole('button', { name: 'Find the tempo' }));
    await tap(at.getByRole('button', { name: 'Use 95 BPM' }));
    const w = await save();
    expect([w.bpm, w.first_downbeat_ms, w.tempo_map.segments]).toEqual([98, 700, [{ at: 700, bpm: 97.8 }]]);
  });
  it('not heard that way: the beats there are, counted so, never one flat tempo', async () => {
    ear.found = opening;
    const at = await open({ bpm: null });
    await tap(at.getByRole('button', { name: 'Find the tempo' }));
    await tap(at.getByRole('button', { name: 'Use 45 BPM' }));
    const w = await save();
    expect(w.bpm).toBe(45);
    expect(w.tempo_map.segments).toEqual([{ at: 300, bpm: 45 }, { at: 10_966.7, bpm: 60 }]);
  });
  it('and settles at once: what is written is counted in as its first line says, its beats as heard', async () => {
    const segments = [{ at: 300, bpm: 110 }, { at: 2_481.8, bpm: 116 }];
    ear.found = { ...found, bpm: 116, segments, bar1: { ms: 300, sure: false, countIn: 0 } };
    const at = await open({ bpm: null });
    await tap(at.getByRole('button', { name: 'Find the tempo' }));
    const w = await save();
    expect(w.bpm).toBe(116);
    expect(firstBarBpm({ bpm: w.bpm, tempoMap: w.tempo_map, audio: TAKE, firstDownbeatMs: w.first_downbeat_ms }, { marks: true })).toBe(116);
    beatsOf(w).forEach((ms, n) => expect(Math.abs(ms - msForBeats(segments, 300, n))).toBeLessThan(1));
  });
});

describe('Find the tempo', () => {
  it('a song with none: BPM, bar 1 and the exact tempo in one go, written by Save', async () => {
    const at = await open();
    expect(at.getByText('No tempo yet')).toBeTruthy();
    await tap(at.getByRole('button', { name: 'Find the tempo' }));
    expect(at.getByRole('img', { name: '118 BPM' })).toBeTruthy();
    expect(at.getByText('Steady · 4/4')).toBeTruthy();
    expect(at.getByText('Bar 1 at 0:02.0')).toBeTruthy();
    expect(db.writes).toEqual([]);
    // Bar 1 is heard from here, with the recording and its 1 brought into view.
    const seen = vi.fn();
    Element.prototype.scrollIntoView = seen;
    await tap(within(document.querySelector<HTMLElement>('[data-found]')!).getByRole('button', { name: 'Hear bar 1' }));
    expect(seen).toHaveBeenCalled();
    expect(played.plans).toHaveLength(1);
    expect(at.getByRole('button', { name: 'This is the 1' })).toBeTruthy();
    expect(await save()).toEqual({ bpm: 118, first_downbeat_ms: 2031, tempo_map: { v: 1, audio: audioKey(TAKE), source: 'audio', segments: [{ at: 0, bpm: 118.2 }] } });
  });

  it('what the song has is shown beside it, and kept until someone chooses', async () => {
    const map = { v: 1, audio: audioKey(TAKE), source: 'click', segments: [{ at: 0, bpm: 120 }] };
    const at = await open({ bpm: 120, first_downbeat_ms: 4000, tempo_map: map });
    await tap(at.getByRole('button', { name: 'Find the tempo' }));
    expect(ear.asked).toEqual([{ time: '4/4', bpm: 120 }]);
    expect(at.getByText(/As the song is now · Bar 1 at 0:04/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save' }).getAttribute('aria-disabled')).toBe('true');
    await tap(at.getByRole('button', { name: 'Listen to 118 BPM' }));
    expect(played.plans).toHaveLength(1);
    await tap(at.getByRole('button', { name: 'Keep what the song has' }));
    expect(at.getByRole('img', { name: '120 BPM' })).toBeTruthy();
    await tap(at.getByRole('button', { name: 'Find the tempo' }));
    await tap(at.getByRole('button', { name: 'Use 118 BPM' }));
    expect(await save()).toMatchObject({ bpm: 118, first_downbeat_ms: 2031 });
  });

  it('not sure: at most three to hear, the likely one first; the one picked brings its own beats', async () => {
    ear.found = (known: { bpm: number | null }) => (known.bpm === 88 ? { ...found, bpm: 88, sure: true, segments: [{ at: 0, bpm: 88 }], bar1: { ms: 900, sure: false, countIn: 0 } } : { ...found, bpm: 132, sure: false, others: [88, 66, 264], segments: [{ at: 0, bpm: 132 }] });
    const at = await open();
    await tap(at.getByRole('button', { name: 'Find the tempo' }));
    expect(at.getAllByRole('button', { name: /^Use \d+ BPM/ }).map((b) => b.getAttribute('aria-label'))).toEqual(['Use 132 BPM', 'Use 88 BPM', 'Use 66 BPM']);
    await tap(at.getByRole('button', { name: 'Use 88 BPM' }));
    expect(await save()).toMatchObject({ bpm: 88, first_downbeat_ms: 900, tempo_map: { segments: [{ at: 0, bpm: 88 }] } });
  });

  it('it can’t be listened to: it says why, and Tap is there', async () => {
    ear.open = async () => {
      throw new SoundError('offline');
    };
    const at = await open();
    await tap(at.getByRole('button', { name: 'Find the tempo' }));
    expect(at.getAllByText(/You’re offline and this recording isn’t on this device yet/).length).toBeGreaterThan(0);
    expect(at.getByRole('button', { name: 'Tap the tempo' })).toBeTruthy();
    cleanup();
    ear.open = null;
    const link = await open({ audio_url: 'https://youtu.be/abc' });
    expect(link.getByText(/can’t listen to a link/)).toBeTruthy();
    expect(link.queryByRole('button', { name: 'Find the tempo' })).toBeNull();
  });

  it('a count heard in the track is offered as the song’s count-in', async () => {
    ear.found = { ...found, bar1: { ms: 2031, sure: true, countIn: 4 } };
    const at = await open({ backing_track: true });
    await tap(at.getByRole('button', { name: 'Find the tempo' }));
    await tap(at.getByRole('button', { name: 'Use that count' }));
    expect(await save()).toMatchObject({ count_in_bars: 0, first_downbeat_ms: 2031 });
  });
});

const MAP = { v: 1, audio: audioKey(TAKE), source: 'click', segments: [{ at: 0, bpm: 118 }, { at: 92_000, bpm: 128 }] };

describe('what it has', () => {
  it('Half goes for the recording’s tempo too: the words stay where they are', async () => {
    const at = await open({ bpm: 118, first_downbeat_ms: 2000, tempo_map: MAP });
    await tap(at.getByRole('button', { name: 'Half tempo' }));
    expect(await save()).toMatchObject({ bpm: 59, tempo_map: { segments: [{ at: 0, bpm: 59 }, { at: 92_000, bpm: 64 }] } });
  });

  it('a stop in it doesn’t hold Half back; a slow part does, and it says so', async () => {
    const stop = { ...MAP, segments: [{ at: 0, bpm: 120 }, { at: 30_000, bpm: 24 }, { at: 32_500, bpm: 100 }] };
    let at = await open({ bpm: 120, first_downbeat_ms: 0, tempo_map: stop });
    await tap(at.getByRole('button', { name: 'Half tempo' }));
    const w = await save();
    expect(w.bpm).toBe(60);
    expect(w.tempo_map.segments[0]).toEqual({ at: 0, bpm: 60 });
    cleanup();
    db.writes = [];
    at = await open({ bpm: 120, first_downbeat_ms: 0, tempo_map: { ...MAP, segments: [{ at: 0, bpm: 120 }, { at: 30_000, bpm: 36 }, { at: 50_000, bpm: 100 }] } });
    await tap(at.getByRole('button', { name: 'Half tempo' }));
    expect(at.getByText('At 0:30 the recording goes at 36: too slow to count it in half. Nothing is changed.')).toBeTruthy();
    expect(at.getByRole('img', { name: '120 BPM' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save' }).getAttribute('aria-disabled')).toBe('true');
    // The other way it goes, and it is not said any more.
    await tap(at.getByRole('button', { name: 'Double tempo' }));
    expect(at.queryByText(/Nothing is changed/)).toBeNull();
    expect(at.getByRole('img', { name: '240 BPM' })).toBeTruthy();
  });

  it('a line opened and closed as it was changes nothing; another BPM keeps the stop inside it', async () => {
    const stop = { ...MAP, segments: [{ at: 0, bpm: 120 }, { at: 30_000, bpm: 24 }, { at: 35_000, bpm: 120 }, { at: 92_000, bpm: 100 }] };
    const at = await open({ bpm: 120, first_downbeat_ms: 0, tempo_map: stop });
    const list = () => within(document.querySelector<HTMLElement>('[data-tempo-lines]')!);
    await tap(at.getByRole('button', { name: 'Change: From the start, 120 BPM' }));
    await tap(list().getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('button', { name: 'Save' }).getAttribute('aria-disabled')).toBe('true');
    await tap(at.getByRole('button', { name: 'Change: From the start, 120 BPM' }));
    fireEvent.change(list().getByRole('textbox', { name: 'BPM' }), { target: { value: '121' } });
    await tap(list().getByRole('button', { name: 'Done' }));
    const w = await save();
    expect(w.bpm).toBe(121);
    expect(w.tempo_map.segments).toHaveLength(4);
    expect(w.tempo_map.segments.slice(2)).toEqual([{ at: 35_000, bpm: 121 }, { at: 92_000, bpm: 100 }]);
  });

  it('a change too short for the list is said under it, and can be taken away', async () => {
    const at = await open({ bpm: 120, first_downbeat_ms: 0, tempo_map: { ...MAP, segments: [{ at: 0, bpm: 120 }] } });
    const add = async (time: string, bpm: string) => {
      await tap(at.getByRole('button', { name: 'Add a change' }));
      fireEvent.change(at.getByRole('textbox', { name: 'From minute (minutes:seconds)' }), { target: { value: time } });
      const form = at.getByRole('textbox', { name: 'From minute (minutes:seconds)' }).closest('form')!;
      fireEvent.change(within(form).getByRole('textbox', { name: 'BPM' }), { target: { value: bpm } });
      await tap(within(form).getByRole('button', { name: 'Done' }));
    };
    await add('1:00', '90');
    expect(document.querySelector('[data-short-changes]')).toBeNull();
    await add('1:02', '120');
    expect(at.getByText('Short change at 1:00: 90 BPM')).toBeTruthy();
    expect(at.queryByText('Steady: the same tempo all through.')).toBeNull();
    await tap(at.getByRole('button', { name: 'Remove: Short change at 1:00: 90 BPM' }));
    expect(document.querySelector('[data-short-changes]')).toBeNull();
    expect(at.getByText('Steady: the same tempo all through.')).toBeTruthy();
  });

  it('a change at the tempo there is already: said, with how much it takes, and never written', async () => {
    const at = await open({ bpm: 120, first_downbeat_ms: 0, tempo_map: { ...MAP, segments: [{ at: 0, bpm: 120 }, { at: 90_000, bpm: 200 }] } });
    const form = () => at.getByRole('textbox', { name: 'From minute (minutes:seconds)' }).closest('form')!;
    const type = async (time: string, bpm: string) => {
      fireEvent.change(within(form()).getByRole('textbox', { name: 'From minute (minutes:seconds)' }), { target: { value: time } });
      fireEvent.change(within(form()).getByRole('textbox', { name: 'BPM' }), { target: { value: bpm } });
      await tap(within(form()).getByRole('button', { name: 'Done' }));
    };
    await tap(at.getByRole('button', { name: 'Add a change' }));
    for (const bpm of ['122', '118', '120']) {
      await type('1:00', bpm);
      expect(at.getByText('That is already the tempo there. A change needs at least 3 BPM more or less.'), bpm).toBeTruthy();
    }
    await type('1:40', '203');
    expect(at.getByText('That is already the tempo there. A change needs at least 4 BPM more or less.')).toBeTruthy();
    await type('1:00', '202');
    expect(at.getByText('From 1:30 it already goes at 200. A change needs at least 4 BPM more or less.')).toBeTruthy();
    expect(at.getByRole('button', { name: 'Hear the change' })).toBeTruthy();
    expect(document.querySelectorAll('[data-tempo-lines] > li')).toHaveLength(2);
    await type('1:00', '123');
    expect(at.queryByText(/A change needs at least/)).toBeNull();
    expect(at.getByRole('button', { name: 'Change: From 1:00, 123 BPM' })).toBeTruthy();
    // A line that is there: the same.
    await tap(at.getByRole('button', { name: 'Change: From 1:00, 123 BPM' }));
    await type('1:00', '121');
    expect(at.getByText('That is already the tempo there. A change needs at least 3 BPM more or less.')).toBeTruthy();
    await type('0:50', '123');
    const w = await save();
    expect(w.tempo_map.segments).toEqual([{ at: 0, bpm: 120 }, { at: 50_000, bpm: 123 }, { at: 90_000, bpm: 200 }]);
  });

  describe('a change too soon after the start, which would count the song in at its tempo', () => {
    const soon = /^Too soon after the start: the song would be counted in at (\d+)\. Put the change at (\d:\d\d) or later\.$/;
    const form = () => screen.getByRole('textbox', { name: 'From minute (minutes:seconds)' }).closest('form')!;
    const type = async (time: string, bpm: string) => {
      fireEvent.change(within(form()).getByRole('textbox', { name: 'From minute (minutes:seconds)' }), { target: { value: time } });
      fireEvent.change(within(form()).getByRole('textbox', { name: 'BPM' }), { target: { value: bpm } });
      await tap(within(form()).getByRole('button', { name: 'Done' }));
    };
    const steady = (bpm: number) => open({ bpm, first_downbeat_ms: 0, tempo_map: { ...MAP, segments: [{ at: 0, bpm }] } });
    it.each([[120, '0:10', 126], [120, '0:10', 114], [93, '0:14', 90], [120, '0:02', 180]])('%i, then from %s %i: said, with from when it can be', async (song, time, bpm) => {
      const at = await steady(song);
      await tap(at.getByRole('button', { name: 'Add a change' }));
      await type(time, String(bpm));
      const [, counted, from] = soon.exec(at.getByRole('alert').textContent!)!;
      expect(Number(counted)).toBe(bpm);
      expect(at.queryByRole('button', { name: /^Change: / })).toBeNull();
      // From the moment it says, it is taken.
      await type(from, String(bpm));
      expect(at.queryByRole('alert')).toBeNull();
      expect(at.getByRole('button', { name: `Change: From the start, ${song} BPM` })).toBeTruthy();
      expect(at.getByRole('button', { name: `Change: From ${from}, ${bpm} BPM` })).toBeTruthy();
      expect(document.querySelector('[data-short-changes]')).toBeNull();
    });
    it('later it is taken; moved there, it is said', async () => {
      const at = await steady(120);
      await tap(at.getByRole('button', { name: 'Add a change' }));
      await type('0:20', '126');
      await tap(at.getByRole('button', { name: 'Change: From 0:20, 126 BPM' }));
      await type('0:10', '126');
      expect(at.getByRole('alert').textContent).toMatch(soon);
      await tap(within(form()).getByRole('button', { name: 'Cancel' }));
      expect((await save()).tempo_map.segments).toEqual([{ at: 0, bpm: 120 }, { at: 20_000, bpm: 126 }]);
    });
  });

  it('the first tempo changed to one the next would swallow: said too', async () => {
    const at = await open({ bpm: 90, first_downbeat_ms: 0, tempo_map: { ...MAP, segments: [{ at: 0, bpm: 90 }, { at: 10_000, bpm: 126 }] } });
    await tap(at.getByRole('button', { name: 'Change: From the start, 90 BPM' }));
    const box = at.getByRole('textbox', { name: 'BPM' });
    const done = () => tap(within(box.closest('form')!).getByRole('button', { name: 'Done' }));
    fireEvent.change(box, { target: { value: '120' } });
    await done();
    expect(at.getByRole('alert').textContent).toMatch(/^Too soon after the start: the song would be counted in at 126\./);
    fireEvent.change(box, { target: { value: '100' } });
    await done();
    expect((await save()).tempo_map.segments).toEqual([{ at: 0, bpm: 100 }, { at: 10_000, bpm: 126 }]);
  });

  it('a recording that opens on another tempo and settles stays as it is: a change later on is taken', async () => {
    const segments = [{ at: 0, bpm: 126 }, { at: 8_000, bpm: 120 }];
    const at = await open({ bpm: 120, first_downbeat_ms: 0, tempo_map: { ...MAP, segments } });
    expect(at.getByText('Short change at 0:00: 126 BPM')).toBeTruthy();
    await tap(at.getByRole('button', { name: 'Add a change' }));
    const form = at.getByRole('textbox', { name: 'From minute (minutes:seconds)' }).closest('form')!;
    fireEvent.change(within(form).getByRole('textbox', { name: 'From minute (minutes:seconds)' }), { target: { value: '1:00' } });
    fireEvent.change(within(form).getByRole('textbox', { name: 'BPM' }), { target: { value: '130' } });
    await tap(within(form).getByRole('button', { name: 'Done' }));
    expect(at.queryByRole('alert')).toBeNull();
    expect(at.getByRole('button', { name: 'Change: From 1:00, 130 BPM' })).toBeTruthy();
  });

  it('half of it typed in Details, over a map that can’t be halved: said there, with the two ways out', async () => {
    db.row = { ...SONG, bpm: 120, first_downbeat_ms: 0, tempo_map: { ...MAP, segments: [{ at: 0, bpm: 120 }, { at: 30_000, bpm: 36 }, { at: 50_000, bpm: 100 }] } };
    render(<SongEditorPage song={{ ...db.row } as unknown as Song} pane={false} step={null} stepRev={0} onDone={vi.fn()} onSaved={vi.fn()} onSetStatus={vi.fn(async () => true)} liveV2 />);
    await act(async () => {});
    const type = (value: string) => act(async () => void fireEvent.change(screen.getByRole('textbox', { name: 'BPM' }), { target: { value } }));
    expect(screen.queryByText(/The song says/)).toBeNull();
    await type('6');
    expect(screen.queryByText(/The song says/)).toBeNull();
    await type('60');
    expect(screen.getByText('The song says 60, the recording goes at 120. The words follow the recording.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Follow 60' })).toBeTruthy();
    await tap(screen.getByRole('button', { name: 'Change to 120' }));
    expect(screen.queryByText(/The song says/)).toBeNull();
    expect((screen.getByRole('textbox', { name: 'BPM' }) as HTMLInputElement).value).toBe('120');
    await type('60');
    await tap(screen.getByRole('button', { name: 'Follow 60' }));
    expect(screen.queryByText(/The song says/)).toBeNull();
    const w = await save();
    expect(w.bpm).toBe(60);
    expect(w.tempo_map?.segments ?? []).toEqual([]);
  });

  it('another BPM than the recording’s: said, with the two ways out', async () => {
    const at = await open({ bpm: 104, first_downbeat_ms: 2000, tempo_map: { ...MAP, segments: [{ at: 0, bpm: 118 }] } });
    expect(at.getByText('The song says 104, the recording goes at 118. The words follow the recording.')).toBeTruthy();
    await tap(at.getByRole('button', { name: 'Follow 104' }));
    const w = await save();
    expect(w.first_downbeat_ms).toBe(2000);
    expect(w.tempo_map.segments).toEqual([]);
    expect(w).not.toHaveProperty('bpm');
  });

  it('its changes in lines: one corrected, one taken away, one added', async () => {
    const at = await open({ bpm: 118, tempo_map: MAP });
    // The section in one line: the BPM first, then what it does.
    expect(at.getByRole('button', { name: /^Tempo & track/ }).textContent).toContain('118 BPM · 1 tempo change · 4/4');
    const lines = () => within(document.querySelector<HTMLElement>('[data-tempo-lines]')!).getAllByRole('listitem').map((l) => l.textContent);
    expect(lines()).toEqual(['From the start: 118', 'From 1:32: 128']);
    await tap(at.getByRole('button', { name: 'Change: From 1:32, 128 BPM' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'From minute (minutes:seconds)' }), { target: { value: '1:36' } });
    await tap(within(document.querySelector<HTMLElement>('[data-tempo-lines]')!).getByRole('button', { name: 'Done' }));
    expect(lines()).toEqual(['From the start: 118', 'From 1:36: 128']);
    await tap(at.getByRole('button', { name: 'Remove: From 1:36, 128 BPM' }));
    expect(at.getByText('Steady: the same tempo all through.')).toBeTruthy();
    await tap(at.getByRole('button', { name: 'Add a change' }));
    const group = within(at.getByRole('group', { name: 'Tempo changes' }));
    fireEvent.change(group.getByRole('textbox', { name: 'From minute (minutes:seconds)' }), { target: { value: '2:00' } });
    fireEvent.change(group.getByRole('textbox', { name: 'BPM' }), { target: { value: '90' } });
    await tap(group.getByRole('button', { name: 'Done' }));
    expect((await save()).tempo_map.segments).toEqual([{ at: 0, bpm: 118 }, { at: 120_000, bpm: 90 }]);
  });
});

describe('time signature', () => {
  const times = (at: Awaited<ReturnType<typeof open>>) => at.getAllByRole('button', { name: /^Time signature / }).map((b) => b.textContent);
  it('the common ones, the others one tap away; an uncommon one in use is there', async () => {
    let at = await open({ bpm: 120 });
    expect(times(at)).toEqual(['4/4', '3/4', '6/8']);
    await tap(at.getByRole('button', { name: 'More time signatures' }));
    expect(times(at)).toEqual(['4/4', '3/4', '6/8', '2/4', '5/4', '9/8', '12/8', '5/8', '7/8']);
    expect(document.activeElement?.textContent).toBe('2/4');
    expect(at.queryByRole('button', { name: 'More time signatures' })).toBeNull();
    cleanup();
    at = await open({ bpm: 120, time_signature: '7/8' });
    expect(times(at)).toEqual(['4/4', '3/4', '6/8', '7/8']);
  });
});

describe('where the song starts', () => {
  it('no 1 is drawn before one is known: the tempo comes first, then it is touched on the recording', async () => {
    const at = await open();
    expect(at.queryByRole('slider')).toBeNull();
    expect(at.getByText('Bar 1 of the recording comes after the tempo: find it or tap it first.')).toBeTruthy();
    cleanup();
    // A tempo typed by hand: its beats are not known in the recording, so there is no click to play along.
    const typed = await open({ bpm: 120 });
    expect(typed.queryByRole('slider')).toBeNull();
    expect(typed.getByText('Bar 1 isn’t set')).toBeTruthy();
    expect(typed.queryByRole('button', { name: 'Listen to the recording with a click' })).toBeNull();
    expect(typed.getByRole('button', { name: 'Find the tempo' })).toBeTruthy();
    await tap(typed.getByRole('button', { name: 'Hear the recording' }));
    expect(played.plans[0]).toMatchObject({ clicks: [] });
    played.at = 1500;
    await tap(typed.getByRole('button', { name: 'This is the 1' }));
    expect(typed.getByRole('slider', { name: 'Bar 1 in the recording' }).getAttribute('aria-valuetext')).toBe('0:01.5');
    expect(await save()).toMatchObject({ first_downbeat_ms: 1500 });
  });

  it('the beats of the bar are touched; the 1 is moved on the recording a beat at a time', async () => {
    const at = await open({ bpm: 120, first_downbeat_ms: 2000 });
    const beats = within(at.getByRole('group', { name: 'The first note is on beat' }));
    expect(beats.getAllByRole('button').map((b) => b.textContent)).toEqual(['1', '2', '3', '4']);
    await tap(beats.getByRole('button', { name: '3' }));
    expect(at.getByText('It starts 2 beats before bar 1.')).toBeTruthy();
    await tap(at.getByRole('button', { name: 'One beat later' }));
    expect(at.getByRole('slider', { name: 'Bar 1 in the recording' }).getAttribute('aria-valuetext')).toBe('0:02.5');
    fireEvent.keyDown(at.getByRole('slider'), { key: 'ArrowRight' });
    expect(await save()).toMatchObject({ pickup_beats: 2, first_downbeat_ms: 2510 });
  });

  it('“This is the 1”, tapped as it plays, falls on the nearest beat', async () => {
    const at = await open({ bpm: 120, first_downbeat_ms: 2000 });
    await tap(at.getByRole('button', { name: 'Hear bar 1' }));
    played.at = 2100; // it started a bar's half before 2000: 1000 + 2100
    await tap(at.getByRole('button', { name: 'This is the 1' }));
    expect(await save()).toMatchObject({ first_downbeat_ms: 3000 });
  });

  it('Hear it: the count and the first bars as Live gives them', async () => {
    const at = await open({ bpm: 120 });
    await tap(at.getByRole('button', { name: 'Hear it' }));
    expect(played.plans[0]).toMatchObject({ fileAt: null, bar1At: 2000 });
    await tap(at.getByRole('button', { name: 'Stop' }));
    expect(played.stopped).toBeGreaterThan(0);
  });
});

it('left with only the tempo of the recording changed: kept on the device like any other change, there when it opens again', async () => {
  const over = { bpm: 120, first_downbeat_ms: 2000 };
  const at = await open(over);
  await tap(at.getByRole('button', { name: 'One beat later' }));
  await tap(screen.getByRole('button', { name: 'Close the editor' }));
  expect(db.writes).toEqual([]);
  cleanup();
  const again = await open(over);
  expect(screen.getByText('Your unsaved changes are back.')).toBeTruthy();
  expect(again.getByRole('slider', { name: 'Bar 1 in the recording' }).getAttribute('aria-valuetext')).toBe('0:02.5');
  expect(await save()).toMatchObject({ first_downbeat_ms: 2500 });
});

describe('a recording of an hour', () => {
  /** What plays it: the phone's own player, a piece at a time, nothing decoded. */
  const player = () => {
    let now = 0;
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: HTMLMediaElement) { this.dispatchEvent(new Event('play')); });
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) { this.dispatchEvent(new Event('pause')); });
    vi.spyOn(HTMLMediaElement.prototype, 'currentTime', 'get').mockImplementation(() => now);
    vi.spyOn(HTMLMediaElement.prototype, 'currentTime', 'set').mockImplementation((v) => void (now = v));
    return { at: (s: number) => (now = s), now: () => now, pause };
  };
  afterEach(() => vi.restoreAllMocks());

  it('its wave isn’t opened by itself: bar 1 is set by ear, a tap and small steps', async () => {
    const p = player();
    ear.open = async () => Promise.reject(new SoundError('long', true));
    const at = await open({ bpm: 120 });
    await waitFor(() => expect(at.getByText(/longer than 15 minutes/)).toBeTruthy());
    // Nothing went wrong: no reason why not, and Find the tempo is there.
    expect(document.querySelector('[data-not-heard]')).toBeNull();
    expect(at.getByText('Bar 1 isn’t set')).toBeTruthy();
    await tap(at.getByRole('button', { name: 'Hear the recording' }));
    p.at(12.34);
    await tap(at.getByRole('button', { name: 'This is the 1' }));
    expect(at.getByText('Bar 1 at 0:12.3')).toBeTruthy();
    await tap(at.getByRole('button', { name: 'A little later' }));
    expect(at.getByText('Bar 1 at 0:12.4')).toBeTruthy();
    // Heard from just before it.
    await tap(at.getByRole('button', { name: 'Stop' }));
    await tap(at.getByRole('button', { name: 'Hear bar 1' }));
    expect(p.now()).toBeCloseTo(11.44, 1);
    expect((await save()).first_downbeat_ms).toBe(12440);
  });

  it('Find the tempo listens to its start, and says that it is only that', async () => {
    player();
    ear.open = async (o) => (o?.whole ? Promise.reject(new SoundError('long', true)) : { samples: new Float32Array(22050 * 60).fill(0.3), sampleRate: 22050, buffer: {}, startOnly: true });
    const at = await open({ bpm: 118 });
    await waitFor(() => expect(at.getByText(/longer than 15 minutes/)).toBeTruthy());
    await tap(at.getByRole('button', { name: 'Find the tempo' }));
    await waitFor(() => expect(at.getByRole('img', { name: '118 BPM' })).toBeTruthy());
    expect(at.getByText(/first 10 minutes/)).toBeTruthy();
    expect(at.getByText('Bar 1 at 0:02.0')).toBeTruthy();
  });

  it('a kind that can’t be read in part: it says why, and bar 1 is still set by ear', async () => {
    player();
    ear.open = async () => Promise.reject(new SoundError('long'));
    const at = await open({ bpm: 120 });
    await tap(at.getByRole('button', { name: 'Find the tempo' }));
    expect(document.querySelector('[data-not-heard="long"]')!.textContent).toMatch(/Tap the tempo/);
    expect(at.getByRole('button', { name: 'Hear the recording' })).toBeTruthy();
  });
});

