import { parseXmlData, type XmlElement } from './xmlData';

/**
 * A few bars on the staff inside the chord chart: a lick, an obbligato.
 *
 * Kept as MusicXML, like a score, on the bar it starts from. The simple editor
 * reads and writes one line of notes; anything richer comes from a file, is
 * drawn and transposed the same way, and is left as it is.
 *
 * In the editor a note is a place, a length and a height. What is empty is a
 * rest, so every bar always adds up.
 */
export interface Phrase {
  xml: string;
  /** How many bars it covers, from the one that carries it. */
  bars: number;
  /** Who plays it: "Guitar". */
  name: string;
  /** Semitones from the key it is written in to the chart's. */
  up?: number;
}
/** `t` and `len` in ticks, 12 to the quarter. `p`: letter and octave (C4 = 28). `a`: its own sharp, flat or natural; none, the key's. */
export interface Note { t: number; len: number; p: number; a?: number }
export type Clef = 'G' | 'F' | 'drums';
export interface Staff { bars: number; beats: number; type: number; fifths: number; clef: Clef; /** Written to sounding (a B♭ trumpet: -2). */ tr?: number }

export const QUARTER = 12, MAX_BARS = 4;
/** Whole, half, quarter, eighth, sixteenth. */
export const LENGTHS = [48, 24, 12, 6, 3];
const NAMES: Record<number, string> = { 48: 'whole', 24: 'half', 12: 'quarter', 6: 'eighth', 3: '16th' };
export const barLen = (s: Staff) => (s.beats * 48) / s.type;
export const total = (s: Staff) => s.bars * barLen(s);
const compound = (s: Staff) => s.type === 8 && s.beats % 3 === 0;
export const canTriplet = (s: Staff, len: number) => len <= 12 && !compound(s);
export const tripletOf = (len: number) => (len * 2) / 3;
const isTri = (len: number) => len % 3 !== 0;
const mod = (n: number, m: number) => ((n % m) + m) % m;
const over = (n: Note, a: number, b: number) => n.t < b && n.t + n.len > a;
const sorted = (l: Note[]) => [...l].sort((a, b) => a.t - b.t);

