/**
 * Setlist awareness (live v2, plan docs/plans/live-v2-and-feedback.md §L5).
 *
 * - The start cue: who starts a song, how, on what, and how long before the
 *   band joins. Set per song (songs.start_cue), overridden per setlist
 *   (setlist_songs.start_cue): a field in the override wins, a null there
 *   clears the song's.
 * - The thin "4/12 Superstition · Next: Valerie" line and when the Up next
 *   card shows (last section, or the last 8 bars).
 *
 * Pure: no React, no clock, no words (the screen translates the parts).
 */
import { inSetCount, stepOver } from './stageLive';
import { groupSets, headShown, setLabel } from './setMarks';
import { sharesInstrument } from './instruments';
import { isChordToken } from './lyrics';
import type { PlayheadPosition, Timeline } from './playhead';
import { setShift } from './songPage/setKeys';
import { foldSemitones, prefersFlats, transposeChord, type Spelling } from './transpose';

// ── the start cue ─────────────────────────────────────────────────────────

export const CUE_HOWS = ['count_in', 'drum_fill', 'chord', 'note', 'pad', 'track', 'free'] as const;
export type CueHow = (typeof CUE_HOWS)[number];

export interface StartCue {
  /** Who starts: a band member (user id) and / or an instrument ("Drums"). */
  who?: { userId?: string; instrument?: string };
  how?: CueHow;
  /** The first chord or note ("Em7", "E"), in the song's own key, as its words and chart are written: the setlist's cue too. */
  first?: string;
  /** Bars, then beats, the starter plays before the band joins. */
  bars?: number;
  beats?: number;
  /** A short free note ("wait for the singer's nod"). */
  note?: string;
}

export const CUE_NOTE_MAX = 140;
const CUE_FIRST_MAX = 16;

const text = (v: unknown, max: number): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const s = v.replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : undefined;
};
const whole = (v: unknown, max: number): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : undefined;

const isEmpty = (c: StartCue) => !c.who && !c.how && !c.first && c.bars === undefined && c.beats === undefined && !c.note;

/** A stored cue (jsonb) → a clean one; null when there is nothing in it. */
export function parseStartCue(raw: unknown): StartCue | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: StartCue = {};
  const w = r.who && typeof r.who === 'object' && !Array.isArray(r.who) ? (r.who as Record<string, unknown>) : null;
  if (w) {
    const userId = text(w.userId, 64);
    const instrument = text(w.instrument, 40);
    if (userId || instrument) out.who = { ...(userId ? { userId } : {}), ...(instrument ? { instrument } : {}) };
  }
  if (typeof r.how === 'string' && (CUE_HOWS as readonly string[]).includes(r.how)) out.how = r.how as CueHow;
  const first = text(r.first, CUE_FIRST_MAX);
  if (first) out.first = first;
  const bars = whole(r.bars, 32);
  if (bars !== undefined) out.bars = bars;
  const beats = whole(r.beats, 32);
  if (beats !== undefined) out.beats = beats;
  const note = text(r.note, CUE_NOTE_MAX);
  if (note) out.note = note;
  return isEmpty(out) ? null : out;
}

const FIELDS = ['who', 'how', 'first', 'bars', 'beats', 'note'] as const;

/**
 * The cue this gig uses: the song's, with the setlist's override on top. A
 * field set in the override wins; a field set to null there clears the
 * song's (this gig nobody plays a fill); a field left out keeps the song's.
 */
export function resolveStartCue(song: unknown, override: unknown): StartCue | null {
  const base = parseStartCue(song) ?? {};
  if (!override || typeof override !== 'object' || Array.isArray(override)) return isEmpty(base) ? null : base;
  const o = override as Record<string, unknown>;
  const parsed = parseStartCue(o) ?? {};
  const out: StartCue = { ...base };
  for (const f of FIELDS) {
    if (!(f in o)) continue;
    if (o[f] === null) delete out[f];
    else if (parsed[f] !== undefined) (out as Record<string, unknown>)[f] = parsed[f];
  }
  return isEmpty(out) ? null : out;
}

/** The chords in a few words moved, whatever stands between them ("E, G", "E,G", "E-G", "(E)", "E | G"); the words stay. */
function moveChords(text: string, by: number, flats: Spelling): string {
  const plain = (x: string) => x.replace(/♭/g, 'b').replace(/♯/g, '#');
  const isChord = (x: string) => isChordToken(plain(x));
  const moved = (x: string) => (isChord(x) ? transposeChord(plain(x), by, flats) : x);
  const words = (run: string) =>
    isChord(run)
      ? moved(run)
      : run
          .split(/([,;:.|·>\u2192–—()[\]]+)/)
          .map((piece) => {
            // "E-G", but not "E-Bow": a hyphen or a slash may be inside a name.
            const parts = piece.split(/([-/+]+)/);
            return isChord(piece) || parts.some((x, i) => i % 2 === 0 && !isChord(x)) ? moved(piece) : parts.map(moved).join('');
          })
          .join('');
  // "D.C.", "D.S.", "N.C.", also after "intro:": signs of the score, not chords. A chord at the end of a sentence is one.
  return text.replace(/\S+/g, (run) =>
    run
      .split(/(\b[A-Z]\.[A-Z]\b\.?)/)
      .map((x, i) => (i % 2 ? x : words(x)))
      .join(''),
  );
}

/**
 * The cue as it is played in this setlist: its chord follows the setlist's key (330) and `mine`, this reader's own
 * on top, with the song's chords. Both cues, the song's and the setlist's, are kept in the song's own key, so a
 * setlist moved to another key later still says the right chord. Every screen that names a cue goes through here.
 */
