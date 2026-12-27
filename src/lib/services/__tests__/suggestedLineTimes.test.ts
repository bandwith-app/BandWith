import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Words accepted onto a song whose lines are timed: the times follow them. Made-up song (New York).
type Row = Record<string, unknown>;
const srv = vi.hoisted(() => ({ song: {} as Record<string, unknown> | null, sug: {} as Record<string, unknown> | null, answer: async () => {}, down: false, noRight: false, readFails: false, onReview: () => {}, reviewed: 0, writes: 0, conflict: false }));
vi.mock('../../supabase', () => {
  const from = (table: string) => {
    const is: [string, unknown][] = [];
    let set: Row | null = null;
    const run = () => {
      const gone = { data: null, error: { message: 'TypeError: Failed to fetch' } };
      if (srv.down || (srv.readFails && !set)) return gone;
      if (set) srv.writes++;
      const row = table === 'songs' ? srv.song : srv.sug;
      const hit = !!row && is.every(([k, v]) => row[k] === v) && !(set && srv.noRight);
      if (hit && set) Object.assign(row!, set, { updated_at: `t${srv.writes}` });
      return { data: hit ? structuredClone(row) : null, error: null };
    };
    const q = {
      select: () => q,
      update: (v: Row) => ((set = v), q),
      eq: (k: string, v: unknown) => (is.push([k, v]), q),
      maybeSingle: async () => run(),
      then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve(run()).then((r) => ({ ...r, data: r.data ? [r.data] : [] })).then(ok, no),
    };
    return q;
  };
  const rpc = async (_: string, a: { p_applied?: Row | null; p_decision?: string; p_edited?: boolean }) => {
    srv.reviewed++;
    await srv.answer();
    if (srv.down) return { data: null, error: { message: 'TypeError: Failed to fetch' } };
    if (srv.sug!.status !== 'pending') return { data: null, error: { code: 'P0001', message: 'already reviewed' } };
    if (a.p_decision === 'reject') return { data: { status: 'rejected' }, error: null };
    if (srv.conflict) return { data: { conflict: true, current: { lyrics: OLD } }, error: null };
    srv.sug!.status = a.p_edited ? 'accepted_edited' : 'accepted';
    Object.assign(srv.song!, a.p_applied ?? { lyrics: NEW }, { updated_at: 'reviewed' });
    srv.onReview();
    return { data: { status: 'accepted' }, error: null };
  };
  return { supabase: { from, rpc }, isDemoMode: false };
});

import { reviewSongSuggestion } from '../songSuggestions';
import { reviewSongVersion } from '../mySongs';
import { sendKeptLineTimes } from '../suggestedLineTimes';
import { setDeviceAccount } from '@/lib/deviceAccount';
import { timingFromBars, validLineTiming } from '@/lib/lineTiming';

const OLD = '# Verse\n[G]Last train out of Croton\nWindows full of rain\nHold my coat';
const NEW = '# Verse\n[G]Last train out of Croton\nWindows full of rain tonight\nHold my coat';
const s = { id: 'g', kind: 'lyrics' as const, song_id: 'song', song_title: 'Hudson Line Home', proposed: { lyrics: NEW } };
const accept = (opts = {}) => reviewSongSuggestion(s, 'accept', opts);
const kept = () => JSON.parse(localStorage.getItem('bw-line-times:me') ?? '[]') as unknown[];

beforeEach(() => {
  localStorage.clear();
  setDeviceAccount('me');
  Object.assign(srv, { down: false, noRight: false, readFails: false, onReview: () => {}, answer: async () => {}, reviewed: 0, writes: 0, conflict: false, sug: { id: 'g', status: 'pending' } });
  srv.song = { id: 'song', lyrics: OLD, line_timing: timingFromBars(OLD, [2, 2, 4], 4), updated_at: 't0' };
});
afterEach(() => localStorage.clear());

