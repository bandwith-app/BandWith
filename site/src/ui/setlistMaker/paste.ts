/**
 * A pasted list, one song a line. A length, a tempo or a key is taken off the
 * end of a line only when it is clearly one ("3:45", "112 BPM", "(Am)"); what
 * isn't clear stays in the title, where you can see it. No line is dropped: one
 * that is too long comes back to the box as it was.
 */
import { asLine, BPM, MAX, parseLen, type Item } from './model';
import type { Say } from '../maker/about';

type Found = { len: number | null; key: string; bpm: number | null };
export type Read = { title: string; note: string } & Found;
/** Longer than any song can be: such a line isn't read, it goes back to the box. */
const LONG = 500;

const NOTE = /^[A-G][#b♯♭]?\s?(?:m|min|minor|maj|major)?$/;
const LATIN = /^(?:do|re|ré|mi|fa|sol|la|si)\s?(?:#|b|♯|♭|diesis|bemolle|sostenido|bemol)?\s?(?:m|min|minore|menor|maggiore|mayor)?$/i;
const TIME = String.raw`\d{1,2}(?::\d\d(?::\d\d)?|['’′]\s?\d\d(?:["”″]|''|’’)?|m\s?\d\ds)`;
const SPLIT = String.raw`(?:\s*[,·|]\s*|\s+[-–—]\s+|\s+)`;
const END_TIME = new RegExp(`^(.*\\S)${SPLIT}(${TIME})$`, 'u');
const END_BPM = new RegExp(`^(.*\\S)${SPLIT}((?:\\d{2,3}\\s*bpm)|(?:bpm\\s*:?\\s*\\d{2,3})|(?:[♩♪]\\s*=\\s*\\d{2,3}))$`, 'iu');

const time = (s: string) => (new RegExp(`^${TIME}$`, 'u').test(s) ? parseLen(s.replace(/(\d)m\s?(\d\d)s$/, '$1:$2').replace(/(?:''|’’)$/, '')) ?? null : null);
const tempo = (s: string, bare = false) => {
  const m = /^(?:bpm\s*:?\s*|[♩♪]\s*=\s*)(\d{2,3})$/iu.exec(s) ?? /^(\d{2,3})\s*bpm$/i.exec(s) ?? (bare ? /^(\d{2,3})$/.exec(s) : null), n = Number(m?.[1]);
  return m && n >= BPM.min && n <= BPM.max ? n : null;
};
const key = (s: string, latin = true) => (s.length <= MAX.key && (NOTE.test(s) || (latin && LATIN.test(s))) ? s : '');
/** Takes a piece that is, as a whole, a length, a tempo or a key we don't have yet. */
const take = (s: string, f: Found, latin = true) => {
  const len = f.len === null ? time(s) : null, bpm = f.bpm === null ? tempo(s) : null, k = f.key ? '' : key(s, latin);
  if (len !== null) f.len = len; else if (bpm !== null) f.bpm = bpm; else if (k) f.key = k; else return false;
  return true;
};
/** What is clearly not the title, off the end of it. */
function peel(text: string, f: Found) {
  /** Without the dash or the comma that kept the two apart. */
  const bare = (x: string) => x.replace(/\s*[-–—,·|]+$/u, '') || x;
  for (let s = text; ;) {
    const got = f.len !== null || f.bpm !== null || !!f.key;
    const box = /^(.*\S)\s*[([]([^()[\]]+)[)\]]$/u.exec(s);
    if (box) {
      const parts = box[2].split(/\s*[,·/;]\s*/), next = { ...f };
      // "Song (Si)" alone may be the title: a sung note's name counts only next to something else.
      if (!parts.every((p) => take(p.trim(), next, got || parts.length > 1))) return s;
      Object.assign(f, next); s = bare(box[1]); continue;
    }
    const t = f.len === null ? END_TIME.exec(s) : null, len = t && time(t[2]);
    if (t && len) { f.len = len; s = bare(t[1]); continue; }
    const b = f.bpm === null ? END_BPM.exec(s) : null, bpm = b && tempo(b[2]);
    if (b && bpm) { f.bpm = bpm; s = bare(b[1]); continue; }
    // A letter at the end may be the title's last word: a key needs its own place, or a sharp or a flat, and a length or tempo after it.
    const k = got && !f.key ? /^(.*\S)(?:\s*[,·|]\s*|\s+[-–—]\s+)(\S+(?:\s\S+)?)$/u.exec(s) ?? /^(.*(?<!\b(?:in|en))\s*\S)\s+([A-G][#b♯♭](?:m|maj)?)$/u.exec(s) : null;
    if (k && key(k[2]) && !/\b(?:in|en)$/i.test(k[1])) { f.key = k[2]; s = bare(k[1]); continue; }
    return s;
  }
}
/** Without the apostrophe our own table puts before a title that starts like a formula (sheet.ts). */
const bare = (c: string) => c.replace(/^'(?=[=+@-])/, '');
const cellsOf = (l: string, table = false) => l.split(table ? '\t' : /\t|\s+·\s+|\s*\|\s*/).map((c) => bare(c.trim()));

export function parseLine(text: string): Read {
  const [first = '', ...rest] = cellsOf(text).filter(Boolean), f: Found = { len: null, key: '', bpm: null };
  const note = rest.filter((c) => !take(c, f)).join(' · ');
  return { title: peel(first, f), ...f, note };
}

/* ── the whole list ── */

const HEAD: Record<string, string[]> = {
  title: ['song', 'songs', 'title', 'brano', 'canzone', 'titolo', 'canción', 'cancion', 'tema', 'título', 'titulo'],
  key: ['key', 'tonalità', 'tonalita', 'tono', 'tonalidad'], bpm: ['bpm', 'tempo'],
  len: ['length', 'time', 'duration', 'durata', 'duración', 'duracion'], note: ['notes', 'note', 'notas', 'nota'], no: ['#', 'no', 'no.', 'n', 'nº', 'n°'],
};
const columnOf = (c: string) => Object.keys(HEAD).find((k) => HEAD[k].includes(c.toLowerCase())) ?? '';
/** A row of a table whose columns had names. What isn't what its column says goes to the note. */
function parseCells(cells: string[], cols: string[]): Read {
  const f: Found = { len: null, key: '', bpm: null }, note: string[] = [];
  let title = '';
  cells.forEach((c, i) => {
    const col = cols[i];
    if (!c || (col === 'no' && /^\d+[.)]?$/.test(c))) return;
    if (col === 'title' && !title) title = c;
    else if (col === 'key' && !f.key && c.length <= MAX.key) f.key = c;
    else if (col === 'bpm' && f.bpm === null && tempo(c, true) !== null) f.bpm = tempo(c, true);
    else if (col === 'len' && f.len === null && time(c)) f.len = time(c);
    else note.push(c);
  });
  return { title: title || note.shift() || f.key, ...f, note: note.join(' · ') };
}

/** How our own copies say how long a set is (sheet.ts, lasts), in the three languages. */
const NO_LENGTH = String.raw`\d{1,3} (?:songs? ha(?:s|ve) no length|brano è senza durata|brani sono senza durata|canción no tiene duración|canciones no tienen duración)`;
const LASTS = String.raw`\((?:\d+:\d\d(?::\d\d)?(?:, ${NO_LENGTH})?|${NO_LENGTH})\)`;
const SET = new RegExp(String.raw`^set\s+(\d{1,2})\s*(?:[:.–—-]\s*(.*?))?\s*(${LASTS})?\s*:?$`, 'i');
const ENCORE = /^(?:encores?|bis|bises)\s*:?$/i;
const REST = /^(?:break|pausa|descanso)\s*[,:]?\s+(\d{1,3})\s*(?:min|minutes|minuti|minutos|m|')\.?$/i;

/** The number before a title: "1. ", "1) ", "1 - ", or in a cell of its own. */
const NUMBER = /^(\d{1,3})(?:[.)]\s+|\s?[-–—]\s+|\t\s*)(?=\S)/;
/** What a line is on its own, when a table around it left the other cells empty. */
const onlyOf = (l: string) => { const full = cellsOf(l).filter(Boolean); return full.length === 1 ? full[0] : l.trim(); };
/** The names of a table's columns: only with its cells apart, as "Song · Time" may be a song. */
const isHeads = (l: string) => { const n = l.includes('\t') ? cellsOf(l, true).map(columnOf) : []; return n.includes('title') && n.filter(Boolean).length > 1; };

/**
 * The band and the event, when the paste opens with them: only when it is, to
 * the letter, what this page copies (sheet.ts, topOf). One line or two and an
 * empty one, or the event alone and two empty ones; then a set with how long it lasts, and straight after it song 1 or the names
 * of the columns. Anything else up there is a song.
 */
function headOf(rows: string[]): string[] {
  const at = rows.findIndex((l) => l.length <= LONG && SET.test(onlyOf(l))), over = rows.slice(0, Math.max(0, at)).map((l) => bare(l.trim())), shape = over.map((l) => (l ? 'x' : '-')).join('');
  if (!/^(?:xx?-|x--)$/.test(shape) || !SET.exec(onlyOf(rows[at]))![3]) return [];
  const next = rows.slice(at + 1).filter((l, i) => i || !ENCORE.test(l.trim()))[0] ?? '';
  return /^1\. /.test(next.trim()) || isHeads(next) ? (shape === 'x--' ? ['', over[0]] : over.filter(Boolean)) : [];
}

export function parseList(text: string): Item[] {
  // One space where there were many: a long run of them would keep the readers below busy for minutes.
  const rows = text.split(/\r\n?|\n/).map((l) => l.replace(/[^\S\t]+/g, ' ')), all = rows.filter((l) => l.trim());
  const over = headOf(rows), lines = all.slice(over.filter(Boolean).length);
  // "1 Title", with nothing after the number, counts as numbering only when the whole list counts up like that.
  const counts = lines.filter((l) => l.length <= LONG && !SET.test(l.trim()) && !ENCORE.test(l.trim()) && !REST.test(l.trim())).map((l) => Number(/^ ?(\d{1,3}) \S/.exec(l)?.[1]));
  const counting = counts.length > 2 && counts.every((n, i) => n === (i ? counts[i - 1] + 1 : 1));
  let cols: string[] | null = null, count = 0;
  const read = lines.flatMap((row, i): Item[] => {
    const l = row.trim();
    if (l.length > LONG) return [{ left: l }];
    const only = onlyOf(row), set = SET.exec(only), rest = REST.exec(only);
    if (set) { count = 0; return [{ set: set[2] ?? '', raw: only }]; }
    if (ENCORE.test(only)) return [{ encore: true, raw: only }];
    // A break is what stands between two sets; anywhere else it would not show.
    if (rest) return [Number(rest[1]) <= MAX.rest && SET.test(onlyOf((lines[i + 1] ?? '').slice(0, LONG))) ? { rest: Number(rest[1]), raw: only } : { left: only }];
    if (isHeads(row) && lines[i + 1]?.includes('\t')) { cols = cellsOf(row, true).map(columnOf); return []; }
    // Numbers go only while they count: "22. Hours" may be a title.
    const no = NUMBER.exec(l) ?? (counting ? /^(\d{1,3})\s+/.exec(l) : null), n = Number(no?.[1]);
    const goes = !!no && (n === count + 1 || n === 1);
    if (goes) count = n;
    const body = goes ? l.slice(no[0].length) : l.replace(/^[-–•*]\s+(?=\S)/, '');
    const table = !!cols && row.includes('\t'), r = table ? parseCells(cellsOf(row, true), cols!) : parseLine(body);
    // Without its number, which only counts in its place, and without the columns a table's row leans on.
    if (!r.title) return [{ left: l }];
    const raw = table ? asLine(r) : body;
    return [[...r.title].length > MAX.title || [...r.note].length > MAX.note ? { left: raw } : { ...r, raw }];
  });
  return over.length ? [{ head: over }, ...read] : read;
}
/** What the paste did, in a few words. */
export const heard = (r: { songs: number; sets: number; left: string[] }, say: Say) =>
  r.left.length ? say(r.left.length === 1 ? '1 line didn’t fit: it’s still in the box.' : `${r.left.length} lines didn’t fit: they’re still in the box.`)
    : say(r.songs === 1 ? '1 song added' : `${r.songs} songs added`);
