import { chordRow, isChordToken } from '@/lib/lyrics';
import { hasVoiceMarkers, normalizeVoiceLines, stripVoiceMarkers, wordVoices, type VoicePart } from '@/lib/voiceParts';
import type { Ink } from './inks';

/**
 * The words of a song and what sits on them, while they are written
 * (Repertoire 2.0, block 4). The text on screen is the words alone; each chord,
 * voice, sign and colour is a token with a place, and follows its word through
 * typing, autocorrect, dictation, a cut and a paste. A line nobody touched goes
 * back out byte for byte as it came in (`compose`). The box that writes them:
 * songs/editor/useWordsBox.
 */

/** A chord and where it sits in the words. `soft`: it was at a word's start, so it goes back to one if letters are typed in front. `lost`: its word was deleted; the next word typed there takes it, else it goes. */
export interface Tok {
  o: number;
  c: string;
  soft?: boolean;
  lost?: boolean;
  /** It was in a line of chords where words were typed later: it doesn't need a word to stay. */
  row?: boolean;
  /** A band sign: it goes with its word, and is never written in the words. */
  sign?: { t?: string; hold?: boolean };
  /** The band's colour on its word (`c`) and on its chord (`k`): it goes with them too. */
  tint?: { c?: Ink; k?: Ink };
  /** Who sings the word, on every word of a line that has a part marked (`lead` too: a new word takes its neighbours'). */
  voice?: VoicePart;
}
export interface Model {
  plain: string;
  toks: Tok[];
}
const CH = /\[([^[\]\s]{1,16})\]/g;
const space = (c: string | undefined) => c === undefined || /\s/.test(c);
const kindOf = (t: Tok): 'c' | 's' | 't' | 'v' => (t.sign ? 's' : t.tint ? 't' : t.voice ? 'v' : 'c');

/** A line of chords (♪, or nothing else on it) stays as it is written: it has no words to put them on. */
const asWritten = (line: string) => /^\s*♪/.test(line) || !!chordRow(line);

/** "[Am]Hello [G]you" → "Hello you" + chords. */
export function read(text: string): Model {
  const toks: Tok[] = [];
  const out: string[] = [];
  let at = 0;
  for (const line of text.split('\n')) {
    let plain = '';
    const found: Tok[] = [];
    let last = 0;
    if (line.includes('[') && !asWritten(line)) {
      for (const m of line.matchAll(CH)) {
        if (!isChordToken(m[1])) continue;
        plain += line.slice(last, m.index);
        found.push({ o: at + plain.length, c: m[1] });
        last = m.index! + m[0].length;
      }
    }
    plain += line.slice(last);
    if (/[\p{L}\p{N}]/u.test(plain)) toks.push(...found);
    else plain = line;
    out.push(plain);
    at += plain.length + 1;
  }
  return { plain: out.join('\n'), toks };
}

/** The song's text as stored → the words, with their chords and who sings them. */
export function open(text: string): Model {
  // A text box only knows "\n": the line ends of the stored text come back in `compose`.
  const m = read(stripVoiceMarkers(text.replace(/\r\n?/g, '\n')));
  if (!hasVoiceMarkers(text)) return m;
  const plains = m.plain.split('\n');
  let at = 0;
  normalizeVoiceLines(text.replace(/\r\n?/g, '\n').split('\n')).forEach((line, i) => {
    if (hasVoiceMarkers(line)) {
      const voices = wordVoices(line);
      [...plains[i].matchAll(/\S+/g)].forEach((w, k) => m.toks.push({ o: at + w.index!, c: '', soft: true, voice: voices[k] ?? 'lead' }));
    }
    at += plains[i].length + 1;
  });
  return m;
}

export function write({ plain, toks }: Model): string {
  let s = '';
  let last = 0;
  for (const t of placed({ plain, toks })) {
    if (kindOf(t) !== 'c') continue;
    s += plain.slice(last, t.o) + `[${t.c}]`;
    last = t.o;
  }
  return s + plain.slice(last);
}

