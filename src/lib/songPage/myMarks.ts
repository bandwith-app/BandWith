import { useSyncExternalStore } from 'react';
import { supabase } from '../supabase';
import { accountEpoch, deviceAccount, onDeviceAccountChange } from '../deviceAccount';
import { flushLiveOutbox, isDefiniteRefusal, keepRefused, LIVE_OUTBOX_EVENT, LIVE_REFUSED_EVENT, queueLiveOp, readLiveOutbox, readRefusedLiveOps, refusedId, removeRefusedLiveOp, type LiveOp, type RefusedLiveOp } from '../liveOutbox';
import { keepCopy, keptRead } from '../offline/keptCopy';
import { readAllPages } from '../services/allPages';
import { newLocalId } from '../sessionUser';
import { sameMark, type PencilMark } from './pencil';

/**
 * The pencil on the songs, one row a mark: mine (334, only mine) and the band's (365, written by its
 * admins, read by whoever reads the song). Two stores that work the same way.
 *
 * What the account has is on this device whole, for a song never opened here and no signal. A change is
 * always kept on the device first (liveOutbox.ts, one change a song) and sent a moment later: with no
 * signal it waits there with the rest, counted and asked about before signing out. Two devices, or two
 * admins, each send their own marks by id, so what both wrote stays.
 *
 * One the server doesn't take (more than five hundred on a song, no longer in the band, no longer an
 * admin) is not sent again and again, and never goes from the page: it stays on this device, drawn as
 * the others, and the pencil says so.
 */
export interface MarkRow {
  id: string;
  song_id: string;
  mark: Omit<PencilMark, 'id'>;
  created_at: string;
}
export type MarksOp = Extract<LiveOp, { kind: 'marks' }>;
export type KeptMark = PencilMark & { id: string };

const COLUMNS = 'id, song_id, mark, created_at';
/** Strokes come one after the other: sent together. */
const SEND_MS = 700;
const BATCH = 100;

const listeners = new Set<() => void>();
const NONE: KeptMark[] = [];

interface Store {
  band: boolean;
  table: 'song_personal_marks' | 'song_band_pencil_marks';
  /** The name of the copy kept on this device. */
  copy: string;
  /** By song, as the server has them. */
  server: Map<string, MarkRow[]>;
  /** All of them were read; until then only what was saved from here is known. */
  whole: boolean;
  readAt: number;
  /** What waits here, by song. */
  waiting: Map<string, MarksOp['set']>;
  /** Not taken by the server: only on this device, by song. */
  onlyHere: Map<string, MarksOp['set']>;
  /** Saves done: a read asked before one of them may not have it. */
  saves: number;
  shown: Map<string, KeptMark[]>;
  reading: Promise<void> | null;
  /** Asked again while it was being read: what came meanwhile may not be in it. */
  again: boolean;
}
const store = (band: boolean): Store => ({ band, table: band ? 'song_band_pencil_marks' : 'song_personal_marks', copy: band ? 'band-marks' : 'marks', server: new Map(), whole: false, readAt: 0, waiting: new Map(), onlyHere: new Map(), saves: 0, shown: new Map(), reading: null, again: false });
const MINE = store(false);
const BAND = store(true);
const BOTH = [MINE, BAND];
const storeOf = (band: boolean | undefined) => (band ? BAND : MINE);
/** Mine were copied on the server onto another song: not read since. */
let behind = false;

const changed = () => {
  BOTH.forEach((s) => (s.shown = new Map()));
  listeners.forEach((l) => l());
};
type RefusedMarks = RefusedLiveOp & MarksOp;
const refusedMarks = (userId: string | null, band: boolean): RefusedMarks[] => readRefusedLiveOps(userId).filter((o): o is RefusedMarks => o.kind === 'marks' && !!o.band === band);
const bySongSet = (ops: MarksOp[]) => {
  const out = new Map<string, MarksOp['set']>();
  for (const o of ops) out.set(o.songId, { ...out.get(o.songId), ...o.set });
  return out;
};
/** Of what the server didn't take: a band mark it still has, rubbed out only here, is not hidden. */
const refusedSets = (userId: string | null, band: boolean) => {
  const out = bySongSet(refusedMarks(userId, band));
  if (band) out.forEach((set, song) => out.set(song, Object.fromEntries(Object.entries(set).filter(([, m]) => m))));
  return out;
};
const readWaiting = () => {
  const me = deviceAccount();
  const ops = readLiveOutbox(me).filter((o): o is MarksOp => o.kind === 'marks');
  let any = false;
  for (const s of BOTH) {
    const mine = ops.filter((o) => !!o.band === s.band);
    const refused = refusedSets(me ?? null, s.band);
    if (!mine.length && !s.waiting.size && !refused.size && !s.onlyHere.size) continue;
    s.waiting = bySongSet(mine);
    s.onlyHere = refused;
    any = true;
  }
  if (any) changed();
};
if (typeof window !== 'undefined') {
  window.addEventListener(LIVE_OUTBOX_EVENT, readWaiting);
  window.addEventListener(LIVE_REFUSED_EVENT, readWaiting);
  // Another tab of the same person.
  window.addEventListener('storage', readWaiting);
}
onDeviceAccountChange(() => {
  forget();
  readWaiting();
});

