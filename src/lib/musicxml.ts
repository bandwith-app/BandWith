/**
 * MusicXML (.musicxml / .xml) and compressed MusicXML (.mxl) → the SongChart
 * stored in `songs.chord_chart`, the same shape as an iReal Pro link.
 *
 * iReal Pro exports a chart with Share › Export › MusicXML; other notation
 * apps export the same format. Only the chord symbols (<harmony>) and the
 * form are read: measures, rehearsal marks, repeats, endings, segno/coda,
 * time and key. Notes and melody are skipped. Lyrics (<lyric>) are read
 * only by parseMusicXmlSong, for the song's own lyrics field, when the
 * musician imports a score that has them (e.g. a MuseScore export).
 */
import { chordLabel, setWrittenFor, withEndings, type ChartBar, type ChartSection, type SongChart } from './ireal';
import { prefersFlats, transposeChord, transposeKey } from './transpose';
import { atTheEnd, Clock, inForce, type Change, type Place } from './score/clock';
import { parseXmlData, type XmlElement } from './xmlData';

export type MusicXmlError = 'not-musicxml' | 'no-chords' | 'too-large';

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_BARS = 1500;
const MAX_TEXT = 40;

// ── .mxl (zip) ──

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

const isZip = (b: Uint8Array) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;

/**
 * Inflates one entry, stopping as soon as it passes `limit` bytes: a small
 * zip that expands hugely (broken or hostile) never fills the memory.
 */
const inflateRaw = async (data: Uint8Array, limit: number): Promise<Uint8Array> => {
  const stream = new Response(data as BlobPart).body!.pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      void reader.cancel().catch(() => {});
      throw new Error('too-large');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
};

/** The files of a zip archive, by name (stored or deflated entries). */
export async function unzip(buf: Uint8Array): Promise<Map<string, Uint8Array>> {
  // End of central directory: the last 22 bytes, or up to 64 KB earlier with a comment.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (u32(buf, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('not-musicxml');
  const count = u16(buf, eocd + 10);
  // An .mxl holds a score and a few pictures.
  if (count > 1000) throw new Error('too-large');
  let p = u32(buf, eocd + 16);
  const out = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (u32(buf, p) !== 0x02014b50) throw new Error('not-musicxml');
    const method = u16(buf, p + 10);
    const size = u32(buf, p + 20);
    const declared = u32(buf, p + 24);
    const nameLen = u16(buf, p + 28);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nameLen));
    const local = u32(buf, p + 42);
    p += 46 + nameLen + u16(buf, p + 30) + u16(buf, p + 32);
    if (name.endsWith('/')) continue;
    // Checked before inflating (the declared size), and again while inflating.
    if (total + declared > MAX_BYTES) throw new Error('too-large');
    const start = local + 30 + u16(buf, local + 26) + u16(buf, local + 28);
    const data = buf.subarray(start, start + size);
    const file = method === 0 ? data : method === 8 ? await inflateRaw(data, MAX_BYTES - total) : null;
    if (!file) continue;
    total += file.length;
    if (total > MAX_BYTES) throw new Error('too-large');
    out.set(name, file);
  }
  return out;
}

/** The score inside an .mxl: META-INF/container.xml names it, else the first .xml/.musicxml. */
async function mxlScore(buf: Uint8Array): Promise<string> {
  const files = await unzip(buf);
  const dec = new TextDecoder();
  const container = files.get('META-INF/container.xml');
  let path: string | null = null;
  if (container) {
    try {
      path = parseXmlData(dec.decode(container)).getElementsByTagName('rootfile')[0]?.getAttribute('full-path') ?? null;
    } catch {
      // Unreadable: the first score in the file, below.
    }
  }
  const score =
    (path && files.get(path)) ||
    [...files.entries()].find(([name]) => !name.startsWith('META-INF/') && /\.(musicxml|xml)$/i.test(name))?.[1];
  if (!score) throw new Error('not-musicxml');
  return dec.decode(score);
}

// ── Chords ──