describe('words accepted onto timed lines', () => {
  it('the times are those of the new words', async () => {
    expect(await accept()).toMatchObject({ status: 'accepted', times: { state: 'saved', lines: [] } });
    expect(validLineTiming(srv.song!.line_timing, NEW)).toMatchObject({ at: [0, 8, 16] });
    expect(kept()).toEqual([]);
  });

  it('accepted with changes: of the words the admin wrote, and the new line is named', async () => {
    const mine = NEW + '\nOne more light on Main';
    const res = await accept({ applied: { lyrics: mine }, edited: true });
    expect(validLineTiming(srv.song!.line_timing, mine)).toBeTruthy();
    expect(res.times).toEqual({ state: 'saved', lines: [4] });
  });

  it('chords only: nothing is written, the times are still theirs', async () => {
    const chords = OLD.replace('[G]', '[Em]');
    expect((await accept({ applied: { lyrics: chords } })).times).toBeUndefined();
    expect(srv.writes).toBe(0);
    expect(validLineTiming(srv.song!.line_timing, chords)).toBeTruthy();
  });

  it('times placed again by someone else since (a new tempo) win', async () => {
    const theirs = { ...timingFromBars(NEW, [1, 1, 1], 4) };
    srv.onReview = () => void (srv.song!.line_timing = theirs);
    await accept();
    expect(srv.song!.line_timing).toEqual(theirs);
  });

  it('the times can’t be read: nothing is accepted', async () => {
    srv.readFails = true;
    expect((await accept()).error).toBeTruthy();
    expect(srv.reviewed).toBe(0);
  });

  it('the signal gone right after: said, kept, and written when it is back', async () => {
    srv.onReview = () => void (srv.down = true);
    expect(await accept()).toMatchObject({ status: 'accepted', error: null, times: { state: 'waiting' } });
    expect(kept()).toHaveLength(1);
    expect(await sendKeptLineTimes('me')).toEqual([]);
    expect(kept()).toHaveLength(1);
    srv.down = false;
    expect(await sendKeptLineTimes('me')).toMatchObject([{ title: 'Hudson Line Home' }]);
    expect(validLineTiming(srv.song!.line_timing, NEW)).toMatchObject({ at: [0, 8, 16] });
    expect(kept()).toEqual([]);
  });

  it('words saved over them before the times go: the times follow those', async () => {
    srv.onReview = () => void (srv.down = true);
    await accept();
    srv.down = false;
    const later = NEW.replace('my coat', 'my old coat');
    srv.song!.lyrics = later;
    await sendKeptLineTimes('me');
    expect(validLineTiming(srv.song!.line_timing, later)).toMatchObject({ at: [0, 8, 16] });
  });

  it('no right to write them: never said as saved', async () => {
    srv.noRight = true;
    expect((await accept()).times).toEqual({ state: 'waiting' });
    expect(kept()).toHaveLength(1);
  });

  /** Accepted, the signal gone before the times went. */
  const waiting = async () => {
    srv.onReview = () => void (srv.down = true);
    await accept();
    expect(kept()).toHaveLength(1);
    srv.down = false;
  };
  it.each([
    ['the song deleted', () => void (srv.song = null)],
    ['out of the band', () => void ((srv.song = null), (srv.sug = null))],
    ['all the words replaced', () => void (srv.song!.lyrics = 'Nothing here\nis as it was')],
    ['timed again by someone', () => void (srv.song!.line_timing = timingFromBars(NEW, [1, 1, 1], 4))],
  ])('%s since: nothing written, nothing said, no longer kept', async (_n, since) => {
    await waiting();
    since();
    expect(await sendKeptLineTimes('me')).toEqual([]);
    expect(srv.writes).toBe(0);
    expect(kept()).toEqual([]);
  });

  it.each(['rejected', 'withdrawn'])('the suggestion was already %s by then: nothing said, no longer kept', async (status) => {
    srv.sug!.status = status;
    expect((await accept()).error).toBeTruthy();
    expect(await sendKeptLineTimes('me')).toEqual([]);
    expect(srv.writes).toBe(0);
    expect(kept()).toEqual([]);
  });

  it('accepted with changes, then the signal gone: written when it is back', async () => {
    const mine = NEW.replace('my coat', 'my old coat');
    srv.onReview = () => void (srv.down = true);
    await accept({ applied: { lyrics: mine }, edited: true });
    srv.down = false;
    expect(await sendKeptLineTimes('me')).toHaveLength(1);
    expect(validLineTiming(srv.song!.line_timing, mine)).toMatchObject({ at: [0, 8, 16] });
  });

  it('the answer itself never arrived: kept while the suggestion waits, gone with it', async () => {
    srv.answer = async () => void (srv.down = true);
    expect((await accept()).error).toBeTruthy();
    srv.down = false;
    expect(await sendKeptLineTimes('me')).toEqual([]);
    expect(kept()).toHaveLength(1);
    srv.sug!.status = 'rejected';
    expect(await sendKeptLineTimes('me')).toEqual([]);
    expect(kept()).toEqual([]);
  });

  it('another admin accepted it a moment before: the times still follow', async () => {
    srv.answer = async () => void (Object.assign(srv.song!, { lyrics: NEW }), (srv.sug!.status = 'accepted'));
    expect((await accept()).error).toBeTruthy();
    expect(await sendKeptLineTimes('me')).toHaveLength(1);
    expect(validLineTiming(srv.song!.line_timing, NEW)).toMatchObject({ at: [0, 8, 16] });
  });

  it('the app comes back in front while Accept is on its way: still kept if the times then can’t go', async () => {
    srv.answer = async () => void expect(await sendKeptLineTimes('me')).toEqual([]);
    srv.onReview = () => void (srv.down = true);
    expect((await accept()).times).toEqual({ state: 'waiting' });
    expect(kept()).toHaveLength(1);
    srv.down = false;
    expect(await sendKeptLineTimes('me')).toHaveLength(1);
    expect(validLineTiming(srv.song!.line_timing, NEW)).toMatchObject({ at: [0, 8, 16] });
  });

  it('a song with no times: accepted as before', async () => {
    srv.song!.line_timing = null;
    expect((await accept()).times).toBeUndefined();
    expect(srv.writes).toBe(0);
  });

  it('the words of a member’s own version: the same', async () => {
    const take = () => reviewSongVersion('g', 'accept', { parts: ['words'], song: { id: 'song', title: 'Hudson Line Home', to: { lyrics: NEW } } });
    expect((await take()).error).toBeNull();
    expect(validLineTiming(srv.song!.line_timing, NEW)).toMatchObject({ at: [0, 8, 16] });
    srv.readFails = true;
    expect((await take()).error).toBeTruthy();
    expect(srv.reviewed).toBe(1);
  });

  it('a version refused, or met by a newer song: nothing is kept', async () => {
    const song = { id: 'song', title: 'Hudson Line Home', to: { lyrics: NEW } };
    await reviewSongVersion('g', 'reject', { song });
    srv.conflict = true;
    expect((await reviewSongVersion('g', 'accept', { parts: ['words'], song })).data).toMatchObject({ conflict: true });
    expect(srv.writes).toBe(0);
    expect(kept()).toEqual([]);
  });
});
