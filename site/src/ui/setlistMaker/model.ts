/**
 * The free setlist maker's rules (/setlist-maker/): a show is one or more sets,
 * a set is songs in order, with a line where the encore starts. Only the title
 * of a song is required; a song without a length is counted as one, never as
 * zero. Everything here is plain data in, plain data out: index.ts draws and
 * saves, sheet.ts puts it on paper.
 *
 * Whatever comes from a link or from storage goes through clean(): counts,
 * lengths, numbers and names are checked there and nowhere else.
 */
import { dayLabel, DEMO } from '../../content/demoDates';
import { localDaySrc } from '../../i18n/dates';
import { LANGS } from '../../i18n/langs';
import { running } from '../../content/guides/math';
import { POOL } from '../../content/guides/setlistSongs';
import type { Say } from '../maker/about';
import { arr, line, linkTo, num, pack, unpack } from '../maker/code';

export type Song = { id: string; title: string; len: number | null; key: string; bpm: number | null; note: string };
/** The line where the encore starts: it moves like a song. */
export type Row = Song | { id: string; encore: true };
/** `target`: minutes the set should last. `rest`: the break after it, in minutes, when another set follows. */
export type SongSet = { id: string; name: string; target: number | null; rest: number; rows: Row[] };
/** `gap`: seconds between two songs. `keys`, `notes`: what else the stage sheet shows. */
export type Show = { band: string; event: string; gap: number; keys: boolean; notes: boolean; sets: SongSet[] };
export type Fields = { title: string; len?: number | null; key?: string; bpm?: number | null; note?: string };

/** `len` in seconds, `target` and `rest` in minutes, `code` the longest link we read. */
export const MAX = { sets: 8, rows: 60, songs: 240, title: 100, note: 60, key: 12, line: 60, name: 30, len: 35999, gap: 120, target: 300, rest: 120, code: 260000 };
export const BPM = { min: 20, max: 400 };
export const isSong = (r: Row): r is Song => !('encore' in r);

let last = 0;
const newId = () => `r${(last += 1)}`;
const encore = (): Row => ({ id: newId(), encore: true });
/** A whole number inside its limits, or none. */
const whole = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) && Math.round(v) >= lo && Math.round(v) <= hi ? Math.round(v) : null);
const words = (v: unknown, max: number) => line(typeof v === 'string' ? v.slice(0, max * 4).replace(/\s+/g, ' ').trim() : v, max).trim();
const songOf = (f: Fields, id = newId()): Song => ({ id, title: words(f.title, MAX.title), len: whole(f.len, 1, MAX.len), key: words(f.key, MAX.key), bpm: whole(f.bpm, BPM.min, BPM.max), note: words(f.note, MAX.note) });
const newSet = (rows: Row[] = [], o: Partial<SongSet> = {}): SongSet => ({ id: newId(), name: '', target: 45, rest: 15, rows, ...o });

/* ── starting points ── */

export const TEMPLATES = [{ id: 'original', name: '45-minute set' }, { id: 'bar', name: 'Bar night, 3 × 45' }, { id: 'wedding', name: 'Wedding' }, { id: 'opener', name: '30-minute opener' }, { id: 'blank', name: 'Blank' }] as const;
export const BAND = 'The Late Trains', EVENT = `${dayLabel(DEMO.gig)} · Glenwood Manor`;
/** The example's event, whatever month the site was built in and whatever the language: a setlist kept here since then still has the old one. */
const exampleEvent = new RegExp(`^(?:${LANGS.map((l) => localDaySrc('d', l)).join('|')}) · Glenwood Manor$`, 'iu');
const from = (say: Say, at: number[]): Row[] => at.map((i) => (i < 0 ? encore() : songOf({ ...POOL[i], note: POOL[i].note && say(POOL[i].note) })));
const upTo = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
const SETS: Record<string, (say: Say) => SongSet[]> = {
  original: (say) => [newSet(from(say, [...upTo(0, 10), -1, 10]))],
  bar: (say) => [newSet(from(say, [24, 0, 1, 25, 4, 2, 21, 7, 26, 5, 9])), newSet(from(say, [22, 27, 16, 31, 28, 11, 6, 34, 12, 23, 35])), newSet(from(say, [33, 8, 29, 30, 13, 19, 32, 10, -1, 20, 3]))],
  wedding: (say) => [
    newSet(from(say, [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 5, 2, 3, 34]), { name: say('Dinner'), target: 60, rest: 30 }),
    newSet(from(say, [24, 21, 25, 22, 0, 26, 27, 4, 1, 23, 8]), { name: say('Dance 1') }), newSet(from(say, [33, 28, 31, 32, 7, 6, 29, 30, 9, -1, 35, 10]), { name: say('Dance 2') }),
  ],
  opener: (say) => [newSet(from(say, [0, 1, 4, 5, 7, 8, 9]), { target: 30 })],
  blank: () => [newSet()],
};
/** A starting point. What you wrote about the band stays; what the example had written goes with it. */
export function fromTemplate(id: string, say: Say, keep?: Show): Show {
  const mine = (v: string | undefined, theirs: string, old?: RegExp) => (v === undefined || v === theirs || old?.test(v) ? (id === 'blank' ? '' : theirs) : v);
  return { band: mine(keep?.band, BAND), event: mine(keep?.event, say(EVENT), exampleEvent), gap: 15, keys: keep?.keys ?? true, notes: keep?.notes ?? false, sets: (SETS[id] ?? SETS.original)(say) };
}

