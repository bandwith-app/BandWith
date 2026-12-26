/**
 * The song editor's one Save (Dec 20 feedback, block 3: cases 35, 41, 42,
 * 251). Every changed column in one update, written only over the song as
 * the editor loaded it; a bandmate's save meanwhile is kept.
 */
import { songFullColumns, type Song, type SongChanges as SongColumns } from '@/lib/services/songs';
import { supabase } from '@/lib/supabase';
import { requireWritten, NotSavedError } from '@/lib/saveAction';
import { t } from '@/lib/i18n';
import { notifySongUpdated } from '@/lib/services/setlistNotify';
import { songNewsBefore } from '@/lib/tellBand';
import { isStoredSongFile, removeSongFiles } from '@/lib/services/songFiles';
import { songFieldsChanged } from '@/lib/setlistChanges';
import { replacedFiles } from '@/lib/songPayload';
import { draftChanges, mergeWithTheirs, type DraftConflict, type SongDraft } from '@/lib/songDraft';
import { filesAsStored, formValuesOf, lrcTimesAfter, otherTimesAfter, SONG_SAVED, timingForNewWords } from '@/lib/songEdit';
import { keptItsFile } from '@/lib/songAudio';
import { lyricsHash } from '@/lib/lineTiming';
import { bar1Marker, markedAudio } from '@/lib/trackBar1';
import { clockOf, timingFromLineTimes, type LineTimes } from '@/lib/lrc';
import { trackArrangementFor } from '@/lib/arrangement';
import { overKept, type CarriedTiming } from '@/lib/lineTimingCarry';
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
}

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
  let mine = draft;
  for (let attempt = 0; attempt < 4; attempt++) {
    const { status, ...changes } = draftChanges(base, mine, chordsLabel);
    if (Object.keys(changes).length === 0 && !mine.lineTimes) {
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
    const marker = await bar1KeptWithOldFile(base, changes);
    if (marker) (changes as Record<string, unknown>).tempo_map = marker;
    const fromFile = mine.lineTimes ? await timingFromFile(base, changes, mine.lineTimes) : null;
    const carried = fromFile ?? ('lyrics' in changes ? await timingForNewWords(base, changes.lyrics, { must: true }) : null);
    // Only the times were changed, and none of the words they belong to is left.
    if (Object.keys(changes).length === 0 && !carried) return { saved: base };
    if (carried) (changes as Record<string, unknown>).line_timing = carried.timing;
    const placed = fromFile ? null : await lrcTimesAfter(base, changes, carried?.timing);
    if (placed) (changes as Record<string, unknown>).line_timing = placed;
    const others = await otherTimesAfter(base, changes);
    if (others) (changes as Record<string, unknown>).other_audio_timing = others;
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
  const map = (changes as Record<string, unknown>).tempo_map ?? row.tempo_map;
  // A track that plays only some of its sections: times along the whole of it can't be placed.
  if (trackArrangementFor((next as { track_arrangement?: unknown }).track_arrangement, next.audio_url)) return null;
  const timing = timingFromLineTimes(times, next.lyrics ?? '', clockOf({ ...next, tempo_map: map, first_downbeat_ms: row.first_downbeat_ms }));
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