export function playedCue(song: { key?: string | null; ownKey?: string | null; startCue?: unknown; setlistStartCue?: unknown }, mine = 0): StartCue | null {
  const cue = resolveStartCue(song.startCue, song.setlistStartCue);
  const own = song.ownKey ?? song.key;
  const by = foldSemitones(setShift(song.key, own) + mine);
  if (!cue?.first || !by) return cue;
  const flats = prefersFlats(own, by);
  return { ...cue, first: moveChords(cue.first, by, flats) };
}

/** The first chord played (prefills "first chord or note"). */
export function firstChordOf(timeline: Timeline | null | undefined, from = 0): string | undefined {
  for (const bar of timeline?.bars.slice(from) ?? []) {
    const chord = bar.chords?.find((c) => c && c !== 'N.C.' && c !== '/' && c !== '%');
    if (chord) return chord;
  }
  return undefined;
}

/** The cue names this phone's person: by account, or by the instrument they play. */
export function isMyCue(cue: StartCue | null | undefined, me: { userId?: string | null; instrument?: string | null }): boolean {
  const who = cue?.who;
  if (!who) return false;
  if (who.userId) return !!me.userId && who.userId === me.userId;
  return !!who.instrument && sharesInstrument(who.instrument, me.instrument);
}

/** How long the starter plays alone, in plain parts ("1 bar", "2 bars 2 beats"); null when not set. */
export function cueLength(cue: StartCue | null | undefined): { bars: number; beats: number } | null {
  if (!cue || (cue.bars === undefined && cue.beats === undefined)) return null;
  const bars = cue.bars ?? 0;
  const beats = cue.beats ?? 0;
  return bars || beats ? { bars, beats } : null;
}

// ── the setlist line and Up next ─────────────────────────────────────────

export interface SetlistLineSong {
  id?: string;
  title: string;
  /** setlist_songs.set_number. */
  setNumber?: number;
  setName?: string;
  /** One of the Spares (366). */
  spare?: boolean;
  /** The song the setlist was on when a spare was opened. */
  back?: boolean;
}

const setOf = (s: { setNumber?: number }) => (typeof s.setNumber === 'number' && s.setNumber >= 1 ? Math.floor(s.setNumber) : 1);

/**
 * The head over each place of the live order where a set starts ("Set 2", its name, "Spares"), as the gig's page
 * says them; no head at all when the night has one set with no name. A song moved across the break takes the set
 * of its new place, as it is saved (reorderRows).
 */
export function liveHeads(songs: readonly { setNumber?: number; setName?: string; spare?: boolean }[], t: (key: string, vars?: Record<string, string | number>) => string): (string | undefined)[] {
  const slots = songs
    .map((s) => ({ n: setOf(s), name: s.setName, spare: s.spare }))
    .sort((a, b) => Number(!!a.spare) - Number(!!b.spare) || a.n - b.n);
  const sets = groupSets(slots, (s) => s);
  const heads: (string | undefined)[] = [];
  if (!headShown(sets)) return heads;
  let at = 0;
  sets.forEach((set, i) => {
    heads[at] = setLabel(sets, i, t);
    at += set.items.length;
  });
  return heads;
}

/** The set each place is in (1, 2, …), the Spares 0; null when the night has one set. */
export function liveSets(songs: readonly { setNumber?: number; spare?: boolean }[]): number[] | null {
  const slots = songs.map((s) => (s.spare ? Infinity : setOf(s))).sort((a, b) => a - b);
  const numbers = [...new Set(slots.filter((n) => n !== Infinity))];
  return numbers.length > 1 ? slots.map((n) => numbers.indexOf(n) + 1) : null;
}

export interface SetlistLine {
  /**
   * 1-based, over the whole setlist: a song struck tonight keeps its number, and so do the ones after it. It is the
   * number on the saved setlist, its PDF and every other screen (2-E E2).
   */
  position: number;
  total: number;
  title: string;
  /** The next song still played; null on the last one. */
  next: { index: number; title: string } | null;
  /** This song was struck from tonight's set (still shown). */
  struck: boolean;
  /** This is the last song of that set to be played, and the night goes on with the next set. */
  ends: number | null;
  /** This song is a spare: it has no place; `next` is where the setlist was. */
  spare?: boolean;
}

/** "4/12 Superstition · Next: Valerie" (next steps over the struck songs). */
export function setlistLine(songs: SetlistLineSong[], index: number, skipped: ReadonlySet<string> = new Set()): SetlistLine | null {
  const song = songs[index];
  if (!song) return null;
  const isStruck = (s: SetlistLineSong) => !!s.id && skipped.has(s.id);
  let next: SetlistLine['next'] = null;
  if (song.spare) {
    const back = stepOver(songs, index, 1, skipped);
    if (back !== index) next = { index: back, title: songs[back].title };
  }
  // The Spares don't come by themselves.
  for (let i = index + 1; !song.spare && i < songs.length && !songs[i].spare; i++) {
    if (!isStruck(songs[i])) {
      next = { index: i, title: songs[i].title };
      break;
    }
  }
  const sets = next && !song.spare ? liveSets(songs) : null;
  const ends = next && sets && sets[next.index] !== sets[index] ? sets[index] : null;
  return { position: index + 1, total: inSetCount(songs), title: song.title, next, struck: isStruck(song), ends, ...(song.spare ? { spare: true } : {}) };
}

/** Up next shows in the last section, or in the last 8 bars. */
export const UP_NEXT_BARS = 8;

export function showUpNext(timeline: Timeline | null | undefined, pos: PlayheadPosition | null | undefined): boolean {
  if (!timeline || !pos || pos.before) return false;
  if (pos.done) return true;
  if (timeline.sections.length > 1 && pos.next === null) return true;
  return timeline.bars.length - pos.bar <= UP_NEXT_BARS;
}
