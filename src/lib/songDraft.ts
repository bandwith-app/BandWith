/**
 * The song editor's one draft (Dec 20 feedback, cases 35, 36, 41, 251).
 *
 * Every field an admin can change on a song lives here once: Easy and Expert
 * are two views of the same draft, its tabs too, so switching mode or tab
 * never loses a typed value, and one Save writes them all. Pure: no React,
 * no network (the save is `saveSongDraft` in songEdit.ts).
 *
 *   draftOf(song)                      → the draft as the song is stored
 *   draftChanges(song, draft)          → only the columns that changed
 *   mergeWithTheirs(base, draft, now)  → a bandmate saved meanwhile: their
 *                                        other fields stay, the same field
 *                                        changed by both is a conflict
 *   structureRows(lyrics, chart)       → "Verse · 8 bars · C F G C"
 */
import type { Song, SongChanges, SongStatus } from './services/songs';
import type { SongChart } from './ireal';
import { formValuesOf, joinChordsLink, splitChordsLink } from './songEdit';
import { songUpdatePayload, type SongFormValues } from './songPayload';
import { chartSectionChords, editableLyrics, parseLine, textSections } from './songFormat';
import { isChordToken } from './lyrics';
import { chartRoots, chordsApart, foldSemitones, lyricRoots, parseKey, phrasesSigned, prefersFlats, transposeChart, transposeKey, transposeLyrics } from './transpose';
import { keyLabel } from './ireal';
import { isStoredSongFile, safeHttpsUrl } from './services/songFiles';
import { filesOf, placeFiles } from './songAudio';
import { linesPlacedAgain, type ClockRow, type LineTimes } from './lrc';
import { linesKey, partsKey, sameTime, timeColumns, type DraftClock, type DraftLines, type DraftParts, type RecordingTime } from './songClock';
import { validLineTiming } from './lineTiming';
import type { PagesDraft } from './pages/draft';
import type { DigitalDraft } from './score/draft';
import { asBandMarks, marksToStore, mergeMarks, openMarks, sameMarks, type BandMarks } from './songPage/bandMarks';

/** A recording or a score: a stored file, a link, or a file picked and not uploaded yet. */
export interface FileSlot {
  ref: string | null;
  file: File | null;
  link: string;
}

export interface SongDraft {
  title: string;
  artist: string;
  genres: string[];
  status: SongStatus;
  /** songs.lyrics: words, chords on the words, section names, voice marks. */
  lyrics: string;
  chart: SongChart | null;
  /** What the band wrote on the song (songs.band_marks): signs on the words, style names, colors, shapes. */
  marks?: BandMarks | null;
  key: string;
  /** songs.score_shift: how many semitones the band has moved the song since its digital score was added. */
  scoreShift?: number;
  bpm: string;
  /** "" = the chart's, else 4/4. */
  timeSignature: string;
  countInBars: number;
  pickupBeats: number;
  backingTrack: boolean;
  durationSeconds: number;
  /** The recording. */
  audio: FileSlot;
  /** The backing track (335): its own file, beside the recording. */
  track: FileSlot;
  score: FileSlot;
  youtubeUrl: string;
  /** A Spotify track link (stored as spotify_id). */
  spotify: string;
  /** Band notes and the chords link share songs.notes ("Chords: https://…"), kept apart here. */
  bandNotes: string;
  chordsUrl: string;
  /**
   * Times read from a .lrc file (lrc.ts), not saved yet: null, the song keeps the
   * timing it has. Save turns them into songs.line_timing (songDraftSave.ts).
   */
  lineTimes?: LineTimes | null;
  /** The recording's own tempo and bar 1, once touched here (null: as the song has them). Only its file's (clockOn). */
  clock?: DraftClock | null;
  /** When each line starts, and the parts the file plays, once set here. Only their file's (linesOn, partsOn). */
  lines?: DraftLines | null;
  parts?: DraftParts | null;
  /** The pages of its score, once touched here (null: as the song has them). They have a table of their own (336): saved beside the song (useSongEdit). */
  pages?: PagesDraft | null;
  /** Its digital score, once touched here (null: as the song has it). Tables of its own too (320): sent after the song. */
  digital?: DigitalDraft | null;
}

export type DraftField = keyof SongDraft;

export const slotOf = (ref: string | null | undefined): FileSlot => ({
  ref: ref && isStoredSongFile(ref) ? ref : null,
  file: null,
  link: ref && !isStoredSongFile(ref) ? ref : '',
});