/** The chords as they read now, each on its word. */
export function placed({ plain, toks }: Model): Tok[] {
  return toks
    .filter((t) => !t.lost)
    .map((t) => {
      let o = t.o;
      if (t.soft && !space(plain[o - 1])) while (!space(plain[o - 1])) o--;
      return { ...t, o };
    })
    .sort((a, b) => a.o - b.o);
}

/** Who sings each word of each line; null where the line has no part marked. */
export function voicesOf(m: Model): (VoicePart[] | null)[] {
  const marks = placed(m).filter((t) => t.voice);
  let at = 0;
  let k = 0;
  return m.plain.split('\n').map((line) => {
    const from = at;
    at += line.length + 1;
    const mine: Tok[] = [];
    while (k < marks.length && marks[k].o < at) mine.push(marks[k++]);
    if (!mine.length || /^\s{0,3}#{1,6}\s/.test(line) || asWritten(line)) return null;
    const given = [...line.matchAll(/\S+/g)].map((w) => mine.find((t) => t.o >= from + w.index! && t.o < from + w.index! + w[0].length)?.voice ?? null);
    // A word written among them sings with the one before it (the first: with the one after).
    const first = given.find((v) => v) ?? null;
    let last = first;
    return given.map((v) => (last = v ?? last) ?? 'lead');
  });
}

/** A line's chords as written, with who sings each word put back around them. */
function markLine(line: string, voices: VoicePart[]): string {
  const cuts: { at: number; s: string }[] = [];
  let k = 0;
  const free = line.replace(CH, (all, c: string) => (isChordToken(c) ? '\u0000'.repeat(all.length) : all));
  // A word may have chords inside it: they don't end it.
  for (const w of free.matchAll(/[^\s]+/g)) {
    if (!w[0].replace(/\u0000/g, '')) continue;
    const v = voices[k] ?? 'lead';
    if (v !== 'lead' && voices[k - 1] !== v) cuts.push({ at: w.index!, s: `{${v}}` });
    if (v !== 'lead' && voices[k + 1] !== v) cuts.push({ at: w.index! + w[0].length, s: `{/${v}}` });
    k++;
  }
  let out = '';
  let last = 0;
  for (const c of cuts) {
    out += line.slice(last, c.at) + c.s;
    last = c.at;
  }
  return out + line.slice(last);
}

/**
 * The text's lines, each to be edited without a thought for the others: a part
 * that runs over several lines is closed on each. The rest as it is stored.
 */
export function ownLines(text: string): string[] {
  const raw = text.split('\n');
  if (!hasVoiceMarkers(text)) return raw;
  const tidy = normalizeVoiceLines(raw);
  return raw.map((line, i) => {
    const [alone, next] = normalizeVoiceLines([line, 'x']);
    return alone === tidy[i] && next === 'x' ? line : tidy[i];
  });
}

/**
 * The song's text after an edit: `text` and `was` are the text before it and
 * its words. Lines that read the same go back exactly as they were stored.
 */
export function compose(text: string, was: Model, now: Model): string {
  const raw = ownLines(text);
  const lines = (m: Model) => {
    const v = voicesOf(m);
    return write(m).split('\n').map((line, i) => ({ line, voices: v[i], key: `${v[i]?.join() ?? ''}|${line}` }));
  };
  const a = lines(was);
  const b = lines(now);
  const out = b.map((x) => (x.voices ? markLine(x.line, x.voices) : x.line));
  if (raw.length !== a.length) return out.join('\n');
  let s = 0;
  while (s < a.length && s < b.length && a[s].key === b[s].key) out[s] = raw[s++];
  for (let i = a.length - 1, j = b.length - 1; i >= s && j >= s && a[i].key === b[j].key; i--, j--) out[j] = raw[i];
  return out.join('\n');
}

// ── One edit ───────────────────────────────────────────────────────────────

interface Word {
  s: number;
  e: number;
  /** As compared: case, accents' form and the punctuation around it don't make another word. */
  text: string;
  line: number;
  n: number;
}
const wordsIn = (seg: string, at: number): Word[] => {
  const out: Word[] = [];
  let from = 0;
  seg.split('\n').forEach((l, line) => {
    [...l.matchAll(/\S+/g)].forEach((w, n) =>
      out.push({ s: at + from + w.index!, e: at + from + w.index! + w[0].length, text: w[0].normalize('NFC').toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') || w[0], line, n }),
    );
    from += l.length + 1;
  });
  return out;
};
/** How much two words look alike, 0…1: "sing" and "singing" do, "rail" and "and" don't. */
const alike = (a: string, b: string): number => {
  if (a === b) return 1;
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let s = 0;
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  return (p + s) / Math.max(a.length, b.length);
};
/**
 * Which new word each old word became (−1: none). In order: the same words
 * first, then the ones that look alike, then what stands in their place. A
 * different text altogether goes by line and by word.
 */
function became(old: Word[], now: Word[]): number[] {
  const place = () => old.map((w) => now.findIndex((x) => x.line === w.line && x.n === w.n));
  if (!old.length || !now.length) return old.map(() => -1);
  const m = now.length + 1;
  if (old.length * m > 4_000_000) return place();
  const score = (a: Word, b: Word) => {
    const k = alike(a.text, b.text);
    return (k === 1 ? 4 : k >= 0.5 ? 1 + k : 0.2) + (a.line === b.line && a.n === b.n ? 0.05 : 0);
  };
  const best = new Float32Array((old.length + 1) * m);
  for (let i = old.length - 1; i >= 0; i--)
    for (let j = now.length - 1; j >= 0; j--) best[i * m + j] = Math.max(best[(i + 1) * m + j + 1] + score(old[i], now[j]), best[(i + 1) * m + j], best[i * m + j + 1]);
  const out = old.map(() => -1);
  let same = 0;
  for (let i = 0, j = 0; i < old.length && j < now.length; ) {
    const here = best[i * m + j];
    if (Math.abs(here - (best[(i + 1) * m + j + 1] + score(old[i], now[j]))) < 1e-3) {
      out[i] = j;
      if (alike(old[i].text, now[j].text) >= 0.5) same++;
      i++;
      j++;
    } else if (best[(i + 1) * m + j] >= best[i * m + j + 1]) i++;
    else j++;
  }
  if (old.length > 3 && same < old.length * 0.3) return place();
  // "alot" → "a lot": one word became two, its chord goes on the first.
  out.forEach((j, i) => {
    let whole = now[j]?.text ?? '';
    for (let k = j - 1; k >= 0 && !out.includes(k) && old[i].text.endsWith(now[k].text + whole); k--) {
      whole = now[k].text + whole;
      out[i] = k;
    }
  });
  return out;
}

export interface Edited extends Model {
  caret: number;
}
export interface HowEdited {
  /** What was pasted has chords or voices of its own (places in `next`): they win over the ones it replaces. */
  add?: Tok[];
  /** The keyboard is still composing: a chord in brackets waits, the text under its hands must not change. */
  composing?: boolean;
}

/** One edit of the words (typing, autocorrect, dictation, a cut, a paste): the chords follow. `caret`: where it ended. */
export function change(m: Model, next: string, caret: number, { add = [], composing = false }: HowEdited = {}): Edited {
  const old = m.plain;
  // All of it cleared: a new text starts with no chords of the old one.
  if (!next.trim()) return { plain: next, toks: [], caret };
  let s = next.length - caret;
  if (s < 0 || s > old.length || old.slice(old.length - s) !== next.slice(caret)) {
    s = 0;
    while (s < Math.min(old.length, next.length) && old[old.length - 1 - s] === next[next.length - 1 - s]) s++;
  }
  let p = 0;
  while (p < Math.min(old.length - s, next.length - s) && old[p] === next[p]) p++;
  const end = old.length - s;
  const ins = next.slice(p, next.length - s);
  const by = ins.length - (end - p);
  const cut = end > p;
  const word = /\S/.test(ins);
  // A chord of a line of chords doesn't need its word, but it goes with its line.
  const stays = (t: Tok) => !!t.row && !old.slice(p, end).includes('\n');
  const replaces = new Set(add.map(kindOf));
  const from = (t: Tok) => t.soft || (space(old[t.o - 1]) && !space(old[t.o]));

  // Words put in the place of others: each old word finds the one it became.
  let moved: ((t: Tok) => Tok | null) | null = null;
  if (cut && word) {
    let a = p;
    // The words at its two ends are in it only if it touched them: a space on both sides leaves them alone.
    if (!space(old[p]) || !space(ins[0])) while (a > 0 && !space(old[a - 1])) a--;
    let e = 0;
    if (!space(old[end - 1]) || !space(ins[ins.length - 1])) while (!space(old[end + e])) e++;
    const was = wordsIn(old.slice(a, end + e), a);
    const now = wordsIn(next.slice(a, p + ins.length + e), a);
    const to = became(was, now);
    moved = (t) => {
      const at = t.soft && !t.lost ? placed({ plain: old, toks: [t] })[0].o : t.o;
      const i = was.findIndex((w) => at >= w.s && at < w.e);
      if (i < 0) {
        // On its own after a word: it stays after the one that word became.
        const k = was.findIndex((w) => w.e <= at && !/[^ \t]/.test(old.slice(w.e, at)));
        const w = k < 0 || at < p || at >= end ? undefined : now[to[k]];
        return w ? { ...t, o: w.e } : null;
      }
      const w = now[to[i]];
      if (!w) return { ...t, o: Math.min(at, p + ins.length), lost: !stays(t) };
      // Inside a word it keeps its letter, or the nearest one.
      const o = at === was[i].s ? w.s : at < p ? at : at >= end && at + by < w.e ? at + by : Math.min(w.s + (at - was[i].s), w.e - 1);
      return { ...t, o, soft: at === was[i].s || t.soft };
    };
  }

  // The new word takes one of each kind back.
  const got = { c: false, s: false, t: false, v: false };
  let toks = m.toks.map((t): Tok | null => {
    const kind = kindOf(t);
    const own = replaces.has(kind);
    const inside = t.o >= p && (cut ? t.o < end : t.lost);
    if (own && inside) return null;
    if (t.lost) {
      if (t.o < p) return t;
      if (t.o > end) return { ...t, o: t.o + by };
      if (!word || space(ins[0]) || got[kind]) return { ...t, o: p };
      got[kind] = true;
      return { ...t, o: p, lost: false, soft: true };
    }
    if (moved) {
      const to = moved(t);
      if (to) return to;
    }
    if (t.o < p) return t;
    if (t.o > end || (cut && t.o === end)) return { ...t, o: t.o + by, soft: from(t) };
    if (!cut) {
      // After the last letter of a word that grows ("Hello" + "s"): it stays after it.
      if (space(old[t.o]) && !space(old[t.o - 1]) && !space(ins[0])) return { ...t, o: t.o + ins.search(/\s|$/) };
      return space(old[t.o]) ? t : { ...t, o: t.o + by, soft: from(t) };
    }
    if (word) return { ...t, o: p, lost: old.slice(p, end).includes('\n') };
    // On its own at the end of a line, and only what comes after the line is gone: nothing under it changed.
    if (t.o === p && old[p] === '\n' && p > 0 && old[p - 1] !== '\n') return t;
    // The front of its word is gone, or its end: what is left keeps it.
    if (!space(old[end]) && !/\s/.test(old.slice(t.o, end))) return { ...t, o: p + ins.length, soft: from(t) };
    if (!space(old[p - 1]) && !/\s/.test(old.slice(p, t.o)) && !space(old[t.o])) return { ...t, o: p - 1 };
    return stays(t) ? { ...t, o: p } : { ...t, o: p, lost: true };
  }).filter((t): t is Tok => !!t);
  if (add.length) toks = [...toks, ...add];

  // Chords typed or pasted in brackets go up onto their word.
  const r = composing ? { plain: next, toks: [] as Tok[] } : read(next);
  if (!r.toks.length) return { plain: next, toks, caret };
  const cuts: [number, number][] = [];
  let shift = 0;
  for (const t of r.toks) {
    const n = t.c.length + 2;
    cuts.push([t.o + shift, n]);
    shift += n;
  }
  const b = old.indexOf('\n', p);
  const row = asWritten(old.slice(old.lastIndexOf('\n', p - 1) + 1, b < 0 ? old.length : b));
  const map = (o: number) => o - cuts.reduce((a, [x, n]) => a + Math.max(0, Math.min(n, o - x)), 0);
  return { plain: r.plain, toks: [...toks.map((t) => ({ ...t, o: map(t.o) })), ...r.toks.map((t) => (row ? { ...t, row } : t))], caret: map(caret) };
}

/** Text with chords (and voices) put over a selection: what it brings goes where it lands. `over`: the signs and colors its words had. */
export function paste(m: Model, from: number, to: number, text: string, over: Tok[] = []): Edited {
  const got = open(text);
  const next = m.plain.slice(0, from) + got.plain + m.plain.slice(to);
  return change(m, next, from + got.plain.length, { add: [...got.toks, ...over].map((t) => ({ ...t, o: t.o + from })) });
}

/** What a selection holds, chords and voices with it: cut or copied here, it is pasted back whole. */
export function taken(m: Model, from: number, to: number): string {
  const toks = placed(m)
    .filter((t) => (kindOf(t) === 'c' || t.voice) && t.o >= from && t.o < to)
    .map((t) => ({ ...t, o: t.o - from }));
  const part = { plain: m.plain.slice(from, to), toks };
  return compose('', { plain: '', toks: [] }, part);
}

const everyChord = (text: string) => [...text.matchAll(CH)].map((m) => m[1]).filter(isChordToken);

/**
 * Words brought in from outside (a paste, a file) in place of the song's. With
 * no chords of their own and mostly the lines the song has, the song's chords
 * stay on them. `lost`: the chords that have no word any more.
 */
export function replaceWords(text: string, next: string): { text: string; lost: string[] } {
  const had = everyChord(text);
  if (!had.length || everyChord(next).length) return { text: next, lost: [] };
  const was = open(text);
  const now = open(next);
  const line = (l: string) => wordsIn(l, 0).map((w) => w.text).join(' ');
  const there = new Set(now.plain.split('\n').map(line));
  const lines = was.plain.split('\n').filter((l) => !asWritten(l) && !l.startsWith('# ')).map(line).filter(Boolean);
  if (lines.filter((l) => there.has(l)).length * 2 < lines.length) return { text: next, lost: [...new Set(had)] };
  // Who sings: the new text's own marks, when it has some.
  const e = change(was, now.plain, now.plain.length, { add: now.toks });
  const out = compose(next, now, { plain: e.plain, toks: e.toks.filter((t) => !t.lost) });
  const lost = everyChord(text);
  for (const c of everyChord(out)) if (lost.includes(c)) lost.splice(lost.indexOf(c), 1);
  return { text: out, lost: [...new Set(lost)] };
}

/** A section's name on its own line, at the caret. */
export function section(plain: string, caret: number, name: string): { next: string; caret: number } {
  const a = plain.lastIndexOf('\n', caret - 1) + 1;
  const b0 = plain.indexOf('\n', caret);
  const b = b0 < 0 ? plain.length : b0;
  const line = plain.slice(a, b);
  const used = [...plain.matchAll(/^# Verse(?: (\d+))?$/gm)].map((m) => Number(m[1] || 1));
  const head = `# ${name === 'Verse' ? `Verse ${Math.max(0, ...used) + 1}` : name}`;
  if (line.startsWith('# ')) return { next: plain.slice(0, a) + head + plain.slice(b), caret: a + head.length };
  const before = plain.slice(0, a);
  const gap = before && !/\n\n$/.test(before) ? '\n' : '';
  const put = gap + head + '\n';
  return { next: before + put + plain.slice(a), caret: a + put.length };
}
