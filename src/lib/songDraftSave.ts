/**
 * The song editor's one Save (Dec 20 feedback, block 3: cases 35, 41, 42,
 * 251). Every changed column in one update, written only over the song as
 * the editor loaded it; a bandmate's save meanwhile is kept.
 */
import { hasTwoFiles, songFullColumns, type Song, type SongChanges as SongColumns } from '@/lib/services/songs';
import { supabase } from '@/lib/supabase';
import { requireWritten, NotSavedError } from '@/lib/saveAction';
import { t } from '@/lib/i18n';
import { notifySongUpdated } from '@/lib/services/setlistNotify';
import { songNewsBefore } from '@/lib/tellBand';
import { isStoredSongFile, removeSongFiles } from '@/lib/services/songFiles';
import { songFieldsChanged } from '@/lib/setlistChanges';
import { replacedFiles } from '@/lib/songPayload';
import { clockOn, countedWith, draftChanges, frontFile, linesOn, mergeWithTheirs, partsOn, type DraftConflict, type SongDraft } from '@/lib/songDraft';
import { filesAsStored, formValuesOf, lrcTimesAfter, otherTimesAfter, SONG_SAVED, timingForNewWords } from '@/lib/songEdit';
import { keptItsFile } from '@/lib/songAudio';
import { planColumns } from '@/lib/track/plan';
import { planLeads } from '@/lib/track/sections';
import { asLineTiming, lyricsHash, type LineTiming } from '@/lib/lineTiming';
import { linesKey, partsKey, timeColumns, timeKey, timeOf, type TimeRow } from '@/lib/songClock';
import { audioKey } from '@/lib/tempoMap';
import { bar1Marker, markedAudio } from '@/lib/trackBar1';
import { clockOf, linesPlacedAgain, timingFromLineTimes, type LineTimes } from '@/lib/lrc';
import { trackArrangementFor } from '@/lib/arrangement';
import { carryLineTiming, overKept, type CarriedTiming } from '@/lib/lineTimingCarry';
import { UserError } from '@/lib/userError';

export interface DraftSaveConflict {
  /** The song as stored now: the draft is rebased on it. */
  theirs: Song;
  /** My draft moved onto theirs (fields I didn't touch take theirs). */
  draft: SongDraft;
  conflicts: DraftConflict[];
  /** Who saved it (songs.updated_by, 285), when known. */
  by: string | null;
}

export interface DraftSaveResult {
  saved?: Song;
  conflict?: DraftSaveConflict;
  /** New words over a song with line timing (case 40): the timing followed them; `retap`: lines to tap again. */
  timing?: { kept: true; retap: number[] };
  /** Everything is saved but what was set on its new recording (tempo, bar 1, parts, lines): to be set again. */
  clockLost?: true;
}

/** What a plan is written again with. */
const PLAN_GOES_WITH = ['track_plan', 'audio_url', 'other_audio_url', 'backing_track', 'lyrics', 'time_signature', 'chord_chart', 'bpm'];

/** The song as stored now, with who last saved it (null when 285 is not applied yet). */
export async function readSongNow(id: string): Promise<(Song & { updated_by?: string | null }) | null> {
  for (const cols of [`${songFullColumns()}, updated_by`, songFullColumns()]) {
    const { data, error } = await supabase.from('songs').select(cols).eq('id', id).maybeSingle();
    if (error && /updated_by/.test(String((error as { message?: unknown }).message ?? ''))) continue;
    if (error) throw error;
    return (data as unknown as Song | null) ?? null;
  }
  return null;
}

/**
 * The editor's one Save: every changed column in one update, written only
 * over the song as the editor loaded it (`updated_at`, bumped by every save).
 * If a bandmate saved meanwhile, their fields stay and mine are written over
 * theirs; a field both changed comes back as a conflict (nothing written).
 * Throws when nothing was written (an error, or a quiet refusal).
 * Files picked in the draft must be uploaded first (their refs in the slots).
 * The status is not written here: the repertoire writes it (its storage
 * check and the files it adopts), after this save.
 */