/* Heights */
const NATURAL = [0, 2, 4, 5, 7, 9, 11], SHARPS = [3, 0, 4, 1, 5, 2, 6], STEPS = 'CDEFGAB';
export const keyAlter = (fifths: number, p: number) => (fifths > 0 ? +SHARPS.slice(0, fifths).includes(mod(p, 7)) : fifths < 0 ? -SHARPS.slice(7 + fifths).includes(mod(p, 7)) || 0 : 0);
export const alterOf = (n: Pick<Note, 'p' | 'a'>, fifths: number) => n.a ?? keyAlter(fifths, n.p);
export const midi = (n: Pick<Note, 'p' | 'a'>, fifths: number) => 12 * (Math.floor(n.p / 7) + 1) + NATURAL[mod(n.p, 7)] + alterOf(n, fifths);
export const pitchName = (n: Note, fifths: number) => STEPS[mod(n.p, 7)] + ({ '-2': '𝄫', '-1': '♭', 0: '', 1: '♯', 2: '𝄪' }[alterOf(n, fifths)] ?? '') + Math.floor(n.p / 7);
/** A key of the piano, spelled for the song's key. */
export const spell = (m: number, fifths: number): Pick<Note, 'p' | 'a'> => {
  const near = Array.from({ length: 5 }, (_, i) => Math.floor(((m - 12) * 7) / 12) - 2 + i);
  const own = near.find((p) => midi({ p }, fifths) === m); if (own != null) return { p: own };
  const a = [0, fifths < 0 ? -1 : 1].find((x) => near.some((p) => midi({ p, a: x }, fifths) === m))!;
  return { p: near.find((p) => midi({ p, a }, fifths) === m)!, a };
};
/** The chart's key ("G", "Bb", "F#-") as sharps (+) or flats (-). */
export const fifthsOf = (key?: string | null) => {
  const m = key?.match(/^([A-G])([b#]?)(.*)$/); if (!m) return 0;
  const n = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, F: -1 }[m[1] as 'C'] + (m[2] === '#' ? 7 : m[2] === 'b' ? -7 : 0) - (/^(-|m(?!aj))/.test(m[3]) ? 3 : 0);
  return n > 7 ? n - 12 : n < -7 ? n + 12 : n;
};
export const fold = (n: number) => { const x = mod(n, 12); return x > 6 ? x - 12 : x; };
const keyUp = (fifths: number, up: number) => { const x = mod(fifths + up * 7, 12); return x > 6 ? x - 12 : x; };
/** The same notes in another key. */
export function moveNotes(notes: Note[], staff: Staff, up: number): { notes: Note[]; staff: Staff } {
  if (!up || staff.clef === 'drums') return { notes, staff };
  const to = keyUp(staff.fifths, up), d0 = mod((to - staff.fifths) * 4, 7), d = [d0 - 14, d0 - 7, d0, d0 + 7, d0 + 14].sort((a, b) => Math.abs(a * 12 - up * 7) - Math.abs(b * 12 - up * 7))[0];
  return { staff: { ...staff, fifths: to }, notes: notes.map((n) => { const m = midi(n, staff.fifths) + up, p = n.p + d, a = m - midi({ p, a: 0 }, to); return Math.abs(a) > 1 ? { t: n.t, len: n.len, ...spell(m, to) } : { t: n.t, len: n.len, p, ...(a === keyAlter(to, p) ? {} : { a }) }; }) };
}

/* Triplets: three in the time of two, inside one beat, or two beats when quarters cross the middle. */
interface Group { t: number; size: number }
function groups(notes: Note[], s: Staff): Group[] {
  const B = barLen(s), tri = notes.filter((n) => isTri(n.len)), out: Group[] = [];
  const at = (n: Note, w: number) => Math.floor(n.t / B) * B + Math.floor((n.t % B) / w) * w;
  const inside = (n: Note) => out.some((g) => n.t >= g.t && n.t < g.t + g.size), add = (g: Group) => { if (!out.some((x) => x.t === g.t)) out.push(g); };
  for (const n of tri) if (n.t + n.len > at(n, 12) + 12) add({ t: at(n, 24), size: 24 });
  for (const n of tri) if (!inside(n)) {
    const b = at(n, 12), mates = tri.filter((x) => over(x, b, b + 12)), h = at(n, 6);
    if (mates.every((x) => x.len === 2 && x.t >= h && x.t < h + 6)) add({ t: h, size: 6 }); else add({ t: b, size: 12 });
  }
  return out.sort((a, b) => a.t - b.t);
}

/* Writing */
/** Where a note of this length can start, from here on. Null: not in this bar's beats. */
export function snap(notes: Note[], s: Staff, t: number, len: number): number | null {
  const g = groups(notes, s).find((x) => t > x.t && t < x.t + x.size), B = barLen(s);
  if (!isTri(len)) { const at = t % 3 ? (g ? g.t + g.size : Math.ceil(t / 12) * 12) : t; return at + len <= total(s) ? at : null; }
  let at = t; const w = len === 2 ? 6 : 12;
  if (!(g && (t % B) % (len === 2 ? 2 : 4) === 0) && (at % B) % w) at += w - ((at % B) % w);
  const x = at % B; if (at + len > total(s) || x + len > B || (Math.floor(x / 12) !== Math.floor((x + len - 1) / 12) && Math.floor(x / 24) !== Math.floor((x + len - 1) / 24))) return null;
  return at;
}
/** Empties a stretch: notes that start in it go, one that runs into it stops there. A broken triplet goes whole. */
export function clear(notes: Note[], s: Staff, a: number, b: number, tri = false): Note[] {
  const broken = tri ? [] : groups(notes, s).filter((g) => a < g.t + g.size && b > g.t);
  return notes.flatMap((n) => (isTri(n.len) && broken.some((g) => n.t >= g.t && n.t < g.t + g.size) ? [] : !over(n, a, b) ? [n] : n.t < a && !isTri(n.len) && (a - n.t) % 3 === 0 ? [{ ...n, len: a - n.t }] : []));
}
/** Writes a note over whatever is there. */
export function place(notes: Note[], s: Staff, n: Note): Note[] {
  if (!isTri(n.len)) return sorted([...clear(notes, s, n.t, n.t + n.len), n]);
  const rest = clear(notes, s, n.t, n.t + n.len, true), g = groups([...rest.filter((x) => isTri(x.len)), n], s).find((x) => n.t >= x.t && n.t < x.t + x.size)!;
  return sorted([...rest.flatMap((x) => (isTri(x.len) || !over(x, g.t, g.t + g.size) ? [x] : x.t < g.t ? [{ ...x, len: g.t - x.t }] : [])), n]);
}
/** The first empty place of a bar, or null when it is full. */
export function free(notes: Note[], s: Staff, bar: number): number | null {
  const B = barLen(s); let t = bar * B;
  for (const n of sorted(notes)) if (n.t <= t && n.t + n.len > t) t = n.t + n.len;
  return t < (bar + 1) * B ? t : null;
}
/** In a bar, a letter keeps the sharp, flat or natural it was given. */
export const carried = (notes: Note[], s: Staff, t: number, p: number) => sorted(notes).filter((n) => n.p === p && n.t < t && Math.floor(n.t / barLen(s)) === Math.floor(t / barLen(s))).pop()?.a;
export const fitTo = (notes: Note[], s: Staff): Note[] => notes.flatMap((n) => (n.t >= total(s) ? [] : n.t + n.len > total(s) ? (isTri(n.len) ? [] : [{ ...n, len: total(s) - n.t }]) : [n]));

/* To MusicXML */
interface Piece { t: number; len: number; tri?: Group; note?: Note; from?: boolean; to?: boolean; whole?: boolean }
const PLAIN = [48, 36, 24, 18, 12, 9, 6, 3];
/** Every bar, filled: notes cut where a bar ends, rests in between. */
export function pieces(notes: Note[], s: Staff): Piece[][] {
  const B = barLen(s), beat = compound(s) ? 18 : 12, all = sorted(notes), gs = groups(all, s);
  return Array.from({ length: s.bars }, (_, bar) => {
    const a = bar * B, b = a + B, out: Piece[] = [], here = all.filter((n) => over(n, a, b));
    if (!here.length) return [{ t: a, len: B, whole: true }];
    const rest = (from: number, to: number, tri?: Group) => { let t = from; while (t < to) {
      const x = t - a, left = to - t;
      const len = tri ? [8, 4, 2].find((l) => l <= left && (l < 8 || (t - tri.t) % 8 === 0 || left === 8) && (l !== 4 || (t - tri.t) % 4 === 0))! : (compound(s) ? [36, 18, 12, 6, 3] : [48, 24, 12, 6, 3]).find((l) => l <= left && x % (l === 12 && compound(s) ? 18 : l) === 0)!;
      out.push({ t, len, tri }); t += len; } };
    let t = a;
    const upTo = (to: number) => { while (t < to) { const g = gs.find((x) => t >= x.t && t < x.t + x.size), n = gs.find((x) => x.t > t && x.t < to); const e = Math.min(to, g ? g.t + g.size : n ? n.t : to); rest(t, e, g); t = e; } };
    for (const n of here) {
      const from = Math.max(a, n.t), end = Math.min(b, n.t + n.len), g = isTri(n.len) ? gs.find((x) => n.t >= x.t && n.t < x.t + x.size) : undefined;
      upTo(from);
      while (t < end) {
        const left = end - t, off = (t - a) % beat;
        const len = g || PLAIN.includes(left) ? left : off && left > beat - off && PLAIN.includes(beat - off) ? beat - off : PLAIN.find((l) => l <= left)!;
        out.push({ t, len, tri: g, note: n, from: t > n.t, to: t + len < n.t + n.len }); t += len;
      }
    }
    upTo(b); return out;
  });
}
const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const typeOf = (p: Piece): [string, boolean] => { const l = p.tri ? p.len * 1.5 : p.len; return NAMES[l] ? [NAMES[l], false] : [NAMES[(l * 2) / 3], true]; };
const small = (p: Piece) => (p.note ? +(typeOf(p)[0] === 'eighth') + 2 * +(typeOf(p)[0] === '16th') : 0);
export function toXml(notes: Note[], s: Staff, name: string): string {
  const drums = s.clef === 'drums', beat = compound(s) ? 18 : 12, B = barLen(s);
  const attrs = `<attributes><divisions>12</divisions><key><fifths>${drums ? 0 : s.fifths}</fifths></key><time><beats>${s.beats}</beats><beat-type>${s.type}</beat-type></time>${drums ? '<clef><sign>percussion</sign></clef><staff-details><staff-lines>1</staff-lines></staff-details>' : `<clef><sign>${s.clef}</sign><line>${s.clef === 'G' ? 2 : 4}</line></clef>${s.tr ? `<transpose><chromatic>${s.tr}</chromatic></transpose>` : ''}`}</attributes>`;
  const body = pieces(notes, s).map((ps, bar) => {
    // Beams: what is shorter than a quarter, joined inside its beat.
    const beams = ps.map(() => ''), key = (p: Piece) => (p.tri ? `g${p.tri.t}` : `b${Math.floor(((p.t % B) + 1e-6) / beat)}`);
    for (let i = 0; i < ps.length; ) { let j = i; while (j < ps.length && small(ps[j]) && key(ps[j]) === key(ps[i])) j++; if (j - i > 1) for (let k = i; k < j; k++) {
      beams[k] = `<beam number="1">${k === i ? 'begin' : k === j - 1 ? 'end' : 'continue'}</beam>`;
      if (small(ps[k]) === 2) { const l = k > i && small(ps[k - 1]) === 2, r = k < j - 1 && small(ps[k + 1]) === 2; beams[k] += `<beam number="2">${l && r ? 'continue' : r ? 'begin' : l ? 'end' : k === i ? 'forward hook' : 'backward hook'}</beam>`; }
    } i = Math.max(j, i + 1); }
    return `<measure number="${bar + 1}">${bar ? '' : attrs}${ps.map((p, i) => {
      if (p.whole) return `<note><rest measure="yes"/><duration>${p.len}</duration><voice>1</voice></note>`;
      const [type, dot] = typeOf(p), n = p.note, first = p.tri && p.t === p.tri.t, last = p.tri && p.t + p.len === p.tri.t + p.tri.size, a = n && alterOf(n, s.fifths);
      const marks = (p.from ? '<tied type="stop"/>' : '') + (p.to ? '<tied type="start"/>' : '') + (first ? '<tuplet type="start" bracket="yes"/>' : '') + (last ? '<tuplet type="stop"/>' : '');
      return `<note>${!n ? '<rest/>' : drums ? '<unpitched><display-step>E</display-step><display-octave>4</display-octave></unpitched>' : `<pitch><step>${STEPS[mod(n.p, 7)]}</step>${a ? `<alter>${a}</alter>` : ''}<octave>${Math.floor(n.p / 7)}</octave></pitch>`}<duration>${p.len}</duration>${p.from ? '<tie type="stop"/>' : ''}${p.to ? '<tie type="start"/>' : ''}<voice>1</voice><type>${type}</type>${dot ? '<dot/>' : ''}${p.tri ? '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>' : ''}${drums && n ? '<stem>up</stem>' : ''}${beams[i]}${marks ? `<notations>${marks}</notations>` : ''}</note>`;
    }).join('')}</measure>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>${esc(name)}</part-name></score-part></part-list><part id="P1">${body}</part></score-partwise>`;
}

/* From MusicXML */
const kids = (e: XmlElement, n: string) => e.children.filter((c) => c.nodeName === n), kid = (e: XmlElement, n: string) => kids(e, n)[0], num = (e: XmlElement | undefined, n: string) => { const x = e && kid(e, n)?.textContent.trim(); return x ? Number(x) : undefined; };
/** The staff a phrase starts with. */
export function staffOf(xml: string): Staff | null {
  try {
    const m = parseXmlData(xml).getElementsByTagName('measure'), at = m[0] && kids(m[0], 'attributes'), one = (n: string) => at.flatMap((a) => kids(a, n))[0], time = one('time'), sign = one('clef') && kid(one('clef'), 'sign')?.textContent.trim(), tr = one('transpose');
    const beats = String(time ? kid(time, 'beats')?.textContent : 4).split('+').reduce((n, x) => n + Number(x), 0);
    return { bars: m.length, beats: beats || 4, type: num(time, 'beat-type') ?? 4, fifths: num(one('key'), 'fifths') ?? 0, clef: sign === 'F' ? 'F' : sign === 'percussion' ? 'drums' : 'G', ...(tr ? { tr: (num(tr, 'chromatic') ?? 0) + 12 * (num(tr, 'octave-change') ?? 0) || undefined } : {}) };
  } catch { return null; }
}
/** One line of notes the editor can write back. `loses`: it has more than that (slurs, words, dynamics). Null: chords, two voices, a rhythm it doesn't have. */
export function readPhrase(xml: string): { notes: Note[]; staff: Staff; loses: boolean } | null {
  const staff = staffOf(xml); if (!staff) return null;
  const B = barLen(staff), notes: Note[] = []; let div = 1, loses = false, tied = false;
  const ms = parseXmlData(xml).getElementsByTagName('measure');
  for (let i = 0; i < ms.length; i++) {
    let t = i * B;
    for (const e of ms[i].children) {
      if (e.nodeName === 'attributes') { div = num(e, 'divisions') ?? div; if ((num(e, 'staves') ?? 1) > 1 || (i && (kid(e, 'time') || kid(e, 'key') || kid(e, 'clef')))) return null; }
      else if (e.nodeName === 'backup' || e.nodeName === 'forward') return null;
      else if (e.nodeName === 'direction') loses = true;
      else if (e.nodeName === 'note') {
        const len = ((num(e, 'duration') ?? 0) * QUARTER) / div; if (kid(e, 'chord') || kid(e, 'grace') || kid(e, 'cue')) return null;
        if (!kid(e, 'rest')) {
          if (!Number.isInteger(len) || !Number.isInteger(t) || len < 2 || (len % 3 ? ![2, 4, 8].includes(len) : t % 3)) return null;
          if (kid(e, 'lyric') || kids(e, 'notations').some((x) => x.children.some((y) => !/^(tied|tuplet)$/.test(y.nodeName)))) loses = true;
          const pi = kid(e, 'pitch'), p = pi ? STEPS.indexOf(kid(pi, 'step')!.textContent.trim()) + 7 * num(pi, 'octave')! : 30, a = pi ? (num(pi, 'alter') ?? 0) : 0, ties = kids(e, 'tie').map((x) => x.getAttribute('type')), was = notes[notes.length - 1];
          if (!Number.isInteger(a)) return null;
          if (tied && ties.includes('stop') && was?.p === p && was.t + was.len === t && !isTri(len) && !isTri(was.len)) was.len += len;
          else notes.push({ t, len, p, ...(pi && a !== keyAlter(staff.fifths, p) ? { a } : {}) });
          tied = ties.includes('start');
        } else tied = false;
        t += len;
      }
    }
    if (t > (i + 1) * B + 0.01) return null;
  }
  // Triplets on beats the editor doesn't write.
  const gs = groups(notes, staff); if (notes.some((n) => isTri(n.len) && ((n.t % B) + n.len > B || gs.some((g) => n.t < g.t + g.size && n.t + n.len > g.t + g.size))) || notes.some((n) => !isTri(n.len) && gs.some((g) => over(n, g.t, g.t + g.size)))) return null;
  return { notes, staff, loses };
}
/** What it sounds like: quarters from the start, and the key of a piano. No key: a drum. */
export function soundOf(ph: Pick<Phrase, 'xml' | 'up'>): { t: number; d: number; m?: number }[] {
  const s = staffOf(ph.xml); if (!s) return [];
  const out: { t: number; d: number; m?: number }[] = [], open = new Map<number, (typeof out)[number]>(); let div = 1, start = 0;
  for (const me of parseXmlData(ph.xml).getElementsByTagName('measure')) {
    let t = start, last = start;
    for (const e of me.children) {
      const d = (num(e, 'duration') ?? 0) / div;
      if (e.nodeName === 'attributes') div = num(e, 'divisions') ?? div;
      else if (e.nodeName === 'backup') t -= d; else if (e.nodeName === 'forward') t += d;
      else if (e.nodeName === 'note' && !kid(e, 'grace')) {
        const at = kid(e, 'chord') ? last : t, pi = kid(e, 'pitch');
        if (!kid(e, 'rest')) {
          const m = pi ? 12 * (num(pi, 'octave')! + 1) + NATURAL[STEPS.indexOf(kid(pi, 'step')!.textContent.trim())] + (num(pi, 'alter') ?? 0) + (s.tr ?? 0) + (ph.up ?? 0) : undefined, ties = kids(e, 'tie').map((x) => x.getAttribute('type')), was = m != null && ties.includes('stop') ? open.get(m) : undefined;
          const n = was ?? { t: at, d: 0, ...(m != null ? { m } : {}) }; if (!was) out.push(n); n.d += d;
          if (m != null) { if (ties.includes('start')) open.set(m, n); else open.delete(m); }
        }
        last = at; if (!kid(e, 'chord')) t += d;
      }
    }
    start += barLen(s) / QUARTER;
  }
  return out;
}

/* Bars cut from a file, or from the phrase itself */
const MEASURE = /<measure[\s>][\s\S]*?<\/measure\s*>/g, ATTRS = /<attributes[\s>][\s\S]*?<\/attributes\s*>/g;
/** What the chart says better: chords, repeats, page breaks, section names. The rest stays. */
const strip = (m: string) => m.replace(/<harmony[\s>][\s\S]*?<\/harmony\s*>|<barline[\s>][\s\S]*?<\/barline\s*>|<print(?:\s[^>]*)?(?:\/>|>[\s\S]*?<\/print\s*>)|<sound(?:\s[^>]*)?\/>/g, '').replace(/<direction(?:\s[^>]*)?>[\s\S]*?<\/direction\s*>/g, (d) => (/<(?:rehearsal|segno|coda|metronome)[\s/>]|<words[^>]*>\s*(?:d\.? ?[cs]\.?|da capo|dal segno|fine|to coda)/i.test(d) ? '' : d)).replace(/<measure-style[\s>][\s\S]*?<\/measure-style\s*>/g, '');
/** `n` bars of a one-part score, from bar `from` (0 the first), with the key, time and clef they are in. */
export function cutBars(xml: string, from: number, n: number): string {
  const body = xml.match(/<part\s[\s\S]*?<\/part\s*>/)?.[0]; if (!body) return xml;
  const all = body.match(MEASURE) ?? [], now = new Map<string, string>();
  const read = (m: string) => { for (const a of m.match(ATTRS) ?? []) for (const x of a.match(/<(divisions|key|time|staves|clef|staff-details|transpose)[\s>][\s\S]*?<\/\1\s*>/g) ?? []) { const tag = x.match(/^<([\w-]+)/)![1]; now.set(tag + (x.match(/^<[^>]*\bnumber="(\d+)"/)?.[1] ?? ''), x); } };
  const take = all.slice(from, from + n); all.slice(0, from).forEach(read);
  // What the first bar says itself at its start wins over what came before.
  const head = take[0]?.replace(/^<measure[^>]*>/, '').replace(/<barline[\s>][\s\S]*?<\/barline\s*>|<print(?:\s[^>]*)?(?:\/>|>[\s\S]*?<\/print\s*>)/g, '').match(/^\s*<attributes[\s>][\s\S]*?<\/attributes\s*>/)?.[0]; if (head) read(head);
  const order = ['divisions', 'key', 'time', 'staves', 'clef', 'staff-details', 'transpose'], attrs = `<attributes>${order.flatMap((o) => [...now].filter(([k]) => k.replace(/\d+$/, '') === o).map(([, v]) => v)).join('')}</attributes>`;
  const out = take.map((m, i) => { const inner = strip(m).replace(/^<measure[^>]*>|<\/measure\s*>$/g, ''); return `<measure number="${i + 1}">${i ? inner : attrs + (head ? inner.replace(/<attributes[\s>][\s\S]*?<\/attributes\s*>/, '') : inner)}</measure>`; });
  return xml.replace(body, () => `${body.match(/^<part\s[^>]*>/)![0]}${out.join('')}</part>`);
}
/** Bars put in or taken out under a phrase. */
export const dropPhraseBar = (ph: Phrase, k: number): Phrase | undefined => {
  if (ph.bars < 2) return undefined;
  const one = (from: number, n: number) => cutBars(ph.xml, from, n).match(MEASURE)!.join(''), part = ph.xml.match(/<part\s[\s\S]*?<\/part\s*>/)![0], open = part.match(/^<part\s[^>]*>/)![0];
  const body = k ? one(0, k) + (k < ph.bars - 1 ? (part.match(MEASURE) ?? []).slice(k + 1).join('') : '') : one(1, ph.bars - 1);
  let n = 0; return { ...ph, bars: ph.bars - 1, xml: ph.xml.replace(part, () => `${open}${body.replace(/<measure\s[^>]*>/g, () => `<measure number="${++n}">`)}</part>`) };
};
export const addPhraseBar = (ph: Phrase, k: number): Phrase => {
  const s = staffOf(ph.xml), div = Number(ph.xml.match(/<divisions>\s*(\d+)/)?.[1] ?? 1); let i = 0, n = 0;
  return { ...ph, bars: ph.bars + 1, xml: ph.xml.replace(MEASURE, (m) => m + (i++ === k ? `<measure number="0"><note><rest measure="yes"/><duration>${((s ? barLen(s) : 48) / 12) * div}</duration><voice>1</voice></note></measure>` : '')).replace(/<measure\s[^>]*>/g, () => `<measure number="${++n}">`) };
};

/** How many bars a phrase can take from here: to the end of the section, or to the next phrase. */
export const roomAt = (bars: { phrase?: Phrase }[], j: number) => { const next = bars.findIndex((b, i) => i > j && b.phrase); return (next < 0 ? bars.length : next) - j; };
/** The bar that carries the phrase over this one. */
export const phraseAt = (bars: { phrase?: Phrase }[], j: number) => { for (let i = j; i >= 0; i--) if (bars[i].phrase) return i + Math.min(bars[i].phrase!.bars, roomAt(bars, i)) > j ? i : -1; return -1; };