/** What a slot stores: the link typed, else the stored file; a picked file is "pending". */
export const slotValue = (s: FileSlot): string | null => (s.file ? '\u0000pending' : s.link.trim() ? safeHttpsUrl(s.link) ?? s.link.trim() : s.ref);

/** A file's name for what is made on it: its address, or a picked one's name and size. */
const slotId = (s: FileSlot): string | null => (s.file ? `file:${s.file.name}:${s.file.size}` : slotValue(s));

/** The file the band plays the song with (songs.audio_url once saved): picked here, stored, or a link; null: none. */
export function frontFile(d: Pick<SongDraft, 'audio' | 'track' | 'backingTrack'>): { id: string; source: File | string } | null {
  const id = placeFiles({ recording: slotId(d.audio), track: slotId(d.track) }, d.backingTrack).audio_url;
  if (!id) return null;
  const slot = id === slotId(d.audio) ? d.audio : d.track;
  return { id, source: slot.file ?? id };
}

/** The tempo and bar 1 set here, while the file they were set on is still the one in front. */
export const clockOn = (d: SongDraft): DraftClock | null => (d.clock && d.clock.on === frontFile(d)?.id ? d.clock : null);

/** Bars per line are the band's, whatever the file; taps are the file's. */
export const linesOn = (d: SongDraft): DraftLines | null => (d.lines && (d.lines.timing?.mode === 'bars' || d.lines.on === (frontFile(d)?.id ?? null)) ? d.lines : null);
export const partsOn = (d: SongDraft): DraftParts | null => (d.parts && d.parts.on === frontFile(d)?.id ? d.parts : null);

/** What the beats of the draft's lines are counted with. `time`: the recording's, when it isn't set here. */
export const countedWith = (d: SongDraft, time: RecordingTime | null): ClockRow => {
  const on = frontFile(d)?.id ?? null;
  const now = clockOn(d) ?? time;
  return { bpm: Number(d.bpm) || null, time_signature: d.timeSignature || null, chord_chart: d.chart, audio_url: on, ...(on && now ? timeColumns(now, on) : { tempo_map: null, first_downbeat_ms: null }) };
};

/**
 * The same draft with its files uploaded: what was set on a picked file is the stored one's. Its lines are counted
 * here with what was set on it, all there is. A file stored already has a tempo and a bar 1 of its own, not in the
 * draft: its lines go on as they are, and are counted by the save, which reads them (songDraftSave.ownColumns).
 */
export const timesWithFiles = (picked: SongDraft, stored: SongDraft): SongDraft => {
  const [clock, lines, parts] = [clockOn(picked), linesOn(picked), partsOn(picked)];
  const on = frontFile(stored)?.id ?? null;
  if (typeof frontFile(picked)?.source === 'string') return { ...stored, clock, lines, parts };
  return { ...stored, clock: clock && on ? { ...clock, on } : null, lines: lines && { ...lines, on, counted: undefined, timing: (lines.counted && linesPlacedAgain(lines.timing, lines.counted, countedWith(picked, null))) ?? lines.timing }, parts: parts && on ? { ...parts, on } : null };
};

/** What was set on a picked file goes with it: neither can be kept on the device. */
export const timesToKeep = (d: SongDraft): Pick<SongDraft, 'clock' | 'lines' | 'parts'> => {
  const keep = <T extends { on: string | null }>(x: T | null | undefined): T | null => (x && !x.on?.startsWith('file:') ? x : null);
  return { clock: keep(d.clock), lines: keep(d.lines), parts: keep(d.parts) };
};

/** A file picked and not uploaded yet: only this device's memory has it. */
export const hasPickedFile = (d: Pick<SongDraft, 'audio' | 'track' | 'score' | 'pages' | 'digital'>): boolean => !!(d.digital?.file || d.audio.file || d.track.file || d.score.file || Object.keys(d.pages?.adds ?? {}).length);

export const spotifyLink = (id?: string | null) => (id ? `https://open.spotify.com/track/${id}` : '');
const spotifyIdOf = (link: string): string | null => link.trim().match(/spotify(?::|\.com\/)(?:.*?)track[:/]([a-zA-Z0-9]{10,40})/)?.[1] ?? null;