/** A starting point nobody has changed yet, whatever the band is called. */
export const isExample = (s: Show, say: Say) => TEMPLATES.some((t) => encode(fromTemplate(t.id, say, s)) === encode(s));

/* ── time ── */

/** A set from its first note to its last. `missing`: songs with no length, which `secs` can't count. */
export function timeOf(s: SongSet, gap: number) {
  const songs = s.rows.filter(isSong), known = songs.flatMap((r) => r.len ?? []);
  return { songs: songs.length, missing: songs.length - known.length, secs: running([...known, ...songs.slice(known.length).map(() => 0)], gap) };
}
/** Seconds left to the target, below zero when it runs over. Null while nobody can tell: no target, or a length missing in a set that still fits. */
export function against(s: SongSet, gap: number): { left: number } | null {
  const t = timeOf(s, gap);
  if (s.target === null || !t.songs) return null;
  const left = s.target * 60 - t.secs;
  return t.missing && left >= 0 ? null : { left };
}
/** The whole show: the sets, and the breaks between those that have songs. */
export function showTime(s: Show) {
  const sets = s.sets.filter((x) => x.rows.some(isSong)), t = sets.map((x) => timeOf(x, s.gap));
  const add = (k: 'songs' | 'missing' | 'secs') => t.reduce((n, x) => n + x[k], 0);
  const music = add('secs'), breaks = sets.slice(0, -1).reduce((n, x) => n + x.rest * 60, 0);
  return { songs: add('songs'), missing: add('missing'), music, breaks, total: music + breaks };
}
/** 225 → "3:45", 5025 → "1:23:45". */
export function clock(secs: number) {
  const n = Math.round(Math.abs(secs)), two = (v: number) => String(v).padStart(2, '0'), h = Math.floor(n / 3600);
  return h ? `${h}:${two(Math.floor((n % 3600) / 60))}:${two(n % 60)}` : `${Math.floor(n / 60)}:${two(n % 60)}`;
}
/** A song on one line, the way paste.ts reads it back. */
export const asLine = (f: Fields) => [f.title, f.key, f.bpm ? `${f.bpm} BPM` : '', f.len ? clock(f.len) : '', f.note].filter(Boolean).join(' · ');
/** What someone types as a length: "3:45", "3.45", "345", "1:02:03", or whole minutes. Null when empty, undefined when it is no length. */
export function parseLen(v: string): number | null | undefined {
  const s = v.trim();
  if (!s) return null;
  const h = /^(\d{1,2}):([0-5]\d):([0-5]\d)$/.exec(s), long = h ? Number(h[1]) * 3600 + Number(h[2]) * 60 + Number(h[3]) : 0;
  if (h) return (long <= MAX.len && long) || undefined;
  const m = /^(\d{1,2})\s*[:.,'’′ ]\s*([0-5]\d)\s*["”″]?$/.exec(s) ?? /^(\d{1,2})([0-5]\d)$/.exec(s) ?? /^(\d{1,2})$/.exec(s);
  return (m && Number(m[1]) * 60 + Number(m[2] ?? 0)) || undefined;
}

/* ── what you do to it: the same show back when nothing changed ── */

const withSet = (s: Show, id: string, f: (x: SongSet) => SongSet): Show => {
  const sets = s.sets.map((x) => (x.id === id ? f(x) : x));
  return sets.every((x, i) => x === s.sets[i]) ? s : { ...s, sets };
};
const room = (s: Show, x: SongSet) => x.rows.length < MAX.rows && s.sets.reduce((n, y) => n + y.rows.filter(isSong).length, 0) < MAX.songs;
/** Where a row is: its set and its place in it. */
export function whereIs(s: Show, id: string) {
  for (const [set, x] of s.sets.entries()) { const at = x.rows.findIndex((r) => r.id === id); if (at >= 0) return { set, at, row: x.rows[at] }; }
  return null;
}
/** At the end of a set, before its encore; `last` puts it after everything. */
export function addSong(s: Show, setId: string, f: Fields, last = false): { show: Show; id: string | null } {
  const x = s.sets.find((y) => y.id === setId), row = songOf(f);
  if (!x || !row.title || !room(s, x)) return { show: s, id: null };
  const enc = last ? -1 : x.rows.findIndex((r) => !isSong(r)), at = enc < 0 ? x.rows.length : enc;
  return { show: withSet(s, setId, (y) => ({ ...y, rows: [...y.rows.slice(0, at), row, ...y.rows.slice(at)] })), id: row.id };
}
/** New words or numbers for one song. A title can't be emptied: until there is a new one, the old one stays. */
export function edit(s: Show, id: string, f: Partial<Fields>): Show {
  const at = whereIs(s, id), was = at?.row;
  if (!at || !was || !isSong(was)) return s;
  const now = songOf({ ...was, ...f, title: words(f.title, MAX.title) || was.title }, id);
  if ((Object.keys(now) as (keyof Song)[]).every((k) => now[k] === was[k])) return s;
  return withSet(s, s.sets[at.set].id, (x) => ({ ...x, rows: x.rows.map((r) => (r.id === id ? now : r)) }));
}
export const remove = (s: Show, id: string): Show => { const at = whereIs(s, id); return at ? withSet(s, s.sets[at.set].id, (x) => ({ ...x, rows: x.rows.filter((r) => r.id !== id) })) : s; };
/** To a set, at a place counted once it is lifted. A full set takes nobody in; a set has one encore. */
export function move(s: Show, id: string, setId: string, at: number): Show {
  const was = whereIs(s, id), to = s.sets.find((x) => x.id === setId);
  if (!was || !to) return s;
  const other = s.sets[was.set].id !== setId;
  if (other && (to.rows.length >= MAX.rows || (!isSong(was.row) && to.rows.some((r) => !isSong(r))))) return s;
  const rows = to.rows.filter((r) => r.id !== id), n = Math.max(0, Math.min(rows.length, at));
  if (!other && n === was.at) return s;
  return withSet(other ? remove(s, id) : s, setId, (x) => ({ ...x, rows: [...rows.slice(0, n), was.row, ...rows.slice(n)] }));
}
/** One place up (-1) or down (1); past the end of a set it goes on in the next one. */
export function step(s: Show, id: string, d: 1 | -1): Show {
  const was = whereIs(s, id);
  if (!was) return s;
  const at = was.at + d, here = s.sets[was.set], next = s.sets[was.set + d];
  if (at >= 0 && at < here.rows.length) return move(s, id, here.id, at);
  return next ? move(s, id, next.id, d > 0 ? 0 : next.rows.length) : s;
}
/** The encore line, before the last song: from there you move it where it starts. */
export const addEncore = (s: Show, setId: string): Show => withSet(s, setId, (x) => {
  const n = x.rows.length;
  if (!n || n >= MAX.rows || x.rows.some((r) => !isSong(r))) return x;
  return { ...x, rows: [...x.rows.slice(0, n > 1 ? -1 : n), encore(), ...(n > 1 ? x.rows.slice(-1) : [])] };
});
export const editSet = (s: Show, id: string, f: Partial<Pick<SongSet, 'name' | 'target' | 'rest'>>): Show =>
  withSet(s, id, (x) => {
    const now = { ...x, ...f, name: line(f.name ?? x.name, MAX.name) };
    return now.name === x.name && now.target === x.target && now.rest === x.rest ? x : now;
  });
/** A new set, as long as the one before it. */
export function addSet(s: Show, after = s.sets.length - 1, name = ''): Show {
  if (s.sets.length >= MAX.sets) return s;
  return { ...s, sets: [...s.sets.slice(0, after + 1), newSet([], { target: s.sets[after].target, name: line(name, MAX.name) }), ...s.sets.slice(after + 1)] };
}
export const removeSet = (s: Show, id: string): Show => (s.sets.length < 2 ? s : { ...s, sets: s.sets.filter((x) => x.id !== id) });

/** One line of a pasted list (paste.ts): a song, the start of a set, the encore, a break, what stands over the first set, or a line that fits nowhere. `raw`: the line itself. */
export type Item = (Required<Fields> & { raw: string }) | { set: string; raw: string } | { encore: true; raw: string } | { rest: number; raw: string } | { head: string[] } | { left: string };
/** As many whole words as a set's name holds, and the rest of them. */
const nameIn = (s: string): [name: string, more: string] => {
  const c = [...s];
  if (c.length <= MAX.name) return [s, ''];
  const gap = c.slice(0, MAX.name + 1).lastIndexOf(' '), at = gap > 0 ? gap : MAX.name;
  return [c.slice(0, at).join('').trim(), c.slice(at).join('').trim()];
};
/** A pasted list into a set. What doesn't fit comes back in `left`, as it was written. */
export function addList(s: Show, setId: string, items: Item[]) {
  let show = s, at = s.sets.findIndex((x) => x.id === setId), songs = 0, sets = 0, last: string | null = null;
  // `headed`: this set has its heading. `encored`: the list itself said where the encore starts. `shut`: a set too many, and all that comes after it.
  let headed = false, encored = false, shut = false;
  const left: string[] = [];
  /** A band or an event where there was none; true too when it is the one already there. */
  const put = (k: 'band' | 'event', v: string) => {
    if (show[k].replace(/\s+/g, ' ').trim() === v) return true;
    if (show[k].trim() || line(v, MAX.line) !== v) return false;
    show = { ...show, [k]: v };
    return true;
  };
  for (const i of items) {
    const here = show.sets[at];
    if ('left' in i) left.push(i.left);
    else if ('head' in i) i.head.forEach((v, n) => { if (v && !(i.head.length < 2 && v === show.event) && !put(n ? 'event' : 'band', v)) left.push(v); });
    else if (shut) left.push(i.raw);
    else if ('set' in i) {
      const [name, more] = nameIn(i.set);
      if (!here.rows.length && !headed) { headed = true; if (name) show = editSet(show, here.id, { name }); }
      else if (show.sets.length < MAX.sets) { show = addSet(show, at, name); at += 1; sets += 1; headed = true; encored = false; }
      else { shut = true; left.push(i.raw); continue; }
      if (more) left.push(more);
    } else if ('rest' in i) { if (here.rows.length && show.sets.length < MAX.sets) show = editSet(show, here.id, { rest: i.rest }); else left.push(i.raw); }
    else if ('encore' in i) {
      // The line the set already had, once; a second one has no place.
      if (!encored && !here.rows.every(isSong)) encored = true;
      else if (!encored && here.rows.length < MAX.rows) { encored = true; show = withSet(show, here.id, (x) => ({ ...x, rows: [...x.rows, encore()] })); }
      else left.push(i.raw);
    } else {
      const r = addSong(show, here.id, i, encored);
      if (r.id) { show = r.show; songs += 1; last = r.id; } else left.push(i.raw);
    }
  }
  return { show, songs, sets, left, last };
}

/* ── in a link, in this browser ── */

/** A show as a short list: a song that is only a title is a string, the encore a 0. */
const short = (s: Show) => [1, s.band, s.event, s.gap, (s.keys ? 1 : 0) + (s.notes ? 2 : 0), s.sets.map((x) => [x.name, x.target ?? 0, x.rest, x.rows.map((r) => {
  if (!isSong(r)) return 0;
  const f = [r.title, r.len ?? 0, r.key, r.bpm ?? 0, r.note];
  while (f.length > 1 && !f.at(-1)) f.pop();
  return f.length > 1 ? f : r.title;
})])];

/** Somebody's data, or the browser's: only what this maker can have made comes out of it. */
export function clean(v: unknown): Show | null {
  if (!Array.isArray(v) || v[0] !== 1 || !Array.isArray(v[5])) return null;
  let left = MAX.songs;
  const sets = arr(v[5]).slice(0, MAX.sets).map((x) => {
    const [name, target, rest, list] = arr(x), rows: Row[] = [];
    let ended = false;
    for (const r of arr(list)) {
      if (rows.length >= MAX.rows) break;
      if (r === 0) { if (!ended) rows.push(encore()); ended = true; continue; }
      const [title, len, key, bpm, note] = typeof r === 'string' ? [r] : arr(r);
      const song = songOf({ title, len, key, bpm, note } as Fields);
      if (song.title && left > 0) { rows.push(song); left -= 1; }
    }
    return newSet(rows, { name: line(name, MAX.name), target: whole(target, 1, MAX.target), rest: Math.round(num(rest, 0, MAX.rest, 15)) });
  });
  const flags = whole(v[4], 0, 3) ?? 1;
  return { band: line(v[1], MAX.line), event: line(v[2], MAX.line), gap: Math.round(num(v[3], 0, MAX.gap, 15)), keys: !!(flags & 1), notes: !!(flags & 2), sets: sets.length ? sets : [newSet()] };
}
export const encode = (s: Show) => pack(short(s));
export const decode = (code: unknown): Show | null => clean(unpack(code, MAX.code));
/** "#setlist=…" is the list itself: the page's first script (content/render.ts, own-link) takes it off the address before anything else runs. */
export const HASH = '#setlist=';
export const linkOf = (page: string, s: Show) => linkTo(page, HASH, encode(s));
export const fromHash = (hash: unknown) => (typeof hash === 'string' && hash.startsWith(HASH) ? decode(hash.slice(HASH.length)) : null);
