/**
 * .lrc files: words with a time on each line (owner, 12-22). The words become
 * the song's lyrics, the times the sync Live already follows for its lines
 * (songs.line_timing, lineTiming.ts): there is no second way of keeping them.
 *
 *   [ti:Paper Boats] [ar:The Test Band] [length:3:05] [offset:+250]
 *   [00:12.40]One line
 *   [00:40.00][01:20.00]A line sung twice
 *   [00:52.10]<00:52.10>A <00:52.60>time <00:53.00>per word
 *
 * The times are moments of one recording, in ms, until the song is saved:
 * only then do they become beats from bar 1, with the BPM, the bar 1 and the
 * tempo map the song has at that moment (timingFromLineTimes).
 *
 * Pure: the person brings the file, nothing is looked up.
 */
import { isChordToken } from './lyrics';
import { carryLineTiming, type CarriedTiming } from './lineTimingCarry';
import { asLineTiming, liveLines, MIN_LINE_TICK, type LineTiming } from './lineTiming';
import { asSongChart } from './ireal';
import { songMeter } from './meter';
import { isLeftoverLine, nameSections } from './lyricsClean';
import { parseSectionName } from './songFormat';
import { msOfTicks, tapLines, ticksOfMs, timingFromTaps, type TapClock } from './syncLines';
import { tempoMapFor } from './tempoMap';
import { bar1For } from './trackBar1';

/** When each line starts in the recording the file was made for. */
export interface LineTimes {
  /** The words the times were read with (the song's may be edited since: the times follow the lines). */
  lyrics: string;
  /** One per tapLines(lyrics), ms into the recording. */
  ms: number[];
  /** Lines (same indexes) the file gave no time for: placed between their neighbours, to tap again. */
  guessed?: number[];
  /** [length:]: how long the file's recording is. */
  lengthMs?: number;
}

export interface LrcSong {
  lyrics: string;
  times?: LineTimes;
  title?: string;
  artist?: string;
  leftOut?: string[];
  /** The file has times, but they can't be matched with its lines: only the words come in. */
  timesLost?: true;
}