export function draftOf(song: Song): SongDraft {
  const v = formValuesOf(song);
  const notes = splitChordsLink(song.notes);
  const files = filesOf(song);
  const { chart, marks } = openMarks(song);
  return {
    title: v.title,
    artist: v.artist,
    genres: v.genres,
    status: song.status,
    lyrics: v.lyrics,
    chart,
    marks,
    key: v.key,
    scoreShift: song.score_shift ?? 0,
    bpm: v.bpm,
    timeSignature: v.timeSignature ?? '',
    countInBars: v.countInBars ?? 1,
    pickupBeats: v.pickupBeats ?? 0,
    backingTrack: !!v.backingTrack,
    durationSeconds: v.durationSeconds,
    audio: slotOf(files.recording),
    track: slotOf(files.track),
    score: slotOf(song.chart_url),
    youtubeUrl: song.youtube_url || '',
    spotify: spotifyLink(song.spotify_id),
    bandNotes: notes.notes,
    chordsUrl: notes.chordsUrl,
    lineTimes: null,
    clock: null,
    lines: null,
    parts: null,
  };
}

/** JSON with sorted keys at every level (jsonb gives keys back in its own order). */
const stable = (v: unknown): string =>
  JSON.stringify(v ?? null, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x) && !(x instanceof File)
      ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, (x as Record<string, unknown>)[k]]))
      : x instanceof File
        ? `file:${x.name}:${x.size}`
        : x,
  );

export const sameField = (k: DraftField, a: SongDraft, b: SongDraft): boolean => {
  if (k === 'audio' || k === 'track' || k === 'score') return slotValue(a[k]) === slotValue(b[k]) && (a[k].file === b[k].file || (!a[k].file && !b[k].file));
  if (k === 'bandNotes' || k === 'chordsUrl') return a[k].trim() === b[k].trim();
  if (k === 'genres') return a.genres.join(',').toLowerCase() === b.genres.join(',').toLowerCase();
  // What a phrase says of its chart is put on when it is saved, and is nobody's change.
  if (k === 'chart') return stable(a.chart && phrasesSigned(a.chart)) === stable(b.chart && phrasesSigned(b.chart));
  // Not in the song's row: any here are changes.
  if (k === 'pages') return a.pages === b.pages || (!a.pages && !b.pages);
  if (k === 'clock') {
    const [x, y] = [clockOn(a), clockOn(b)];
    return x === y || (!!x && !!y && sameTime(x, y));
  }
  if (k === 'lines') {
    const [x, y] = [linesOn(a), linesOn(b)];
    return x === y || (!!x && !!y && linesKey(x.timing) === linesKey(y.timing));
  }
  if (k === 'parts') {
    const [x, y] = [partsOn(a), partsOn(b)];
    return x === y || (!!x && !!y && partsKey(x) === partsKey(y));
  }
  // A draft kept before the field was there says nothing of it.
  if (k === 'scoreShift') return (a.scoreShift ?? 0) === (b.scoreShift ?? 0);
  if (k === 'digital') return a.digital === b.digital || (!a.digital && !b.digital);
  // The copy of the chart's signs belongs to the chart.
  if (k === 'marks') return sameMarks({ ...a.marks, bars: undefined }, { ...b.marks, bars: undefined });
  return stable(a[k]) === stable(b[k]);
};

export const DRAFT_FIELDS: readonly DraftField[] = [
  'title', 'artist', 'genres', 'status', 'lyrics', 'chart', 'marks', 'key', 'bpm', 'timeSignature', 'countInBars', 'pickupBeats',
  'scoreShift', 'backingTrack', 'durationSeconds', 'audio', 'track', 'score', 'youtubeUrl', 'spotify', 'bandNotes', 'chordsUrl', 'lineTimes', 'clock', 'lines', 'parts', 'pages', 'digital',
];

/** A field in words ("changed meanwhile", a change not saved). */
export const draftFieldLabel = (k: DraftField, t: (key: string) => string): string =>
  ({
    title: t('Title'),
    artist: t('Artist'),
    genres: t('Genre'),
    status: t('Status'),
    lyrics: t('Lyrics'),
    chart: t('Chord chart'),
    marks: t('Signs and styles'),
    key: t('Key'),
    bpm: 'BPM',
    timeSignature: t('Time signature'),
    countInBars: t('Count-in'),
    pickupBeats: t('Count-in'),
    scoreShift: t('Digital score'),
    backingTrack: t('Played with a backing track'),
    durationSeconds: t('Length'),
    audio: t('Recording'),
    track: t('Backing track'),
    score: t('Score'),
    youtubeUrl: t('YouTube video'),
    spotify: t('Spotify'),
    bandNotes: t('Band notes'),
    chordsUrl: t('Chords link'),
    lineTimes: t('Lyrics timing'),
    clock: t('Tempo of the recording'),
    lines: t('Lyrics timing'),
    parts: t('Song parts'),
    pages: t('Score'),
    digital: t('Digital score'),
  })[k] ?? '';

