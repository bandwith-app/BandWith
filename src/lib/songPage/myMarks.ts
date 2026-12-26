import { useSyncExternalStore } from 'react';
import { supabase } from '../supabase';
import { accountEpoch, deviceAccount, onDeviceAccountChange } from '../deviceAccount';
import { flushLiveOutbox, isDefiniteRefusal, keepRefused, LIVE_OUTBOX_EVENT, LIVE_REFUSED_EVENT, queueLiveOp, readLiveOutbox, readRefusedLiveOps, refusedId, removeRefusedLiveOp, type LiveOp, type RefusedLiveOp } from '../liveOutbox';
import { keepCopy, keptRead } from '../offline/keptCopy';
import { readAllPages } from '../services/allPages';
import { newLocalId } from '../sessionUser';
import type { PencilMark } from './pencil';

/**
 * My pencil on the songs (334, block 10): one row a mark, only mine.
 *
 * What the account has is on this device whole, for a song never opened here and no signal. A change is
 * always kept on the device first (liveOutbox.ts, one change a song) and sent a moment later: with no
 * signal it waits there with the rest, counted and asked about before signing out. Two devices each send
 * their own marks by id, so what both wrote stays.
 *
 * One the server doesn't take (more than five hundred on a song, no longer in the band) is not sent again
 * and again, and never goes from the page: it stays on this device, drawn as the others, and the pencil says so.
 */
export interface MarkRow {
  id: string;
  song_id: string;
  mark: Omit<PencilMark, 'id'>;
  created_at: string;
}
export type MarksOp = Extract<LiveOp, { kind: 'marks' }>;
export type KeptMark = PencilMark & { id: string };

const TABLE = 'song_personal_marks';
const COLUMNS = 'id, song_id, mark, created_at';
const COPY = 'marks';
/** Strokes come one after the other: sent together. */
const SEND_MS = 700;
const BATCH = 100;

/** By song, as the server has them. */
let server = new Map<string, MarkRow[]>();
/** All of them were read; until then only what was saved from here is known. */
let whole = false;
let readAt = 0;
/** What waits here, by song. */
let waiting = new Map<string, MarksOp['set']>();
/** Not taken by the server: only on this device, by song. */
let onlyHere = new Map<string, MarksOp['set']>();
/** Saves done: a read asked before one of them may not have it. */
let saves = 0;
/** Mine were copied on the server onto another song: not read since. */
let behind = false;
let shown = new Map<string, KeptMark[]>();
const listeners = new Set<() => void>();
const NONE: KeptMark[] = [];