export const KIND = new Map(Object.entries({
  major: '',
  minor: '-',
  augmented: '+',
  diminished: 'o',
  dominant: '7',
  'major-seventh': '^7',
  'minor-seventh': '-7',
  'diminished-seventh': 'o7',
  'augmented-seventh': '+7',
  'half-diminished': 'h7',
  'major-minor': '-^7',
  'major-sixth': '6',
  'minor-sixth': '-6',
  'dominant-ninth': '9',
  'major-ninth': '^9',
  'minor-ninth': '-9',
  'dominant-11th': '11',
  'major-11th': '^11',
  'minor-11th': '-11',
  'dominant-13th': '13',
  'major-13th': '^13',
  'minor-13th': '-13',
  'suspended-second': 'sus2',
  'suspended-fourth': 'sus',
  power: '5',
  pedal: '',
}));

const text = (el: XmlElement | null | undefined, tag: string) => el?.getElementsByTagName(tag)[0]?.textContent?.trim() ?? '';

const alterSign = (alter: string) => {
  // Three flats or sharps at most: more is a broken file, not a note.
  const n = Math.max(-3, Math.min(3, Math.round(Number(alter) || 0)));
  return n < 0 ? 'b'.repeat(-n) : '#'.repeat(n);
};

const note = (step: string, alter: string) => (/^[A-G]$/i.test(step) ? step.toUpperCase() + alterSign(alter) : null);

/** A <harmony> → an iReal-style chord token ("C^7", "A-7", "Bb7b9/D"), "N.C." or null. */
export function harmonyToken(h: XmlElement): string | null {
  const kindEl = h.getElementsByTagName('kind')[0];
  const kind = kindEl?.textContent?.trim() ?? '';
  if (kind === 'none') return 'N.C.';
  const root = note(text(h, 'root-step'), text(h, 'root-alter'));
  if (!root) return null;
  let q = KIND.get(kind) ?? '';
  for (const d of h.getElementsByTagName('degree').slice(0, 12)) {
    const value = text(d, 'degree-value');
    const type = text(d, 'degree-type');
    const sign = alterSign(text(d, 'degree-alter'));
    if (!/^\d{1,2}$/.test(value) || type === 'subtract') continue;
    if (type === 'add' && !sign) {
      if (value === '7' && q.startsWith('sus')) q = `7${q}`;
      else q += `add${value}`;
    } else q += `${sign}${value}`;
  }
  const bass = note(text(h, 'bass-step'), text(h, 'bass-alter'));
  return `${root}${q}${bass && bass !== root ? `/${bass}` : ''}`;
}

const MAJOR_KEYS = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const MINOR_KEYS = ['Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#'];

/** How far a written note is from the one heard: a B♭ trumpet, two semitones and one letter down. Its octave changes nothing here. */
interface Move { by: number; letters?: number }
const STILL: Move = { by: 0 };
const moveOf = (t: XmlElement): Move => {
  const n = Number(text(t, 'chromatic')), d = text(t, 'diatonic');
  return Number.isInteger(n) && n % 12 ? { by: n, ...(/^-?\d+$/.test(d) ? { letters: Number(d) } : {}) } : STILL;
};
/**
 * How each chord and key of a part is heard: by the instrument in hand at that moment, which can change inside a bar.
 * `first`: the first instrument that is written away from its sound. A score saved at concert pitch is written as heard.
 */
const movesOf = (score: XmlElement, part: XmlElement | undefined): { of: Map<XmlElement, Move>; first?: Move } => {
  const of = new Map<XmlElement, Move>();
  let first: Move | undefined;
  if (!part || score.getElementsByTagName('concert-score').length) return { of };
  let before = STILL;
  const clock = new Clock();
  for (const m of part.children.filter((c) => c.nodeName === 'measure')) {
    clock.bar();
    const changes: Change<Move>[] = [];
    const asked: { el: XmlElement; place: Place }[] = [];
    for (const el of m.children) {
      const number = (tag: string) => Number(text(el, tag)) || 0;
      const place = clock.place({
        name: el.nodeName,
        duration: number('duration'),
        ...(el.nodeName === 'attributes' ? { divisions: number('divisions') } : {}),
        ...(el.nodeName === 'harmony' ? { offset: number('offset') } : {}),
        chord: el.children.some((c) => c.nodeName === 'chord'),
      });
      if (el.nodeName === 'harmony') asked.push({ el, place });
      if (el.nodeName !== 'attributes') continue;
      const t = el.getElementsByTagName('transpose')[0];
      if (t) {
        changes.push({ place, to: moveOf(t) });
        if (!first && moveOf(t).by) first = moveOf(t);
      }
      for (const k of el.children) if (k.nodeName === 'key') asked.push({ el: k, place });
    }
    for (const { el, place } of asked) of.set(el, inForce(changes, before, place));
    before = atTheEnd(changes, before);
  }
  return { of, ...(first ? { first } : {}) };
};
const heardChord = (tok: string, m: Move | undefined, key: string | undefined) => (m?.by ? transposeChord(tok, m.by, prefersFlats(key, 0)) : tok);