/**
 * The song as the editor edits it: its lyrics as words with chords inline (JSON or the old chord-line
 * format turned into that, like the chord editor), so a chord never lands on JSON (audit 09 #8) and
 * opening the editor changes nothing by itself.
 */
export const asEdited = (s: Song): Song => {
  const lyrics = editableLyrics(s.lyrics ?? null);
  return lyrics === (s.lyrics || '') ? s : ({ ...s, lyrics } as Song);
};

/** The fields of the draft that differ from the song as stored. */
export const changedFields = (song: Song, draft: SongDraft): DraftField[] => {
  const opened = draftOf(song);
  return DRAFT_FIELDS.filter((k) => !sameField(k, opened, draft));
};

const formValuesOfDraft = (song: Song, d: SongDraft): SongFormValues => ({
  ...formValuesOf(song),
  title: d.title,
  artist: d.artist,
  genres: d.genres,
  chartUrl: slotValue(d.score),
  youtubeUrl: safeHttpsUrl(d.youtubeUrl) ?? (d.youtubeUrl.trim() || null),
  lyrics: d.lyrics,
  bpm: d.bpm,
  key: d.key,
  durationSeconds: d.durationSeconds,
  timeSignature: d.timeSignature,
  countInBars: d.countInBars,
  pickupBeats: d.pickupBeats,
  backingTrack: d.backingTrack,
});

/**
 * The columns to write: only what changed since `song` (a bandmate's edit to
 * another field stays). `chordsLabel`: the word the chords link is saved
 * under ("Chords", translated by the caller).
 */
export function draftChanges(song: Song, draft: SongDraft, chordsLabel = 'Chords'): SongChanges {
  const opened = draftOf(song);
  const out: SongChanges = songUpdatePayload(formValuesOf(song), formValuesOfDraft(song, draft));
  // A link not touched stays as it was stored: the draft reads it tidied (no spaces around, https), and
  // another field's save would write it back so.
  for (const [field, column] of [['score', 'chart_url'], ['youtubeUrl', 'youtube_url']] as const)
    if (sameField(field, opened, draft)) delete out[column];
  // Its files, each in its place. Saying again which is in front does no harm (335 keeps them in order). On a song
  // with two, a save that changes the one in front names both: one that doesn't is taken for an older app's, and refused.
  if (!sameField('audio', opened, draft) || !sameField('track', opened, draft) || (draft.backingTrack !== opened.backingTrack && song.other_audio_url)) {
    const had = filesOf(song);
    const files = placeFiles(
      { recording: sameField('audio', opened, draft) ? had.recording : slotValue(draft.audio), track: sameField('track', opened, draft) ? had.track : slotValue(draft.track) },
      draft.backingTrack,
    );
    if (files.audio_url !== (song.audio_url || null)) out.audio_url = files.audio_url;
    if (files.other_audio_url !== (song.other_audio_url || null) || (song.other_audio_url && 'audio_url' in out)) out.other_audio_url = files.other_audio_url;
  }
  // Notes are written only when the band notes or the link changed: rewriting the
  // same notes under another label would look like a change to everyone.
  delete out.notes;
  if (!sameField('bandNotes', opened, draft) || !sameField('chordsUrl', opened, draft)) {
    const next = joinChordsLink(draft.bandNotes, draft.chordsUrl, chordsLabel);
    if (next !== (song.notes || '').trim()) out.notes = next || null;
  }
  if (!sameField('chart', opened, draft)) out.chord_chart = draft.chart && phrasesSigned(draft.chart);
  // The signs are found again on the words, or the bars, saved with them. A song read without the
  // column (kept on a phone by an older app) is not written as if it had none.
  const wrote = !sameField('marks', opened, draft);
  if (wrote || (song.band_marks !== undefined && ('lyrics' in out || 'chord_chart' in out))) {
    const next = marksToStore(draft.marks ?? null, draft.lyrics, draft.chart);
    if (!sameMarks(next, asBandMarks(song.band_marks))) out.band_marks = next;
  }
  if (draft.status !== song.status) out.status = draft.status;
  // Only for a database that has the column (346).
  if (song.score_shift !== undefined && !sameField('scoreShift', opened, draft)) out.score_shift = draft.scoreShift ?? 0;
  if (!sameField('spotify', opened, draft)) {
    const id = spotifyIdOf(draft.spotify);
    if ((id ?? null) !== (song.spotify_id ?? null)) out.spotify_id = draft.spotify.trim() ? id : null;
  }
  return out;
}