export async function saveSongDraft(
  loaded: Song,
  draft: SongDraft,
  chordsLabel = t('Chords'),
  /** The song as the editor holds it (its lyrics as edited text): a bandmate's copy is compared the same way. */
  edited: (s: Song) => Song = (s) => s,
): Promise<DraftSaveResult> {
  let base = loaded;
  // Set on the Track page for this file: nothing else says where its bars and lines are.
  let mine = planLeads(draft) ? { ...draft, clock: null, lines: null, parts: null } : draft;
  for (let attempt = 0; attempt < 4; attempt++) {
    const { status, ...changes } = draftChanges(base, mine, chordsLabel);
    const setHere = SET_HERE.filter((k) => ON[k](mine));
    if (Object.keys(changes).length === 0 && !mine.lineTimes && !setHere.length) {
      // Only the status, which is written after this without looking: another one set meanwhile is asked about.
      const now = status === undefined ? null : await readSongNow(base.id).catch(() => null);
      if (!now || (now.updated_at || null) === (base.updated_at || null)) return { saved: base };
      const theirs = edited(now);
      const merged = mergeWithTheirs(base, mine, theirs, chordsLabel);
      if (merged.conflicts.length) return { conflict: { theirs, draft: merged.draft, conflicts: merged.conflicts, by: now.updated_by ?? null } };
      return { saved: theirs };
    }
    if ('band_marks' in changes && base.band_marks === undefined) {
      // Opened from a copy without the column: what the band wrote there is read before it is written over.
      const now = await readSongNow(base.id);
      if (now?.band_marks) {
        const seen = { ...base, band_marks: null, updated_at: base.updated_at } as Song;
        const theirs = { ...base, band_marks: now.band_marks } as Song;
        const merged = mergeWithTheirs(seen, mine, theirs, chordsLabel);
        base = theirs;
        mine = { ...mine, marks: merged.draft.marks };
        continue;
      }
    }
    /** What was set here on the file in front. One that comes there with this save is given no timings by the database (335): they are written right after. */
    let after: TimesRow | null = null;
    if (setHere.length) {
      const stored = await timesNow(base.id, !!mine.parts);
      const own = ownColumns(base, changes, mine, stored);
      const theirsToo = setHere.filter((k) => changedSince(k, mine, stored, own));
      if (theirsToo.length) {
        const now = await readSongNow(base.id);
        if (!now) throw new NotSavedError(t('Not saved. Nothing is lost.'));
        const theirs = edited(now);
        const merged = mergeWithTheirs(base, mine, theirs, chordsLabel);
        // Mine, chosen in the question that follows: then it goes over what they set.
        const again = Object.fromEntries(theirsToo.map((k) => [k, { ...mine[k], was: storedKey(k, stored) }])) as Partial<SongDraft>;
        return {
          conflict: { theirs, draft: { ...merged.draft, ...again }, conflicts: [...merged.conflicts.filter((c) => !theirsToo.some((k) => k === c.field)), ...theirsToo.map((k) => ({ field: k, mine: again[k], theirs: null }))], by: now.updated_by ?? null },
        };
      }
      const moves = 'audio_url' in changes || 'other_audio_url' in changes || ('backing_track' in changes && !!base.other_audio_url);
      if (moves && base.audio_url) after = own;
      else Object.assign(changes, own);
      // Lyrics stored the old way count their lines otherwise: saved as the editor reads them, with their timing.
      const words = (own.line_timing as LineTiming | null | undefined)?.hash;
      if (words && !('lyrics' in changes) && lyricsHash(stored.lyrics) !== words) (changes as Record<string, unknown>).lyrics = base.lyrics;
    }
    const linesHere = !!linesOn(mine);
    const marker = await bar1KeptWithOldFile(base, changes);
    if (marker) (changes as Record<string, unknown>).tempo_map = marker;
    const fromFile = mine.lineTimes && !linesHere ? await timingFromFile(base, changes, mine.lineTimes) : null;
    const carried = fromFile ?? (!linesHere && 'lyrics' in changes ? await timingForNewWords(base, changes.lyrics, { must: true }) : null);
    // Only the times were changed, and none of the words they belong to is left.
    if (Object.keys(changes).length === 0 && !carried && !after) return { saved: base };
    if (carried) (changes as Record<string, unknown>).line_timing = carried.timing;
    const placed = fromFile || linesHere ? null : await lrcTimesAfter(base, changes, carried?.timing);
    if (placed) (changes as Record<string, unknown>).line_timing = placed;
    const tapped = linesHere ? null : await tappedOnOldFile(base, changes);
    if (tapped) (changes as Record<string, unknown>).line_timing = tapped;
    const others = await otherTimesAfter(base, changes);
    if (others) (changes as Record<string, unknown>).other_audio_timing = others;
    // The Track page's bars go with the file, the tempo, the lyrics and the chart they were made on.
    if (mine.plan && PLAN_GOES_WITH.some((k) => k in changes)) {
      if ('track_plan' in changes && !('lyrics' in changes)) (changes as Record<string, unknown>).lyrics = base.lyrics;
      const { track_plan, ...times } = planColumns(base, changes, mine.plan);
      Object.assign(changes, { track_plan });
      // A file that comes in front with this save has its times cleared by the database (335): they go right after.
      const comes = 'audio_url' in changes || 'other_audio_url' in changes || ('backing_track' in changes && !!base.other_audio_url);
      if (mine.plan.file && base.audio_url && comes && Object.keys(times).length) after = times as TimesRow;
      else Object.assign(changes, times);
    }
    const at = base.updated_at || null;
    // Closed before its answer: the band still hears of it, if it was saved.
    const news = songNewsBefore(base, changes as Record<string, unknown>);
    const q = supabase.from('songs').update(changes as Record<string, unknown>).eq('id', base.id);
    const res = await (at ? q.eq('updated_at', at) : q.is('updated_at', null)).select('id, updated_at');
    if (res.error) {
      news?.done();
      throw res.error;
    }
    const rows = (res.data ?? []) as { id: string; updated_at?: string }[];
    if (rows.length > 0) {
      const files = await filesAsStored(base, changes);
      const saved = { ...base, ...(changes as Partial<Song>), ...files, updated_at: rows[0].updated_at ?? base.updated_at } as Song;
      await afterSave(base, changes, files, () => news?.done());
      if (after) {
        const { data, error } = await supabase.from('songs').update(after as Record<string, unknown>).eq('id', base.id).eq('audio_url', frontFile(mine)?.id ?? '').select('id, updated_at');
        const wrote = (data ?? []) as { updated_at?: string }[];
        if (error || !wrote.length) return { saved, clockLost: true };
        Object.assign(saved, after, { updated_at: wrote[0].updated_at ?? saved.updated_at });
      }
      // A file's times are new, not kept: only the lines it had no time for are named.
      return carried && (!fromFile || carried.retap.length) ? { saved, timing: { kept: true, retap: carried.retap } } : { saved };
    }
    news?.done();
    // Nothing written: someone saved meanwhile, or this user may not change it.
    const now = await readSongNow(base.id);
    if (!now || (now.updated_at || null) === at) requireWritten({ data: [], error: null });
    const theirs = edited(now!);
    // Field by field: what I didn't change takes theirs (the status too); the same field changed by both is asked.
    const merged = mergeWithTheirs(base, mine, theirs, chordsLabel);
    if (merged.conflicts.length) return { conflict: { theirs, draft: merged.draft, conflicts: merged.conflicts, by: now!.updated_by ?? null } };
    base = theirs;
    mine = merged.draft;
  }
  throw new NotSavedError(t('Not saved: the song keeps changing. Try again in a moment.'));
}