/** <key> → iReal key text ("Eb", "C-"), as it sounds. */
const keyName = (k: XmlElement, move: Move = STILL): string | undefined => {
  let fifths = Number(text(k, 'fifths'));
  if (!Number.isInteger(fifths) || fifths < -7 || fifths > 7) return undefined;
  if (move.by) {
    fifths += 7 * move.by - 12 * (move.letters ?? Math.round((7 * move.by) / 12));
    while (fifths > 6) fifths -= 12;
    while (fifths < -6) fifths += 12;
  }
  return text(k, 'mode') === 'minor' ? `${MINOR_KEYS[fifths + 7]}-` : MAJOR_KEYS[fifths + 7];
};

// ── Score ──

/** "1", "1,2", "1, 2", "1-3": the times an ending is played. */
const endingNumbers = (s: string): number[] =>
  [...s.matchAll(/(\d+)(?:\s*-\s*(\d+))?/g)].flatMap(([, a, b]) => {
    const from = Number(a), to = Math.min(16, b ? Number(b) : from);
    return Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
  }).filter((n) => n > 0);

const clip = (s: string) => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT - 1)}…` : s);

/** A <barline> that closes a repeat. */
const goesBack = (barline: XmlElement | null) => !!barline?.children.some((c) => c.nodeName === 'repeat' && c.getAttribute('direction') === 'backward');

/** The words of two bars that become one. */
const bothTexts = (a?: string, b?: string): { text?: string } => (a && b ? { text: clip(`${a} ${b}`) } : {});

/** The file's score, as plain data (xmlData.ts). Throws 'not-musicxml'. */
export function readScore(xml: string): XmlElement {
  let score: XmlElement | null = null;
  try {
    score = parseXmlData(xml);
  } catch (e) {
    if (e instanceof Error && e.message === 'too-large') throw e;
    // Not XML at all.
  }
  if (score?.nodeName !== 'score-partwise') throw new Error('not-musicxml');
  return score;
}

/** A MusicXML score (partwise) → a chord chart. Throws 'not-musicxml', 'no-chords' or 'too-large'. */
export const parseMusicXml = (xml: string, fileName?: string): SongChart => scoreChart(readScore(xml), fileName);

/**
 * The form of a score, with or without chord symbols (an orchestra's has
 * none): its bars, sections, repeats, times and tempo, and the measure of
 * the file each bar is. Letters, tempo and signs come from every part: they
 * are often written over the top staff alone, and the chords somewhere else.
 * Throws 'not-musicxml' or 'too-large'.
 */
export function musicXmlForm(xml: string): { chart: SongChart; measures: number[]; charted?: { bars: number[]; measures: number[] } } {
  const score = readScore(xml);
  const measures: number[] = [];
  const chart = scoreChart(score, undefined, measures);
  // The bars of the chord chart this same file gives, when they are not the form's (parseMusicXml reads the chords' part alone).
  let charted: { bars: number[]; measures: number[] } | undefined;
  try {
    const its: number[] = [];
    const bars = scoreChart(score, undefined, its, true).sections.map((s) => s.bars.length);
    if (`${bars};${its}` !== `${chart.sections.map((s) => s.bars.length)};${measures}`) charted = { bars, measures: its };
  } catch {
    // No chords in it.
  }
  return { chart, measures, ...(charted ? { charted } : {}) };
}

/** What counts for the whole band wherever it is written (parts.ts SHARED), in a part that is not the one read. */
const BAND_WIDE = new Set(['rehearsal', 'sound', 'per-minute', 'segno', 'coda']);
const JUMP_WORDS = /\b(?:d\.? ?[cs]\b|da capo|dal segno|al (?:fine|coda)|fine|to coda)/i;

/** `measures`: filled with each bar's measure. Without `asChart` it is the form of the whole score, and one without chords is fine too. */
function scoreChart(score: XmlElement, fileName?: string, measures?: number[], asChart = !measures): SongChart {
  const parts = Array.from(score.getElementsByTagName('part'));
  const withChords = parts.find((p) => p.getElementsByTagName('harmony').length > 0);
  // The form is the top part's: its letters win over another part's own.
  const part = !asChart ? parts[0] : withChords;
  // The key as it sounds: not a trumpet's.
  const inKey = !asChart && (withChords ?? parts.find((p) => !p.getElementsByTagName('transpose').length) ?? part);
  if (!part) throw new Error('no-chords');

  const moves = movesOf(score, inKey || part);
  let time: string | undefined;
  let key: string | undefined;
  let bpm: number | undefined;
  const sections: ChartSection[] = [];
  let current: ChartSection = { label: null, bars: [] };
  let prevChords: string[] = [];
  let lastTime: string | undefined;
  const others = !asChart ? parts.filter((p) => p !== part).map((p) => ({ p, bars: p.children.filter((c) => c.nodeName === 'measure') })) : [];
  /** Written on a pickup bar, which is no bar of the form: it goes to the next one. */
  let carried = null as { bar: Partial<ChartBar>; mark: string | null } | null;

  for (const [index, m] of part.children.filter((c) => c.nodeName === 'measure').entries()) {
    const bar: ChartBar = { chords: [] };
    const words: string[] = [];
    let mark: string | null = null;
    const own = Array.from(m.getElementsByTagName('*')).filter((el) => el.nodeName !== 'key' || !inKey || inKey === part);
    const has = new Set(own.map((el) => el.nodeName));
    const shared = others.flatMap(({ p, bars }) =>
      (bars[index]?.getElementsByTagName('*') ?? []).filter((el) =>
        BAND_WIDE.has(el.nodeName)
          ? !has.has(el.nodeName)
          : (el.nodeName === 'words' && JUMP_WORDS.test(el.textContent)) || (el.nodeName === 'harmony' && p === withChords) || (el.nodeName === 'key' && p === inKey),
      ),
    );
    for (const el of [...own, ...shared]) {
      switch (el.nodeName) {
        case 'harmony': {
          const tok = harmonyToken(el);
          if (tok) bar.chords.push(heardChord(tok, moves.of.get(el), key));
          break;
        }
        case 'time': {
          const beats = text(el, 'beats');
          const type = text(el, 'beat-type');
          if (beats && type) {
            const sig = `${beats}/${type}`;
            // The first one is the chart's; a later change starts on its bar.
            if (!time) time = sig;
            else if (sig !== lastTime) bar.time = sig;
            lastTime = sig;
          }
          break;
        }
        case 'fermata':
          bar.fermata = true;
          break;
        case 'key':
          if (!key) key = keyName(el, moves.of.get(el));
          break;
        case 'sound': {
          const tempo = Number(el.getAttribute('tempo'));
          if (!bpm && tempo > 0) bpm = Math.round(tempo);
          break;
        }
        case 'per-minute': {
          const tempo = Number(el.textContent);
          if (!bpm && tempo > 0) bpm = Math.round(tempo);
          break;
        }
        case 'rehearsal':
          mark = (!asChart && mark) || el.textContent?.trim() || mark;
          break;
        case 'words': {
          const w = el.textContent?.trim();
          if (w && (asChart || !words.includes(w))) words.push(w);
          break;
        }
        case 'segno':
          bar.segno = true;
          break;
        case 'coda':
          bar.coda = true;
          break;
        case 'repeat':
          if (el.getAttribute('direction') === 'forward') bar.repeatStart = true;
          if (el.getAttribute('direction') === 'backward') bar.repeatEnd = true;
          break;
        case 'ending': {
          if (el.getAttribute('type') === 'start') Object.assign(bar, withEndings({ chords: bar.chords }, endingNumbers(el.getAttribute('number') || '')));
          break;
        }
        case 'bar-style':
          // The end of a repeat is drawn with the same lines: only a barline that doesn't go back ends the song.
          if (el.textContent?.trim() === 'light-heavy' && el.parentElement?.getAttribute('location') !== 'left' && !goesBack(el.parentElement)) bar.final = true;
          break;
        // <note>, <lyric> and the rest are melody: skipped.
      }
    }
    if (words.length) bar.text = clip(words.join(' '));
    // A pick-up measure with no chord is not a bar of the form.
    if (!bar.chords.length && m.getAttribute('implicit') === 'yes' && (!mark || !asChart)) {
      if (!asChart) {
        const last = current.bars[current.bars.length - 1] ?? sections[sections.length - 1]?.bars.slice(-1)[0];
        const { repeatEnd, final, fermata, chords: _, ...next } = bar;
        if (last && repeatEnd) last.repeatEnd = true;
        if (last && final) last.final = true;
        if (last && fermata) last.fermata = true;
        carried = { bar: { ...carried?.bar, ...next, ...bothTexts(carried?.bar.text, next.text) }, mark: mark ?? carried?.mark ?? null };
      }
      continue;
    }
    if (carried) {
      Object.assign(bar, { ...carried.bar, ...bar, ...bothTexts(carried.bar.text, bar.text) });
      mark ??= carried.mark;
      carried = null;
    }
    // A bar without a chord symbol keeps the previous chord.
    if (!bar.chords.length && prevChords.length) bar.chords = ['%'];
    else if (bar.chords.length) prevChords = bar.chords;
    if (mark) {
      if (current.bars.length) sections.push(current);
      current = { label: clip(mark), bars: [] };
    }
    current.bars.push(bar);
    measures?.push(index);
    if (sections.reduce((n, s) => n + s.bars.length, current.bars.length) >= MAX_BARS) break;
  }
  if (current.bars.length) sections.push(current);
  if (asChart && !sections.some((s) => s.bars.some((b) => b.chords.some((c) => c !== '%')))) throw new Error('no-chords');

  const creator = score.getElementsByTagName('creator').find((c) => c.getAttribute('type') === 'composer');
  const title =
    text(score, 'work-title') ||
    text(score, 'movement-title') ||
    (fileName ? fileName.replace(/\.(musicxml|mxl|xml)$/i, '') : '');
  const chart: SongChart = {
    v: 1,
    source: 'musicxml',
    ...(fileName ? { file: fileName } : {}),
    title: clip(title) || 'Untitled',
    ...(creator?.textContent?.trim() ? { composer: creator.textContent.trim() } : {}),
    ...(key ? { key } : {}),
    ...(bpm ? { bpm } : {}),
    ...(time ? { time } : {}),
    sections,
  };
  if (moves.first) setWrittenFor(chart, transposeKey('C', moves.first.by));
  return chart;
}

/** The MusicXML text of a file, plain or zipped (.mxl). Throws 'too-large' or 'not-musicxml'. */
export async function musicXmlText(bytes: Uint8Array): Promise<string> {
  if (bytes.length > MAX_BYTES) throw new Error('too-large');
  if (isZip(bytes)) return mxlScore(bytes);
  // Some notation programs write UTF-16, with its byte order mark.
  const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : null;
  return new TextDecoder(utf16 ?? 'utf-8').decode(bytes);
}

/** A picked or shared file (.musicxml, .xml or .mxl) → a chord chart. */
export const readMusicXml = async (bytes: Uint8Array, fileName?: string): Promise<SongChart> => parseMusicXml(await musicXmlText(bytes), fileName);

/** Files the "From file" import accepts, by name. */
export const isMusicXmlName = (name: string) => /\.(musicxml|mxl|xml)$/i.test(name);

// ── Lyrics ──

/** iReal chord token → the plain spelling used inside lyrics ("C^7" → "Cmaj7", "A-7" → "Am7"). */
const plainChord = (token: string) => chordLabel(token).replace(/♭/g, 'b').replace(/♯/g, '#');

/**
 * "♪ [Am] [F] | [C] x2": a line of chords only, as the reader draws it
 * (chordRow, lyrics.ts). No bar at either end, one bar between measures.
 */
const chordOnlyLine = (parts: string[]) => {
  const out = parts.filter((p, i) => p !== '|' || (parts[i - 1] !== '|' && i > 0));
  while (out[out.length - 1] === '|') out.pop();
  return `♪ ${out.map((p) => (p === '|' || /^x\d+$/.test(p) ? p : `[${p}]`)).join(' ')}`;
};

/** Section names used when a score names none, in the user's language. */
export interface LyricSectionNames {
  verse: string;
}

/**
 * The lyrics of a score, with its chord symbols inline ("[Am]Hel-lo" → "[Am]Hello"):
 * verse 1 carries the chords and the rehearsal marks as sections; further
 * verses follow as their own blocks. Lines break where the score starts a
 * new system, or every 4 measures. Returns '' when the score has no lyrics.
 */
export function musicXmlLyrics(score: XmlElement, names: LyricSectionNames): string {
  const parts = score.getElementsByTagName('part');
  const part = parts.find((p) => p.getElementsByTagName('lyric').length > 0);
  if (!part) return '';
  const measures = Array.from(part.children).filter((c) => c.nodeName === 'measure');
  const hasSystems = measures.some((m) => Array.from(m.getElementsByTagName('print')).some((p) => p.getAttribute('new-system') === 'yes' || p.getAttribute('new-page') === 'yes'));

  // verse number → lines; verse 1 also gets chords and sections.
  const verses = new Map<string, string[]>();
  // parts: a line of chords only as the reader reads it (chordRow): chords, "|" between measures, "x2".
  const current = new Map<string, { text: string; words: boolean; chords: string[]; parts: string[] }>();
  const lineOf = (v: string) => {
    if (!current.has(v)) current.set(v, { text: '', words: false, chords: [], parts: [] });
    return current.get(v)!;
  };
  const linesOf = (v: string) => {
    if (!verses.has(v)) verses.set(v, []);
    return verses.get(v)!;
  };
  const flush = (v: string) => {
    const l = current.get(v);
    if (!l) return;
    const t = l.text.replace(/\s+/g, ' ').trim();
    if (l.words && t) linesOf(v).push(t);
    else if (l.chords.length) linesOf(v).push(chordOnlyLine(l.parts));
    current.delete(v);
  };
  const flushAll = () => {
    for (const v of [...current.keys()]) flush(v);
  };
  let pendingChord: string | null = null;
  let lastChord: string | null = null;
  let chordInMeasure = false;
  let measuresInLine = 0;
  /** The waiting chord goes into verse 1 here, before the next syllable or alone. */
  const placeChord = () => {
    if (!pendingChord) return;
    const l = lineOf('1');
    l.chords.push(pendingChord);
    l.parts.push(pendingChord);
    l.text += `[${pendingChord}]`;
    lastChord = pendingChord;
    chordInMeasure = true;
    pendingChord = null;
  };
  /** Verse 1's line while it has no words yet: a line of chords only, so far. */
  const chordsOnly = () => !current.get('1')?.words;
  /**
   * A measure ends inside a line of chords only: its chord goes in now, and a
   * measure that only held the last chord shows it again, so every measure
   * keeps its place (Live gives each bar the same time).
   */
  const endMeasure = () => {
    if (!chordsOnly()) return;
    placeChord();
    const l = current.get('1');
    if (!l) return;
    if (!chordInMeasure && lastChord && l.parts.length) l.parts.push(lastChord);
  };

  const moves = movesOf(score, part);
  let key: string | undefined;
  for (const m of measures) {
    const newSystem = Array.from(m.getElementsByTagName('print')).some((p) => p.getAttribute('new-system') === 'yes' || p.getAttribute('new-page') === 'yes');
    if ((hasSystems && newSystem) || (!hasSystems && measuresInLine >= 4)) {
      placeChord();
      flushAll();
      measuresInLine = 0;
    } else if (measuresInLine > 0 && chordsOnly() && current.has('1')) {
      current.get('1')!.parts.push('|');
    }
    chordInMeasure = false;
    measuresInLine++;
    for (const el of Array.from(m.getElementsByTagName('*'))) {
      if (el.nodeName === 'key') key ??= keyName(el, moves.of.get(el));
      else if (el.nodeName === 'rehearsal') {
        const mark = el.textContent?.trim();
        if (!mark) continue;
        flushAll();
        measuresInLine = 1;
        const lines = linesOf('1');
        if (lines.length) lines.push('');
        lines.push(`# ${mark.slice(0, MAX_TEXT)}`);
      } else if (el.nodeName === 'harmony') {
        const tok = harmonyToken(el);
        if (!tok) continue;
        // Two chords before a syllable: the first stands alone.
        placeChord();
        pendingChord = plainChord(heardChord(tok, moves.of.get(el), key));
      } else if (el.nodeName === 'lyric') {
        const v = el.getAttribute('number') || '1';
        const texts = el.children.filter((x) => x.nodeName === 'text').map((x) => x.textContent);
        if (!texts.join('').trim()) continue;
        const syllabic = el.getElementsByTagName('syllabic')[0]?.textContent?.trim() || 'single';
        if (v === '1') placeChord();
        const l = lineOf(v);
        l.text += texts.join(' ') + (syllabic === 'begin' || syllabic === 'middle' ? '' : ' ');
        l.words = true;
        if (el.getElementsByTagName('end-line').length || el.getElementsByTagName('end-paragraph').length) {
          flush(v);
          if (el.getElementsByTagName('end-paragraph').length) linesOf(v).push('');
        }
      } else if (el.nodeName === 'repeat' && el.getAttribute('direction') === 'backward' && chordsOnly() && (current.has('1') || pendingChord)) {
        // ":|" at the end of a line of chords only: "x2" (or the score's own count).
        placeChord();
        const times = parseInt(el.getAttribute('times') || '', 10);
        lineOf('1').parts.push(`x${times > 1 && times < 100 ? times : 2}`);
      } else if (el.nodeName === 'note' && pendingChord && !el.getElementsByTagName('lyric').length && !el.getElementsByTagName('rest').length) {
        // A chord on a note without words (a held note, an instrumental bar).
        placeChord();
      }
    }
    endMeasure();
  }
  placeChord();
  flushAll();

  const blocks: string[] = [];
  const order = [...verses.keys()].sort((a, b) => (parseInt(a, 10) || 99) - (parseInt(b, 10) || 99));
  for (const v of order) {
    const lines = verses.get(v)!;
    if (!lines.some((x) => x && !x.startsWith('♪') && !x.startsWith('#'))) continue;
    if (order.length > 1 && v !== '1') blocks.push(`# ${names.verse} ${v}`);
    blocks.push(lines.join('\n').trim(), '');
  }
  return blocks.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** A picked file → its chord chart and/or its lyrics. Throws 'not-musicxml', 'no-chords' (neither) or 'too-large'. */
export async function parseMusicXmlSong(
  bytes: Uint8Array,
  fileName: string,
  names: LyricSectionNames,
): Promise<{ chart?: SongChart; lyrics?: string; title?: string; composer?: string }> {
  const score = readScore(await musicXmlText(bytes));
  let chart: SongChart | undefined;
  try {
    chart = scoreChart(score, fileName);
  } catch (e) {
    if ((e as Error).message !== 'no-chords') throw e;
  }
  const lyrics = musicXmlLyrics(score, names);
  if (!chart && !lyrics) throw new Error('no-chords');
  const creator = score.getElementsByTagName('creator').find((c) => c.getAttribute('type') === 'composer');
  const title = text(score, 'work-title') || text(score, 'movement-title') || fileName.replace(/\.(musicxml|mxl|xml)$/i, '');
  return {
    ...(chart ? { chart } : {}),
    ...(lyrics ? { lyrics } : {}),
    ...(title ? { title: clip(title) } : {}),
    ...(creator?.textContent?.trim() ? { composer: creator.textContent.trim() } : {}),
  };
}