const changed = () => {
  shown = new Map();
  listeners.forEach((l) => l());
};
type RefusedMarks = RefusedLiveOp & MarksOp;
const refusedMarks = (userId: string | null): RefusedMarks[] => readRefusedLiveOps(userId).filter((o): o is RefusedMarks => o.kind === 'marks');
const bySongSet = (ops: MarksOp[]) => {
  const out = new Map<string, MarksOp['set']>();
  for (const o of ops) out.set(o.songId, { ...out.get(o.songId), ...o.set });
  return out;
};
const readWaiting = () => {
  const me = deviceAccount();
  const ops = readLiveOutbox(me).filter((o): o is MarksOp => o.kind === 'marks');
  const refused = refusedMarks(me ?? null);
  if (!ops.length && !waiting.size && !refused.length && !onlyHere.size) return;
  waiting = bySongSet(ops);
  onlyHere = bySongSet(refused);
  changed();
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
  server = new Map();
  whole = false;
  behind = false;
  readAt = 0;
  waiting = new Map();
  onlyHere = new Map();
  reading = null;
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

/** My marks on a song as they are for me now: what waits to be sent is in them. */
export function marksOf(songId: string | null | undefined): KeptMark[] {
  if (!songId) return NONE;
  const was = shown.get(songId);
  if (was) return was;
  const set: MarksOp['set'] = { ...onlyHere.get(songId), ...waiting.get(songId) };
  const rows = server.get(songId) ?? [];
  const known = new Set(rows.map((r) => r.id));
  const out = [
    ...rows.flatMap((r) => (set[r.id] === null ? [] : [{ ...(set[r.id] ?? r.mark), id: r.id }])),
    ...Object.entries(set).flatMap(([id, m]) => (m && !known.has(id) ? [{ ...m, id }] : [])),
  ];
  const now = out.length ? out : NONE;
  shown.set(songId, now);
  return now;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useMyMarks = (songId: string | null | undefined): KeptMark[] => useSyncExternalStore(subscribe, () => marksOf(songId), () => NONE);

/** How many of them are only on this device: the server didn't take them. */
export const useOnlyHere = (songId: string | null | undefined): number =>
  useSyncExternalStore(
    subscribe,
    () => (songId ? Object.entries(onlyHere.get(songId) ?? {}).filter(([id, m]) => m && !(id in (waiting.get(songId) ?? {}))).length : 0),
    () => 0,
  );
/** Asked again by hand. */
export function sendAgain(songId: string): void {
  const me = deviceAccount();
  const set = onlyHere.get(songId);
  if (!me || !set || !queueLiveOp(me, { kind: 'marks', songId, set: { ...set, ...waiting.get(songId) } })) return;
  refusedMarks(me).filter((o) => o.songId === songId).forEach((o) => removeRefusedLiveOp(me, refusedId(o)));
  void sendMarks();
}

const keepAll = () => {
  if (whole) void keepCopy(COPY, null, [...server.values()].flat());
};

let reading: Promise<void> | null = null;
/** All of the account's: when the app opens, the signal is back, it comes to the front, a song opens. `within`: not again this soon (ms). */
export function readMyMarks(within = 0): Promise<void> {
  if (reading) return reading;
  if (within && readAt && Date.now() - readAt < within) return Promise.resolve();
  const epoch = accountEpoch();
  const run = async () => {
    for (let time = 0; time < 3; time++) {
      const before = saves;
      const res = await keptRead<{ data: MarkRow[]; error: unknown }>(
        COPY,
        null,
        () => readAllPages<MarkRow>((from, to) => supabase.from(TABLE).select(COLUMNS).eq('user_id', deviceAccount() ?? '').order('id').range(from, to)),
        () => whole,
      ).catch(() => null);
      if (epoch !== accountEpoch()) return;
      // Not readable now: what is on screen stays.
      if (!res || res.error) return;
      if (before !== saves) continue;
      server = bySong(res.data ?? []);
      whole = true;
      if (!('savedAt' in res)) {
        readAt = Date.now();
        behind = false;
      }
      changed();
      return;
    }
  };
  const mine = run().finally(() => {
    if (reading === mine) reading = null;
  });
  reading = mine;
  return mine;
}
/** A song was taken to My songs, and the server copied my marks onto it (326, 334): a read asked before doesn't have them. */
export function marksCopied(): Promise<void> {
  saves++;
  behind = true;
  return readMyMarks();
}
/** That read got no answer: to be asked again. */
export const marksBehind = (): boolean => behind;
/** Before a copy opens: they are here, or two reads didn't get them (then it is asked again later). */
export async function copiedMarksHere(): Promise<void> {
  for (let time = 0; time < 2 && behind; time++) await readMyMarks();
}

const same = (a: Omit<PencilMark, 'id'>, b: Omit<PencilMark, 'id'>) => {
  const text = (m: Omit<PencilMark, 'id'>) => JSON.stringify(Object.entries(m).filter(([k, v]) => k !== 'id' && v !== undefined).sort(([x], [y]) => x.localeCompare(y)));
  return text(a) === text(b);
};

let timer: ReturnType<typeof setTimeout> | undefined;
/** Sent now: the pencil put down, the page left. */
export async function sendMarks(): Promise<void> {
  clearTimeout(timer);
  const me = deviceAccount();
  if (!me || !waiting.size || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
  const { liveOutboxApi } = await import('../services/liveOutboxApi');
  await flushLiveOutbox(me, liveOutboxApi).catch(() => undefined);
}

/**
 * The song's marks are these now. False: this device can't keep the change (it is full) and it is not made.
 * What comes back has every mark's id.
 */
export function writeMarks(songId: string, next: PencilMark[]): KeptMark[] | false {
  const me = deviceAccount();
  if (!me) return false;
  const was = new Map(marksOf(songId).map((m) => [m.id, m]));
  const now = next.map((m): KeptMark => ({ ...m, id: m.id ?? newLocalId() }));
  const set: MarksOp['set'] = { ...waiting.get(songId) };
  let any = false;
  for (const m of now) {
    const old = was.get(m.id);
    was.delete(m.id);
    if (old && same(old, m)) continue;
    const { id, ...mark } = m;
    set[id] = mark;
    any = true;
  }
  for (const id of was.keys()) {
    set[id] = null;
    any = true;
  }
  if (!any) return now;
  const before = readLiveOutbox(me);
  if (!queueLiveOp(me, { kind: 'marks', songId, set })) {
    // Not on the device: nothing of it is shown as written.
    waiting = bySongSet(before.filter((o): o is MarksOp => o.kind === 'marks'));
    changed();
    return false;
  }
  clearTimeout(timer);
  timer = setTimeout(() => void sendMarks(), SEND_MS);
  return now;
}

/** One song's change on the server (liveOutboxApi). Sent twice it is the same: marks are written and taken off by id. */
export async function saveMarks(op: MarksOp, userId: string): Promise<{ error: unknown }> {
  const gone = Object.keys(op.set).filter((id) => op.set[id] === null);
  const written = Object.entries(op.set).flatMap(([id, mark]) => (mark ? [{ id, song_id: op.songId, user_id: userId, mark }] : []));
  // First what goes: it makes room (five hundred on a song).
  for (let i = 0; i < gone.length; i += BATCH) {
    const { error } = await supabase.from(TABLE).delete().eq('user_id', userId).in('id', gone.slice(i, i + BATCH));
    if (error) return { error };
  }
  let refused: unknown = null;
  const no: MarksOp['set'] = {};
  const upsert = (rows: typeof written) => supabase.from(TABLE).upsert(rows, { onConflict: 'id' });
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
  saves++;
  // What was refused once and is settled now is no longer in that list; what is refused now is, and nothing else.
  const was = refusedMarks(userId).filter((o) => o.songId === op.songId);
  if (refused || was.length) {
    const left = Object.fromEntries(Object.entries({ ...Object.assign({}, ...was.map((o) => o.set)), ...op.set, ...no } as MarksOp['set']).filter(([id, m]) => m && (id in no || !(id in op.set))));
    if (Object.keys(left).length) {
      if (JSON.stringify(left) !== JSON.stringify(was[0]?.set) && !keepRefused(userId, { kind: 'marks', songId: op.songId, set: left }, 'refused')) return { error: refused };
      was.forEach((o) => JSON.stringify(left) !== JSON.stringify(o.set) && removeRefusedLiveOp(userId, refusedId(o)));
    } else was.forEach((o) => removeRefusedLiveOp(userId, refusedId(o)));
  }
  if (deviceAccount() === userId) {
    const rows = new Map((server.get(op.songId) ?? []).map((r) => [r.id, r]));
    const at = new Date().toISOString();
    gone.forEach((id) => rows.delete(id));
    written.filter((w) => !(w.id in no)).forEach((w) => rows.set(w.id, { id: w.id, song_id: op.songId, mark: w.mark, created_at: rows.get(w.id)?.created_at ?? at }));
    server.set(op.songId, [...rows.values()]);
    changed();
    keepAll();
  }
  return { error: null };
}

readWaiting();

/** Test helper. */
export const __resetMyMarks = () => {
  clearTimeout(timer);
  saves = 0;
  forget();
};