/**
 * Times from a .lrc file → songs.line_timing, with the BPM, the meter and the
 * recording this very save writes, and bar 1 and the tempo map as stored.
 */
async function timingFromFile(base: Song, changes: SongColumns, times: LineTimes): Promise<CarriedTiming | null> {
  const next = { ...base, ...changes } as Song;
  if (!(next.bpm && next.bpm > 0)) throw new UserError(t('Write the BPM: the line times need it.'));
  const { data, error } = await supabase.from('songs').select('lyrics, tempo_map, first_downbeat_ms, line_timing').eq('id', base.id).maybeSingle();
  if (error) throw error;
  const row = (data ?? {}) as { lyrics?: string | null; tempo_map?: unknown; first_downbeat_ms?: number | null; line_timing?: unknown };
  const set = changes as { tempo_map?: unknown; first_downbeat_ms?: number | null };
  const map = 'tempo_map' in set ? set.tempo_map : row.tempo_map;
  const bar1 = 'first_downbeat_ms' in set ? set.first_downbeat_ms : row.first_downbeat_ms;
  // A track that plays only some of its sections: times along the whole of it can't be placed.
  if (trackArrangementFor((next as { track_arrangement?: unknown }).track_arrangement, next.audio_url)) return null;
  const timing = timingFromLineTimes(times, next.lyrics ?? '', clockOf({ ...next, tempo_map: map, first_downbeat_ms: bar1 }));
  // Lyrics stored the old way (chords on their own line) count their lines otherwise: saved as the editor reads them, with the times.
  if (timing && !('lyrics' in changes) && lyricsHash(row.lyrics) !== timing.timing.hash) (changes as Record<string, unknown>).lyrics = next.lyrics;
  // Two voices lit together (Lyrics timing › Together): not something the file knows, so not something it takes away.
  return timing && { ...timing, timing: { ...timing.timing, ...overKept(row.line_timing, row.lyrics, next.lyrics) } };
}