/**
 * The draft as the song will hold it once written: spaces around a title go, a Spotify share link becomes
 * the track's. What is kept to be sent later is this, so that, met on the server, it is seen as mine.
 */
export const draftAsStored = (song: Song, draft: SongDraft, chordsLabel?: string): SongDraft => ({
  ...draftOf(asEdited({ ...song, ...draftChanges(song, draft, chordsLabel) } as Song)),
  lineTimes: draft.lineTimes ?? null,
  clock: clockOn(draft),
  lines: linesOn(draft),
  parts: partsOn(draft),
});

/**
 * The band's transpose: key, chart and the chords in the lyrics move, and the digital score with them. A score
 * picked in this draft starts at 0 and counts only what is moved after it.
 */
export function transposeDraft(d: SongDraft, by: number): SongDraft {
  const flats = prefersFlats(d.key || keyLabel(d.chart?.key), by);
  return {
    ...d,
    key: parseKey(d.key) ? transposeKey(d.key, by) : d.key,
    chart: d.chart ? transposeChart(d.chart, by) : d.chart,
    lyrics: d.lyrics ? transposeLyrics(d.lyrics, by, flats) : d.lyrics,
    scoreShift: foldSemitones((d.scoreShift ?? 0) + by),
    ...(d.digital?.file ? { digital: { ...d.digital, shift: foldSemitones((d.digital.shift ?? 0) + by) } } : {}),
  };
}

export interface DraftConflict {
  field: DraftField;
  /** The value in my draft and the one stored now, as the draft holds them. */
  mine: unknown;
  theirs: unknown;
}

/** How far the song moved from `a` to `b`: by the key in its mode, else the chart's chords, else the words'. Null: none can tell. */
function songMoved(a: SongDraft, b: SongDraft): number | null {
  const [x, y] = [parseKey(a.key), parseKey(b.key)];
  if (x && y && x.minor === y.minor) return foldSemitones(y.pc - x.pc);
  return chordsApart(chartRoots(a.chart), chartRoots(b.chart)) ?? chordsApart(lyricRoots(a.lyrics), lyricRoots(b.lyrics));
}

/**
 * The number of my draft on theirs. Theirs is the one that stands for the score's file as it is now (they may
 * have replaced it), so mine is never written over it: only how far I moved (they didn't move the song), or how
 * far my song is from theirs (they did).
 */
export function mergedShift(base: SongDraft, mine: SongDraft, theirs: SongDraft): number {
  const by = (mine.scoreShift ?? 0) - (base.scoreShift ?? 0);
  if (songMoved(base, theirs) === 0) return foldSemitones((theirs.scoreShift ?? 0) + by);
  const apart = songMoved(theirs, mine);
  if (apart !== null) return foldSemitones((theirs.scoreShift ?? 0) + apart);
  // Nothing to compare. At 0 where it wasn't: a new file, and only my move counts on it.
  return !theirs.scoreShift && base.scoreShift ? foldSemitones(by) : (mine.scoreShift ?? 0);
}

/**
 * After the question: the number that goes with the chords on the page. `next`: the draft with what was chosen;
 * `asked`: the fields the question was about.
 */