const forget = () => {
  for (const s of BOTH) Object.assign(s, store(s.band));
  behind = false;
  changed();
};

const byTime = (a: MarkRow, b: MarkRow) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
const bySong = (rows: MarkRow[]) => {
  const out = new Map<string, MarkRow[]>();
  for (const r of rows) {
    if (!r?.song_id || typeof r.mark?.a !== 'string' || typeof r.mark?.k !== 'string') continue;
    out.set(r.song_id, [...(out.get(r.song_id) ?? []), r]);
  }
  out.forEach((l) => l.sort(byTime));
  return out;
};

/** A song's marks as they are for me now: what waits to be sent is in them. The band's say they are. */
function inStore(s: Store, songId: string | null | undefined): KeptMark[] {
  if (!songId) return NONE;
  const was = s.shown.get(songId);
  if (was) return was;
  const set: MarksOp['set'] = { ...s.onlyHere.get(songId), ...s.waiting.get(songId) };
  const rows = s.server.get(songId) ?? [];
  const known = new Set(rows.map((r) => r.id));
  const as = (m: Omit<PencilMark, 'id'>, id: string): KeptMark => {
    if (!s.band) return { ...m, id };
    // Not taken, and not on its way again: drawn as not sent.
    const unsent = !!s.onlyHere.get(songId)?.[id] && !(id in (s.waiting.get(songId) ?? {}));
    return unsent ? { ...m, id, band: true, unsent: true } : { ...m, id, band: true };
  };
  const out = [
    ...rows.flatMap((r) => (set[r.id] === null ? [] : [as(set[r.id] ?? r.mark, r.id)])),
    ...Object.entries(set).flatMap(([id, m]) => (m && !known.has(id) ? [as(m, id)] : [])),
  ];
  const now = out.length ? out : NONE;
  s.shown.set(songId, now);
  return now;
}
/** Mine. */
export const marksOf = (songId: string | null | undefined): KeptMark[] => inStore(MINE, songId);
/** The band's. */
export const bandMarksOf = (songId: string | null | undefined): KeptMark[] => inStore(BAND, songId);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useMyMarks = (songId: string | null | undefined): KeptMark[] => useSyncExternalStore(subscribe, () => marksOf(songId), () => NONE);
export const useBandPencil = (songId: string | null | undefined): KeptMark[] => useSyncExternalStore(subscribe, () => bandMarksOf(songId), () => NONE);

/** How many of them are only on this device: the server didn't take them. */
const countOnlyHere = (s: Store, songId: string) => Object.entries(s.onlyHere.get(songId) ?? {}).filter(([id, m]) => m && !(id in (s.waiting.get(songId) ?? {}))).length;
export const useOnlyHere = (songId: string | null | undefined, band = false): number => useSyncExternalStore(subscribe, () => (songId ? countOnlyHere(storeOf(band), songId) : 0), () => 0);
/** Asked again by hand. */
export function sendAgain(songId: string, band = false): void {
  const me = deviceAccount();
  if (!me) return;
  const refused = refusedMarks(me, band).filter((o) => o.songId === songId);
  if (!refused.length) return;
  // What was rubbed out goes again too.
  const set: MarksOp['set'] = Object.assign({}, ...refused.map((o) => o.set), storeOf(band).waiting.get(songId));
  if (!queueLiveOp(me, { kind: 'marks', songId, set, ...(band ? { band: true as const } : {}) })) return;
  refused.forEach((o) => removeRefusedLiveOp(me, refusedId(o)));
  void sendMarks();
}
/** What the band didn't take from me on this song goes: what it has comes back. */
export function dropUnsent(songId: string): void {
  const me = deviceAccount();
  if (!me) return;
  refusedMarks(me, true).filter((o) => o.songId === songId).forEach((o) => removeRefusedLiveOp(me, refusedId(o)));
}
/** It is written again as my own, and then goes from the band's. False: this device can't keep it. */
export function unsentToMine(songId: string): boolean {
  const copies = bandMarksOf(songId).flatMap(({ id: _id, band: _band, unsent, ...m }) => (unsent ? [m as PencilMark] : []));
  if (!writeMarks(songId, [...marksOf(songId), ...copies])) return false;
  dropUnsent(songId);
  return true;
}