/**
 * Case 67: bar 1 belongs to the file it was tapped on. A new recording with a
 * bar 1 set and no file marker on the song's tempo map: the old file's marker
 * is written in the same update, so every reader asks for bar 1 again on the
 * new file. A real map (or a marker) is never overwritten.
 */
async function bar1KeptWithOldFile(base: Song, changes: SongColumns): Promise<Record<string, unknown> | null> {
  const old = base.audio_url;
  // Still the song's, in the other place (335): its bar 1 went with it.
  if (!('audio_url' in changes) || !old || changes.audio_url === old || keptItsFile(base, changes as Partial<Song>)) return null;
  if ((base as { first_downbeat_ms?: number | null }).first_downbeat_ms == null || 'tempo_map' in changes) return null;
  const { data, error } = await supabase.from('songs').select('tempo_map').eq('id', base.id).maybeSingle();
  if (error) throw error;
  const map = (data as { tempo_map?: unknown } | null)?.tempo_map;
  const segments = map && typeof map === 'object' ? (map as { segments?: unknown }).segments : null;
  if (markedAudio(map) || (Array.isArray(segments) && segments.length > 0)) return null;
  return { ...bar1Marker(old) };
}

const SET_HERE = ['clock', 'lines', 'parts'] as const;
type SetHere = (typeof SET_HERE)[number];
const ON = { clock: clockOn, lines: linesOn, parts: partsOn };
interface TimesRow extends TimeRow {
  lyrics?: string | null;
  line_timing?: unknown;
  track_arrangement?: unknown;
  /** The other of its two files, with its own (335). */
  other_audio_url?: string | null;
  other_audio_timing?: unknown;
}
/** The tempo and bar 1 stored for this file, in front or not; null: it isn't one of the song's. */
const storedTime = (base: Song, stored: TimesRow, on: string) =>
  on === base.audio_url ? timeOf(stored, on) : on === stored.other_audio_url ? timeOf((stored.other_audio_timing ?? {}) as TimeRow, on) : null;