/** [mm:ss], [mm:ss.xx], [mm:ss.xxx], [mm:ss:xx], [h:mm:ss.xx]. */
const STAMP = /^\s*\[\s*(?:(\d{1,2}):)?(\d{1,3}):(\d{1,2})(?:[.:,](\d{1,3}))?\s*\]/;
/** A time inside the line, one per word: "<00:12.40>", or in square brackets. */
const WORD_STAMP = /[<[]\s*(?:\d{1,2}:)?\d{1,3}:\d{1,2}(?:[.:,]\d{1,3})?\s*[>\]]/g;
/** One of those in square brackets, further along the line. */
const SQUARE_STAMP = /\[\s*(?:\d{1,2}:)?\d{1,3}:\d{1,2}(?:[.:,]\d{1,3})?\s*\]/;
/** The file's own lines about itself; any other "[name: words]" is told, not dropped quietly. */
const OWN_TAG = /^(?:ti|ar|al|au|by|re|ve|ver|version|la|lang|language|id|tool|app|length|total|offset|hash|sign|qq|kana|encoding|#)$/i;
/** A voice before its words, in square brackets: "[bg: far away]". Any other name is a part of the song ("[Hook: Ana]"). */
const VOICE = /^(?:bg|bv|v\d|m|f|d|all|both|duet)$/i;
/** Parts the app has no name for, when the line has no time and reads like the file's own tags. */
const PART = /^(?:hook|drop|rap|skit|break|breakdown|refrain|prechorus|postchorus|instrumental|interlude|solo)$/i;
/** What is heard, not sung: "[Music]", "[Applause]". */
const SOUND = /^(?:(?:soft|crowd|audience|upbeat|gentle)\s+)?(?:music|applause|cheering|cheers|laughter|laughing|silence|musica|applausi|risate|música|aplausos|risas|musique|applaudissements|rires|musik|applaus|gelächter|risos)(?:\s+(?:playing|continues|fades))?$/i;
/** Names of a section that are also sung: with a time and nothing around them, they are words. */
const SUNG_NAME = /^(?:solo|final|finale|fin|fim|fine|end|tag)$/i;
const TAG = /^\s*\[\s*([a-z#]{1,10})\s*:\s*([^\]]*)\]\s*$/i;

const frac = (s: string | undefined) => (s ? Number(s.padEnd(3, '0')) : 0);

function stampMs(m: RegExpMatchArray): number {
  // "[01:02:03]": hundredths, as every player reads it; "[1:02:03.40]": hours.
  if (m[1] !== undefined && m[4] === undefined) return Number(m[1]) * 60_000 + Number(m[2]) * 1000 + frac(m[3]);
  return (Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000 + frac(m[4]);
}

/** "3:05", "03:05.20", "185" (seconds). */
function lengthOf(s: string): number | undefined {
  const m = s.trim().match(/^(?:(\d{1,3}):)?(\d{1,4})(?:[.,](\d{1,3}))?$/);
  const ms = m ? (Number(m[1] ?? 0) * 60 + Number(m[2])) * 1000 + frac(m[3]) : 0;
  return ms > 0 ? ms : undefined;
}

/** Two timed lines or more: a file (or a paste) of words with times. */
export const looksLikeLrc = (text: string): boolean => {
  let timed = 0;
  for (const line of text.split(/\r\n?|\n/)) if (STAMP.test(line) && ++timed > 1) return true;
  return false;
};

/** A line's words as plain text: marks of the song format that would read as something else are taken off. */
const plainWords = (s: string) =>
  s
    .replace(WORD_STAMP, '')
    .replace(/^\s*#+\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Who made it, as many files open: "Written by: …", "Music: …", "Lyrics & Music by: …". Always with the colon: "Written by the river" is sung. */
const CREDIT = /^(?:lyrics|words|music|written|composed|composer|lyricist|arranged|arranger|arrangement|produced|producer|performed|mixed|mastered|recorded|testo|parole|musica|letra|música|paroles|musique|text|musik|作词|作詞|作曲|编曲|編曲|词|詞|曲)(?:\s*(?:&|\/|,|and|e|y|et|und)\s*\p{L}+)?(?:\s+(?:by|di|de|von|por|par))?\s*[::]\s*\S/iu;

/** A pause written as a note. */
const PAUSE = /^[♪♫♬♩\s.…-]*$/;

interface Line {
  ms: number | null;
  text: string;
  heading?: boolean;
}

const GAP_MIN_MS = 5000;

type Placed = Line & { key: number; i: number };

/** Empty lines after each sung line, the last one left out. */
function emptyAfter(lines: Placed[]): number[] {
  const out: number[] = [];
  let n = 0;
  let sung = false;
  for (const l of lines) {
    if (l.text) {
      if (sung) out.push(n);
      sung = !l.heading;
      n = 0;
    } else n++;
  }
  return out;
}

/** Two lines this close are one moment: some files write the translation a few hundredths later. */
const SAME_MS = 60;

/** Files with a translation: the same time twice, the line sung and then the line translated. Only the one sung stays. */
function withoutTranslation(lines: Placed[], leftOut: string[]): Placed[] {
  const second: Placed[] = [];
  let moments = 0;
  let doubled = 0;
  let first: Placed | null = null;
  let counted = false;
  for (const l of lines) {
    if (l.heading || !l.text || l.ms == null) continue;
    if (first && l.ms - (first.ms as number) <= SAME_MS) {
      second.push(l);
      if (!counted) doubled++;
      counted = true;
    } else {
      first = l;
      counted = false;
      moments++;
    }
  }
  // Two voices together now and then are both sung.
  if (moments < 3 || doubled < moments * 0.6) return lines;
  const kept = lines.filter((l) => !second.includes(l));
  // A line that is the same in both languages isn't left out: it's there.
  leftOut.push(...second.filter((l) => !kept.some((k) => k.text === l.text)).map((l) => l.text));
  return kept;
}

export function parseLrc(raw: string): LrcSong | null {
  const text = raw.replace(/^\ufeff/, '').replace(/[\u200b-\u200d\u2060\ufeff]/g, '').replace(/[\u00a0\u2007\u202f]/g, ' ');
  if (!looksLikeLrc(text)) return null;
  const song: Pick<LrcSong, 'title' | 'artist'> = {};
  let lengthMs: number | undefined;
  const leftOut: string[] = [];
  let offset = 0;
  const lines: Line[] = [];
  let repeats = false;
  for (const source of text.split(/\r\n?|\n/)) {
    let rest = source;
    const at: number[] = [];
    for (let m = rest.match(STAMP); m; m = rest.match(STAMP)) {
      at.push(stampMs(m));
      rest = rest.slice(m[0].length);
    }
    // The same moment twice, or the line's and its first word's: one line, not two.
    if (at.length > 1) {
      const perWord = SQUARE_STAMP.test(rest);
      at.splice(0, at.length, ...at.filter((ms, i) => !at.slice(0, i).some((x) => x === ms || (perWord && Math.abs(ms - x) < 1000))));
    }
    if (!at.length) {
      const tag = rest.match(TAG);
      if (tag && !parseSectionName(tag[1]).kind && !PART.test(tag[1])) {
        const value = tag[2].trim();
        if (/^ti$/i.test(tag[1])) song.title = song.title || value || undefined;
        else if (/^ar$/i.test(tag[1])) song.artist = song.artist || value || undefined;
        else if (/^length$/i.test(tag[1])) lengthMs = lengthOf(value);
        // Plus: the words come sooner.
        else if (/^offset$/i.test(tag[1])) offset = Number.parseInt(value.replace(/\s/g, ''), 10) || 0;
        else if (!OWN_TAG.test(tag[1]) && plainWords(value)) leftOut.push(plainWords(value));
        continue;
      }
    }
    const bracket = rest.trim().match(/^\[\s*([^\]]{1,40}?)\s*\]$/);
    const voice = bracket?.[1].match(/^(\w+)\s*:\s*(.+)$/);
    const said = voice && VOICE.test(voice[1]) ? voice[2] : null;
    // A part the app knows keeps its own name ("[Chorus: Ana]"); one it doesn't, all of it ("Hook: Ana").
    const part = bracket?.[1].replace(/\s*:.*$/, '') ?? '';
    const name = (bracket ? (parseSectionName(part).kind ? part : bracket[1]) : rest.trim().replace(/^#+\s*/, '').replace(/:$/, '')).trim();
    const marked = !!bracket || /^\s*#|:\s*$/.test(rest);
    // "[Hook]": a name the app doesn't know is a section all the same, as the lyrics read it.
    const unknown = !!bracket && said == null && !isChordToken(bracket[1]) && !SOUND.test(part);
    if (name && (unknown || ((bracket || name.length <= 24) && (marked || !at.length || !SUNG_NAME.test(name)) && parseSectionName(name).kind))) {
      if (at.length > 1) repeats = true;
      for (const ms of at.length ? at : [null]) lines.push({ ms, text: name, heading: true });
      continue;
    }
    // "[bg: far away]" with a time: a voice behind, its words.
    const words = bracket && SOUND.test(part) ? '' : plainWords(said ?? rest);
    if (words && isLeftoverLine(words)) {
      leftOut.push(words);
      continue;
    }
    const sung = PAUSE.test(words) ? '' : words;
    if (at.length > 1) repeats = true;
    if (!at.length) lines.push({ ms: null, text: sung });
    else for (const ms of at) lines.push({ ms, text: sung });
  }

  // Above the first sung line and below the last; in between, "Music: the only thing I need" is sung.
  const credits = new Set<Line>();
  for (const side of [lines, [...lines].reverse()]) {
    const sung = side.findIndex((l) => l.text && !l.heading && !CREDIT.test(l.text));
    for (const l of side.slice(0, Math.max(0, sung))) if (l.text && !l.heading) credits.add(l);
  }
  for (let i = lines.length - 1; i >= 0; i--) if (credits.has(lines[i])) lines.splice(i, 1);
  leftOut.push(...[...credits].map((l) => l.text));

  // In time order; what has no time stays after the line above it.
  // A heading with no time goes with the lines under it.
  let key = -1;
  const keyed = lines.map((l, i) => {
    if (l.ms != null) key = l.ms;
    else if (l.heading) key = lines.slice(i + 1).find((x) => x.ms != null)?.ms ?? key;
    return { ...l, key, i };
  });
  const jumbled = keyed.some((l, i) => i > 0 && l.key < keyed[i - 1].key);
  if (jumbled || repeats) keyed.sort((a, b) => a.key - b.key || a.i - b.i);

  const placed = withoutTranslation(keyed, leftOut);

  // Stanzas: the file's own empty lines, else its long silences.
  const sungAt = placed.filter((l) => l.text && !l.heading && l.ms != null).map((l) => l.ms as number);
  const steps = sungAt.slice(1).map((ms, k) => ms - sungAt[k]).sort((a, b) => a - b);
  const longGap = Math.max(GAP_MIN_MS, 2 * (steps[steps.length >> 1] ?? 0));
  // Empty lines between each stanza lasting this many: where every line has one after it, only the wider gaps count.
  const blanks = emptyAfter(placed);
  const stanzaAt = blanks.length > 2 && blanks.filter((n) => n > 0).length >= blanks.length * 0.8 ? 2 : 1;
  const marked = blanks.some((n) => n >= stanzaAt);
  const out: string[] = [];
  const ms: (number | null)[] = [];
  let before: number | null = null;
  let empty = 0;
  for (const l of placed) {
    if (l.heading) {
      if (out.length && out[out.length - 1]) out.push('');
      out.push(`# ${l.text}`);
      continue;
    }
    if (!l.text) {
      if (++empty >= stanzaAt && out.length && out[out.length - 1]) out.push('');
      continue;
    }
    empty = 0;
    if (!marked && before != null && l.ms != null && l.ms - before > longGap && out[out.length - 1] && !out[out.length - 1].startsWith('# ')) out.push('');
    out.push(l.text);
    ms.push(l.ms == null ? null : Math.max(0, l.ms - offset));
    if (l.ms != null) before = l.ms;
  }
  const lyrics = nameSections(out.join('\n').trim());
  if (!ms.length) return null;

  // A line with no time: between its neighbours.
  const guessed: number[] = [];
  const known = ms.map((x) => x);
  for (let i = 0; i < ms.length; i++) {
    if (ms[i] != null) continue;
    guessed.push(i);
    let j = i;
    while (j < ms.length && known[j] == null) j++;
    const lo = i > 0 ? (ms[i - 1] as number) : Math.max(0, (known[j] ?? 0) - (j - i) * 2000);
    const hi = j < ms.length ? (known[j] as number) : lo + (j - i + 1) * 2000;
    ms[i] = i > 0 ? lo + (hi - lo) / (j - i + 1) : lo;
  }
  // One time per line Live follows, or no times at all: never a line lit for another.
  const oneMoment = ms.length > 1 && ms.every((x) => x === ms[0]);
  const fits = !oneMoment && tapLines(lyrics).length === ms.length && liveLines(lyrics).length === ms.length;
  return {
    lyrics,
    ...song,
    ...(fits ? { times: { lyrics, ms: (ms as number[]).map((x) => Math.round(x)), ...(guessed.length ? { guessed } : {}), ...(lengthMs ? { lengthMs } : {}) } } : { timesLost: true as const }),
    ...(leftOut.length ? { leftOut } : {}),
  };
}

/** The last line's start: a recording shorter than this can't be the file's. */
export const lastLineMs = (t: LineTimes): number => t.ms[t.ms.length - 1] ?? 0;

/** What a clock is read from: the song's columns. */
export interface ClockRow {
  bpm?: number | null;
  time_signature?: string | null;
  chord_chart?: unknown;
  audio_url?: string | null;
  tempo_map?: unknown;
  first_downbeat_ms?: number | null;
}

/** The song's clock: its BPM and meter, and bar 1 and the tempo map when they are this recording's. */
export const clockOf = (row: ClockRow): TapClock => ({
  bpm: row.bpm ?? null,
  meter: songMeter({ timeSignature: row.time_signature, chart: asSongChart(row.chord_chart) }),
  firstDownbeatMs: bar1For(row.tempo_map, row.first_downbeat_ms, row.audio_url),
  tempo: tempoMapFor(row.tempo_map, row.audio_url),
});

/**
 * The file's times are moments of the recording, kept in beats from bar 1.
 * When what the beats are counted with changes afterwards (bar 1 set, the
 * meter, a tempo map, the BPM, another file), they are placed again, so each
 * line still starts at its moment. With no recording the band's own tempo
 * leads: only the meter counts. null: nothing to change (lines tapped by
 * hand are never moved here).
 */
export function lrcPlacedAgain(timing: unknown, before: ClockRow, after: ClockRow): LineTiming | null {
  const t = asLineTiming(timing);
  if (t?.from !== 'lrc') return null;
  const old = after.audio_url ? clockOf(before) : { ...clockOf(before), bpm: 60, firstDownbeatMs: null, tempo: null };
  const now = after.audio_url ? clockOf(after) : { ...clockOf(after), bpm: 60, firstDownbeatMs: null, tempo: null };
  // On a recording, the file's own moments: also when the beats were counted with a wrong BPM or bar 1 before.
  const moments = after.audio_url && t.ms ? t.ms : null;
  if (!(now.bpm && now.bpm > 0) || !(moments || (old.bpm && old.bpm > 0))) return null;
  const at = t.at.map((x, i) => Math.max(MIN_LINE_TICK, Math.round(ticksOfMs(moments ? moments[i] : msOfTicks(x, old), now) * 100) / 100));
  return at.every((x, i) => Math.abs(x - t.at[i]) < 0.02) ? null : { ...t, at };
}

/**
 * Lines tapped along the recording: their moments in it stay when bar 1, the way the tempo is counted (÷2, ×2) or
 * its tempo map change, on the same file. A BPM alone, with no map, is the band's own tempo: the lines keep their
 * beats and follow it. Bars per line are the band's bars: never moved. null: nothing to change.
 */
export function tapsPlacedAgain(timing: unknown, before: ClockRow, after: ClockRow): LineTiming | null {
  const t = asLineTiming(timing);
  if (!t || t.from || t.mode !== 'tap' || !before.audio_url || before.audio_url !== after.audio_url) return null;
  const old = clockOf(before);
  const now = clockOf(after);
  if (!(old.bpm && old.bpm > 0 && now.bpm && now.bpm > 0)) return null;
  const sameFile = (old.firstDownbeatMs ?? 0) === (now.firstDownbeatMs ?? 0) && !old.tempo && !now.tempo;
  if (sameFile && ![0.5, 2].includes(Math.round((now.bpm / old.bpm) * 100) / 100)) return null;
  const place = (x: number) => Math.max(MIN_LINE_TICK, Math.round(ticksOfMs(msOfTicks(x, old), now) * 100) / 100);
  const at = t.at.map(place);
  if (at.every((x, i) => Math.abs(x - t.at[i]) < 0.02)) return null;
  return { ...t, at, ...(t.over ? { over: t.over.map(([i, n]) => [i, Math.max(0.01, Math.round((place(t.at[i] + n) - at[i]) * 100) / 100)] as [number, number]) } : {}) };
}

/** Whichever way the lines were timed. */
export const linesPlacedAgain = (timing: unknown, before: ClockRow, after: ClockRow): LineTiming | null => lrcPlacedAgain(timing, before, after) ?? tapsPlacedAgain(timing, before, after);

/**
 * The times as the song keeps them, for the words it is saved with: lines
 * still there keep theirs (lineTimingCarry), new ones are named to tap again.
 * null with no BPM, or when nothing of the file's words is left.
 */
export function timingFromLineTimes(times: LineTimes, lyrics: string, clock: TapClock): CarriedTiming | null {
  const timing = timingFromTaps(times.lyrics, times.ms, clock);
  if (!timing) return null;
  const order = tapLines(times.lyrics);
  const retap = (times.guessed ?? []).flatMap((k) => (order[k] ? [order[k].line] : []));
  // The same lines on a plain clock (a beat a second): their moments, chord rows included.
  const plain: TapClock = { bpm: 60, meter: { num: 4, den: 4 } as TapClock['meter'], firstDownbeatMs: null, tempo: null };
  const ms = timingFromTaps(times.lyrics, times.ms, plain)?.at.map((x) => Math.round(msOfTicks(x, plain)));
  return carryLineTiming(times.lyrics, lyrics, { ...timing, from: 'lrc', ...(ms ? { ms } : {}), ...(retap.length ? { retap } : {}) });
}

/** The file's times fit words the song already has (with its chords and sections): at most one line in five to tap again. */
export function timesFitWords(times: LineTimes, lyrics: string | null | undefined): boolean {
  if (!lyrics?.trim()) return false;
  const carried = timingFromLineTimes({ ...times, guessed: undefined }, lyrics, { bpm: 60, meter: { num: 4, den: 4 } as TapClock['meter'], firstDownbeatMs: null, tempo: null });
  return !!carried && carried.retap.length * 5 <= liveLines(lyrics).length;
}

/** The recording the times were made for isn't the band's: how long each is (s), or null when they agree or nothing says. */
export function otherLength(times: LineTimes, durationSeconds: number | null | undefined): { file: number; song: number } | null {
  if (!durationSeconds || durationSeconds <= 0) return null;
  const file = times.lengthMs ?? (lastLineMs(times) > durationSeconds * 1000 ? lastLineMs(times) : null);
  if (file == null || Math.abs(file - durationSeconds * 1000) <= 2000) return null;
  return { file: Math.round(file / 1000), song: Math.round(durationSeconds) };
}

/**
 * Not text at all: a sound, a picture, a zip, a Word or PDF file read as if it were a list or words.
 * By its opening, or by the control characters text never has (a few stray ones from a paste are fine).
 * An opening counts only with what nobody types after it: "RIFF 1:" is a musician's word, not a WAV.
 */
export function looksBinary(text: string): boolean {
  if (/^(PK\x03\x04|[\x89\uFFFD]PNG\r|ID3[\x02-\x04]\x00)/.test(text)) return true;
  if (/^%PDF-\d\.\d\s[\s\S]{0,4000}?\d+ \d+ obj/.test(text)) return true;
  // A RIFF file's header has its size in bytes, and zeros soon after.
  if (/^RIFF[\s\S]{1,8}(WAVE|AVI |WEBP)/.test(text) && /[\x00-\x08]/.test(text.slice(0, 40))) return true;
  // Zeros at the very end are padding.
  text = text.replace(/\x00+$/, '');
  // Not tabs, line ends, the soft breaks of a word processor, nor the end mark of old DOS files.
  const odd = text.match(/[\x00-\x08\x0E-\x19\x1B-\x1F]/g)?.length ?? 0;
  return odd > 2 && odd > text.length * 0.005;
}

/** A text file's bytes: UTF-8, UTF-16 with its mark, else the old Western encoding (accents in files from old players). */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // A broken byte or two in a UTF-8 file: the other accents are still right.
    const loose = new TextDecoder('utf-8').decode(bytes);
    const broken = loose.split('\ufffd').length - 1;
    const good = loose.match(/[\u0080-\ufffc]/g)?.length ?? 0;
    return good > broken * 2 ? loose : new TextDecoder('windows-1252').decode(bytes);
  }
}