const keepAll = (s: Store) => {
  if (s.whole) void keepCopy(s.copy, null, [...s.server.values()].flat());
};

/** All of them: when the app opens, the signal is back, it comes to the front, a song opens. `within`: not again this soon (ms). */
function read(s: Store, within = 0): Promise<void> {
  if (s.reading) {
    if (!within) s.again = true;
    return s.reading;
  }
  if (within && s.readAt && Date.now() - s.readAt < within) return Promise.resolve();
  const epoch = accountEpoch();
  const once = async () => {
    for (let time = 0; time < 3; time++) {
      const before = s.saves;
      const res = await keptRead<{ data: MarkRow[]; error: unknown }>(
        s.copy,
        null,
        // The band's: row security gives the songs I can read.
        () => readAllPages<MarkRow>((from, to) => (s.band ? supabase.from(s.table).select(COLUMNS) : supabase.from(s.table).select(COLUMNS).eq('user_id', deviceAccount() ?? '')).order('id').range(from, to)),
        () => s.whole,
      ).catch(() => null);
      if (epoch !== accountEpoch()) return;
      // Not readable now: what is on screen stays.
      if (!res || res.error) return;
      if (before !== s.saves) continue;
      s.server = bySong(res.data ?? []);
      s.whole = true;
      if (!('savedAt' in res)) {
        s.readAt = Date.now();
        if (!s.band) behind = false;
      }
      changed();
      return;
    }
  };
  const run = async () => {
    do {
      s.again = false;
      await once();
    } while (s.again && epoch === accountEpoch());
  };
  const mine = run().finally(() => {
    if (s.reading === mine) s.reading = null;
  });
  s.reading = mine;
  return mine;
}
export const readMyMarks = (within = 0): Promise<void> => read(MINE, within);
export const readBandMarks = (within = 0): Promise<void> => read(BAND, within);
/** Somebody in one of my bands wrote or rubbed out (realtime). A deletion says only which row, and reaches everyone: read for mine alone. */
export function bandMarkChanged(change: { eventType?: string; old?: unknown }): boolean {
  if (change.eventType !== 'DELETE') return true;
  const id = (change.old as { id?: string } | null)?.id;
  return [...BAND.server.values()].some((rows) => rows.some((r) => r.id === id));
}
/** A song was taken to My songs, and the server copied my marks onto it (326, 334): a read asked before doesn't have them. */
export function marksCopied(): Promise<void> {
  MINE.saves++;
  behind = true;
  return readMyMarks();
}
/** That read got no answer: to be asked again. */
export const marksBehind = (): boolean => behind;
/** Before a copy opens: they are here, or two reads didn't get them (then it is asked again later). */
export async function copiedMarksHere(): Promise<void> {
  for (let time = 0; time < 2 && behind; time++) await readMyMarks();
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** Sent now: the pencil put down, the page left. */
export async function sendMarks(): Promise<void> {
  clearTimeout(timer);
  const me = deviceAccount();
  if (!me || !(MINE.waiting.size || BAND.waiting.size) || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
  const { liveOutboxApi } = await import('../services/liveOutboxApi');
  await flushLiveOutbox(me, liveOutboxApi).catch(() => undefined);
}

/**
 * The song's marks, mine or the band's, are these now. False: this device can't keep the change (it is full)
 * and it is not made. What comes back has every mark's id.
 */
export function writeMarks(songId: string, next: PencilMark[], band = false): KeptMark[] | false {
  const me = deviceAccount();
  if (!me) return false;
  const s = storeOf(band);
  const was = new Map(inStore(s, songId).map((m) => [m.id, m]));
  const now = next.map((m): KeptMark => ({ ...m, id: m.id ?? newLocalId(), ...(band ? { band: true as const } : {}) }));
  const set: MarksOp['set'] = { ...s.waiting.get(songId) };
  let any = false;
  for (const m of now) {
    const old = was.get(m.id);
    was.delete(m.id);
    if (old && sameMark(old, m)) continue;
    const { id, band: _band, unsent: _unsent, ...mark } = m;
    set[id] = mark;
    any = true;
  }
  for (const id of was.keys()) {
    set[id] = null;
    any = true;
  }
  if (!any) return now;
  const before = readLiveOutbox(me);
  if (!queueLiveOp(me, { kind: 'marks', songId, set, ...(band ? { band: true as const } : {}) })) {
    // Not on the device: nothing of it is shown as written.
    s.waiting = bySongSet(before.filter((o): o is MarksOp => o.kind === 'marks' && !!o.band === band));
    changed();
    return false;
  }
  clearTimeout(timer);
  timer = setTimeout(() => void sendMarks(), SEND_MS);
  return now;
}

/** One song's change on the server (liveOutboxApi). Sent twice it is the same: marks are written and taken off by id. */
export async function saveMarks(op: MarksOp, userId: string): Promise<{ error: unknown }> {
  const band = !!op.band;
  const s = storeOf(band);
  const gone = Object.keys(op.set).filter((id) => op.set[id] === null);
  // Who wrote a band mark is the database's to say (365).
  const written = Object.entries(op.set).flatMap(([id, mark]) => (mark ? [{ id, song_id: op.songId, ...(band ? {} : { user_id: userId }), mark }] : []));
  // First what goes: it makes room (five hundred on a song).
  for (let i = 0; i < gone.length; i += BATCH) {
    const ids = gone.slice(i, i + BATCH);
    if (!band) {
      const { error } = await supabase.from(s.table).delete().eq('user_id', userId).in('id', ids);
      if (error) return { error };
      continue;
    }
    const { data, error } = await supabase.from(s.table).delete().in('id', ids).select('id');
    if (error) return { error };
    if ((data?.length ?? 0) === ids.length) continue;
    // Row security says nothing to a delete it doesn't allow: still there, it was refused (no longer an admin).
    const left = await supabase.from(s.table).select('id').in('id', ids);
    if (left.error) return { error: left.error };
    if (left.data?.length) return { error: { code: '42501', message: 'Only an admin writes for the band' } };
  }
  let refused: unknown = null;
  const no: MarksOp['set'] = {};
  const upsert = (rows: typeof written) => supabase.from(s.table).upsert(rows, { onConflict: 'id' });
  for (let i = 0; i < written.length; i += BATCH) {
    const rows = written.slice(i, i + BATCH);
    const { error } = await upsert(rows);
    if (!error) continue;
    if (!isDefiniteRefusal(error)) return { error };
    // One of them can't go: the others do.
    for (const row of rows) {
      const one = rows.length === 1 ? { error } : await upsert([row]);
      if (one.error && !isDefiniteRefusal(one.error)) return { error: one.error };
      if (!one.error) continue;
      refused ??= one.error;
      no[row.id] = row.mark;
    }
  }
  s.saves++;
  // What was refused once and is settled now is no longer in that list; what is refused now is, and nothing else.
  const was = refusedMarks(userId, band).filter((o) => o.songId === op.songId);
  if (refused || was.length) {
    const left = Object.fromEntries(Object.entries({ ...Object.assign({}, ...was.map((o) => o.set)), ...op.set, ...no } as MarksOp['set']).filter(([id, m]) => m && (id in no || !(id in op.set))));
    if (Object.keys(left).length) {
      if (JSON.stringify(left) !== JSON.stringify(was[0]?.set) && !keepRefused(userId, { kind: 'marks', songId: op.songId, set: left, ...(band ? { band: true as const } : {}) }, 'refused')) return { error: refused };
      was.forEach((o) => JSON.stringify(left) !== JSON.stringify(o.set) && removeRefusedLiveOp(userId, refusedId(o)));
    } else was.forEach((o) => removeRefusedLiveOp(userId, refusedId(o)));
  }
  if (deviceAccount() === userId) {
    const rows = new Map((s.server.get(op.songId) ?? []).map((r) => [r.id, r]));
    const at = new Date().toISOString();
    gone.forEach((id) => rows.delete(id));
    written.filter((w) => !(w.id in no)).forEach((w) => rows.set(w.id, { id: w.id, song_id: op.songId, mark: w.mark, created_at: rows.get(w.id)?.created_at ?? at }));
    s.server.set(op.songId, [...rows.values()]);
    changed();
    keepAll(s);
  }
  return { error: null };
}

readWaiting();

/** Test helper. */
export const __resetMyMarks = () => {
  clearTimeout(timer);
  forget();
};