const storedKey = (k: SetHere, row: TimesRow) => (k === 'clock' ? timeKey(row) : k === 'lines' ? linesKey(row.line_timing) : partsKey(row.track_arrangement));
/** Someone else set it since it was opened here, to something else than mine (mine already there: sent twice). */
const changedSince = (k: SetHere, mine: SongDraft, stored: TimesRow, own: TimesRow) => mine[k]?.was !== undefined && storedKey(k, stored) !== mine[k]?.was && storedKey(k, stored) !== storedKey(k, own);

/** The timings as stored now. */
async function timesNow(id: string, parts: boolean): Promise<TimesRow> {
  const { data, error } = await supabase.from('songs').select(`lyrics, tempo_map, first_downbeat_ms, line_timing${parts ? ', track_arrangement' : ''}${hasTwoFiles() ? ', other_audio_url, other_audio_timing' : ''}`).eq('id', id).maybeSingle();
  if (error) throw error;
  return (data ?? {}) as TimesRow;
}

/** The columns of what was set here, for the words this save writes. */
function ownColumns(base: Song, changes: SongColumns, mine: SongDraft, stored: TimesRow): TimesRow {
  const [clock, lines, parts] = [clockOn(mine), linesOn(mine), partsOn(mine)];
  const words = 'lyrics' in changes ? changes.lyrics : base.lyrics;
  const counted = lines?.counted && lines.on ? linesPlacedAgain(lines.timing, lines.counted, countedWith(mine, storedTime(base, stored, lines.on))) : null;
  const timing = lines?.timing ? (carryLineTiming(lines.lyrics, words, counted ?? lines.timing)?.timing ?? null) : null;
  return {
    ...(clock ? timeColumns(clock, clock.on) : {}),
    // Two voices lit together are kept by whoever set the lines (SyncLinesSheet); `audio`: the file they were tapped on (335).
    ...(lines ? { line_timing: timing && lines.on ? { ...timing, audio: audioKey(lines.on) } : timing } : {}),
    ...(parts ? { track_arrangement: parts.order ? { v: 1, audio: audioKey(parts.on), order: parts.order } : null } : {}),
  };
}

/**
 * Lines tapped along a recording replaced now by another: they stay where they are, and keep which file they were
 * tapped on, so the editor says to check them on the new one (lineTiming.tappedElsewhere). Null: nothing to mark.
 */
async function tappedOnOldFile(base: Song, changes: SongColumns): Promise<Record<string, unknown> | null> {
  const old = base.audio_url;
  if (!('audio_url' in changes) || !old || !changes.audio_url || changes.audio_url === old || keptItsFile(base, changes as Partial<Song>)) return null;
  const sent = (changes as Record<string, unknown>).line_timing;
  let raw = sent;
  if (raw === undefined) {
    const { data, error } = await supabase.from('songs').select('line_timing').eq('id', base.id).maybeSingle();
    if (error) throw error;
    raw = (data as { line_timing?: unknown } | null)?.line_timing;
  }
  const timing = asLineTiming(raw);
  if (!timing || timing.mode !== 'tap' || timing.from || timing.audio) return null;
  return { ...timing, audio: audioKey(old) };
}

async function afterSave(opened: Song, changes: SongColumns, files: Partial<Song>, telling: () => void) {
  await removeSongFiles(replacedFiles(formValuesOf(opened), changes).filter((r) => isStoredSongFile(r)));
  void notifySongUpdated(opened.id, songFieldsChanged(changes as Record<string, unknown>));
  telling();
  try {
    window.dispatchEvent(new CustomEvent(SONG_SAVED, { detail: { id: opened.id, patch: { ...changes, ...files }, ...('lyrics' in changes ? { lyrics: changes.lyrics ?? '' } : {}) } }));
  } catch {
    /* no window */
  }
}