export function resolvedShift(how: 'mine' | 'theirs' | 'both', next: SongDraft, theirs: SongDraft, asked: readonly DraftField[]): number | undefined {
  if (how !== 'theirs') return next.scoreShift;
  const has = (k: DraftField) => asked.includes(k);
  // The chart's chords are what the score follows; without one, the words'.
  if (next.chart) return sameField('chart', next, theirs) && (has('chart') || has('key')) ? theirs.scoreShift : next.scoreShift;
  if (has('lyrics') && /\[[A-G]/.test(theirs.lyrics)) return theirs.scoreShift;
  return has('key') ? theirs.scoreShift : next.scoreShift;
}

/**
 * A bandmate saved the song after the editor opened it (`base`); `theirs` is
 * the song as stored now. Per field: one I didn't change takes theirs; one
 * they didn't change (or changed to the same) keeps mine; one both changed
 * differently is a conflict. `draft` = mine moved onto theirs; `write` = the
 * columns to write over theirs when there is no conflict.
 */
export function mergeWithTheirs(
  base: Song,
  mine: SongDraft,
  theirs: Song,
  chordsLabel = 'Chords',
): { draft: SongDraft; write: SongChanges; conflicts: DraftConflict[] } {
  const b = draftOf(base);
  const now = draftOf(theirs);
  const draft = { ...mine } as SongDraft;
  const conflicts: DraftConflict[] = [];
  for (const k of DRAFT_FIELDS) {
    const iChanged = !sameField(k, b, mine);
    const theyChanged = !sameField(k, b, now);
    if (!iChanged) (draft as unknown as Record<string, unknown>)[k] = now[k];
    // Never asked about: it goes with the key and the chords.
    else if (k === 'scoreShift') draft.scoreShift = mergedShift(b, mine, now);
    else if (k === 'marks' && theyChanged) {
      // Two people's signs stay both; only the same one, changed two ways, is asked about.
      const both = mergeMarks(b.marks ?? null, mine.marks ?? null, now.marks ?? null);
      draft.marks = both.marks;
      if (both.clash) conflicts.push({ field: k, mine: mine.marks, theirs: now.marks });
    }
    else if (theyChanged && !sameField(k, now, mine)) conflicts.push({ field: k, mine: mine[k], theirs: now[k] });
  }
  // They timed the lines meanwhile: times from my file never go over theirs without asking.
  if (mine.lineTimes && stable(theirs.line_timing) !== stable(base.line_timing) && validLineTiming(theirs.line_timing, theirs.lyrics))
    conflicts.push({ field: 'lineTimes', mine: mine.lineTimes, theirs: null });
  return { draft, write: conflicts.length ? {} : draftChanges(theirs, draft, chordsLabel), conflicts };
}

/** "Keep both": their notes first, then mine, never the same text twice. */
export function keepBothNotes(mine: string, theirs: string): string {
  const a = theirs.trim();
  const b = mine.trim();
  if (!a) return b;
  if (!b || a.includes(b)) return a;
  if (b.includes(a)) return b;
  return `${a}\n${b}`;
}

// ── Structure (Expert) ──

export interface StructureRow {
  /** The section's name as written ("Verse", "A"); '' before the first one. */
  name: string;
  /** Bars in the chart; null when the song has no chart. */
  bars: number | null;
  /** Sung lines (the lyrics' sections). */
  lines: number;
  /** The progression: the first loop of the section's chords. */
  chords: string[];
}

/** The shortest loop the chords repeat, then no chord twice in a row. */
function progression(seq: string[], max = 8): string[] {
  let loop = seq;
  for (let p = 1; p * 2 <= seq.length; p++) {
    if (seq.length % p === 0 && seq.every((c, i) => c === seq[i % p])) {
      loop = seq.slice(0, p);
      break;
    }
  }
  const out = loop.filter((c, i) => i === 0 || c !== loop[i - 1]);
  return out.length > max ? [...out.slice(0, max), '…'] : out;
}

export function structureRows(lyrics: string | null | undefined, chart: SongChart | null | undefined): StructureRow[] {
  if (chart?.sections?.length) {
    return chart.sections.map((s) => ({
      name: s.label ?? '',
      bars: s.bars.reduce((n, bar) => n + (bar.span && bar.span > 1 ? bar.span : 1), 0),
      lines: 0,
      chords: progression(chartSectionChords(s).map((bar) => bar.join(' ')).filter((c) => c && c !== 'N.C.')),
    }));
  }
  const text = lyrics || '';
  const all = text.split('\n');
  return textSections(text)
    .filter((s) => s.name != null || s.lines.length > 0)
    .map((s) => {
      const chords: string[] = [];
      let lines = 0;
      for (const i of s.lines) {
        const m = parseLine(all[i]);
        if (!m.row) lines += 1;
        for (const w of m.words) for (const c of w.chords) if (isChordToken(c.chord)) chords.push(c.chord);
        for (const c of m.tail) if (isChordToken(c)) chords.push(c);
      }
      return { name: s.name ?? '', bars: null, lines, chords: progression(chords) };
    });
}

/** Lyrics with the chords taken out: the words only (a chords-only change says "Chords saved"). */
export const wordsOf = (lyrics: string | null | undefined): string =>
  (lyrics || '')
    .split('\n')
    .map((l) => (parseLine(l).row ? '' : l.replace(/\[([^\]\s]{1,16})\]/g, (m, c: string) => (isChordToken(c) ? '' : m)).replace(/\s+/g, ' ').trim()))
    .filter(Boolean)
    .join('\n');

