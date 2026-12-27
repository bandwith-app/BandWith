/**
 * Saving a song's parts (12-15), still used by the screens that edit one part
 * (Song info for suggestions, the chord editor, the steps on the recording).
 * The song page's own editor saves its one draft with saveSongDraft
 * (songDraftSave.ts, block 3). Here:
 *   · only the columns that changed are written (a bandmate's edit to another
 *     field of the same song stays);
 *   · lyrics are written only over the lyrics the sheet opened (189), so a
 *     bandmate's newer chords or verse are never erased;
 *   · the band hears what changed ("Ana changed: key, tempo", 107);
 *   · a stored file the song no longer uses is removed from storage;
 *   · lists and readers patch the song (SONG_SAVED).
 * Also: openSongAt, the way to the song page or its editor at a step. */
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { saveSongIfChartUnchanged, saveSongLyricsIfUnchanged, updateSong, type Song } from '@/lib/services/songs';
import { notifySongUpdated } from '@/lib/services/setlistNotify';
import { songNewsBefore } from '@/lib/tellBand';
import type { Held } from '@/lib/heldWrites';
import { isStoredSongFile, removeSongFiles } from '@/lib/services/songFiles';
import { songFieldsChanged, type SongField } from '@/lib/setlistChanges';
import { replacedFiles, songUpdatePayload, type SongChanges, type SongFormValues } from '@/lib/songPayload';
import { parseGenres } from '@/lib/songGenres';
import { asLineTiming, type LineTiming } from '@/lib/lineTiming';
import { linesPlacedAgain, lrcPlacedAgain, type ClockRow } from '@/lib/lrc';
import { carryLineTiming, retapLabel, retapLineNumbers } from '@/lib/lineTimingCarry';
import { showAppToast } from '@/lib/appToast';
import { supabase } from '@/lib/supabase';
import { keptItsFile, movesFiles } from '@/lib/songAudio';

/** The line timing stored now and the words it was tapped on; throws when it can't be read. */
async function readLineTiming(id: string): Promise<{ timing: unknown; lyrics?: string | null }> {
  const { data, error } = await supabase.from('songs').select('lyrics, line_timing').eq('id', id).maybeSingle();
  if (error) throw error;
  const row = data as { lyrics?: string | null; line_timing?: unknown } | null;
  return { timing: row?.line_timing ?? null, lyrics: row?.lyrics ?? null };
}

/**
 * The line timing stored now (another admin may have tapped it again since the
 * editor opened: review 12-21 M1). Best effort, 1.5 s; otherwise the one opened.
 */
async function storedLineTiming(song: Song): Promise<{ timing: unknown; lyrics?: string | null }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const read = Promise.resolve(supabase.from('songs').select('lyrics, line_timing').eq('id', song.id).maybeSingle());
    const late = new Promise<null>((r) => (timer = setTimeout(() => r(null), 1500)));
    const res = (await Promise.race([read, late])) as { data?: { line_timing?: unknown; lyrics?: string | null } | null; error?: unknown } | null;
    // Timed against the words stored with it (another admin may have changed both).
    return res && !res.error && res.data ? { timing: res.data.line_timing, lyrics: res.data.lyrics ?? null } : { timing: song.line_timing };
  } catch {
    return { timing: song.line_timing };
  } finally {
    clearTimeout(timer);
  }
}
import { t as translate } from '@/lib/i18n';

/** Fired after a song is saved: lists and readers patch it (detail: { id, lyrics?, patch? }). */
export const SONG_SAVED = 'bw:song-saved';

/**
 * Ask the open song page to show a section: detail { id, section?, step? }
 * (section: 'info' | 'lyrics' | 'files' | 'notes' | 'live'). The page that
 * handles it calls preventDefault(), so the sender knows nobody was there.
 */
export const OPEN_SONG_SECTION = 'bw:open-song-section';

/**
 * Where the song editor (or the page, for members) opens (Dec 20 feedback,
 * cases 248, 67): an Easy field, an Expert tab, or a step of the Timing tab.
 * See `b3-editor-API.md` (block 3 notes).
 */
export type SongStep =
  | 'info'
  | 'lyrics'
  | 'recording'
  | 'words'
  | 'chords'
  | 'structure'
  | 'voices'
  | 'timing'
  | 'tempo'
  | 'count'
  | 'changes'
  | 'parts'
  | 'files'
  | 'notes';

export interface SongTarget {
  id: string;
  /** Whose song it is, when it may not be the open band's (one of My songs, another band's). */
  bandId?: string | null;
  step?: SongStep;
  /** The page itself, for admins too (the mini player's Lyrics). */
  page?: boolean;
  /** The page, in this setlist (a gig's): its place there, the songs before and after. */
  setlistId?: string | null;
  /** That setlist is a gig's: who sings each song there tonight is shown, and can be set for it alone. */
  gig?: boolean;
  /** What it is called, shown while it is read. */
  title?: string | null;
  /** Its Back: to where it was opened from. Without it, the Repertoire's list. */
  back?: () => void;
  /** From To practice: what to work on is why it was opened, so it is read at once. */
  practise?: boolean;
  /** "Play setlist" from a gig: it starts by itself on this song, and so do the ones after it. */
  start?: boolean;
}

/** Where in a gig a song was opened from: its setlist's sheet (read or edited) or, on tablets, its tab. */
export interface SetlistPlace {
  songId: string;
  view: boolean;
  on: 'sheet' | 'tab';
}

/** Asked to open a song when no page of it answered: the Repertoire takes it (takeSongTarget). */
export const OPEN_SONG_AT = 'bw:open-song-at';
/** The Repertoire asked for as a page (a notification): its list, not the song or setlist left open there. */
export const REPERTOIRE_LIST = 'bw:repertoire-list';
let pendingTarget: SongTarget | null = null;
// Its account left: the next one never finds it open.
onDeviceAccountLeaves(() => {
  pendingTarget = null;
});

/** The song the Repertoire should open, once (null when none is waiting). */
export function takeSongTarget(): SongTarget | null {
  const t = pendingTarget;
  pendingTarget = null;
  return t;
}

/**
 * Opens a song's page at a step, from anywhere in the signed-in app: the open
 * page of that song moves to the step; else the Repertoire opens with it.
 * Admins land in the editor, members on the page (`page`: everyone on the page).
 */
export function openSongAt(target: SongTarget): void {
  // From somewhere else, in a setlist or with a Back of its own: opened anew, not the page that happens to be there.
  if (!target.back && !target.setlistId && openSongSection({ id: target.id, step: target.step, ...(target.page ? { page: true } : {}) })) return;
  pendingTarget = target;
  try {
    // An open Repertoire takes it at once; otherwise it opens and takes it on mount.
    window.dispatchEvent(new CustomEvent(OPEN_SONG_AT, { detail: target }));
    if (pendingTarget) window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'repertoire', song: target.id } }));
  } catch {
    /* no window */
  }
}

/** Opens a section of the song page if one is open; false when none answered. */
export function openSongSection(detail: { id: string; section?: string; step?: SongStep | string; page?: boolean }): boolean {
  try {
    const e = new CustomEvent(OPEN_SONG_SECTION, { detail, cancelable: true });
    return !window.dispatchEvent(e);
  } catch {
    return false;
  }
}

/** The labels a Chords link was saved under, in the app's languages ("Chords: https://…"). */
const CHORDS_LABELS = ['chords', 'accordi', 'acordes', 'akkorde', 'accords', 'cifras'];

/**
 * The song form folded a "Chords" link into the notes ("Chords: https://…")
 * and never read it back, so it vanished from the form on the next edit.
 * Read it out of the notes, and put it back when the notes are saved.
 */
export function splitChordsLink(notes: string | null | undefined): { notes: string; chordsUrl: string } {
  let chordsUrl = '';
  const kept = (notes || '').split('\n').filter((line) => {
    const m = line.trim().match(/^([^:]{2,20}):\s*(https:\/\/\S+)$/);
    if (!chordsUrl && m && CHORDS_LABELS.includes(m[1].trim().toLowerCase())) {
      chordsUrl = m[2];
      return false;
    }
    return true;
  });
  return { notes: kept.join('\n').trim(), chordsUrl };
}

export function joinChordsLink(notes: string, chordsUrl: string, label: string): string {
  return [notes.trim(), chordsUrl.trim() ? `${label}: ${chordsUrl.trim()}` : ''].filter(Boolean).join('\n');
}

/** The song as the form's values: the baseline every section compares against. */
export function formValuesOf(song: Song): SongFormValues {
  return {
    title: song.title || '',
    artist: song.artist || '',
    genres: parseGenres(song.genre),
    audioUrl: song.audio_url || null,
    otherAudioUrl: song.other_audio_url || null,
    chartUrl: song.chart_url || null,
    youtubeUrl: song.youtube_url || null,
    notes: song.notes || '',
    lyrics: song.lyrics || '',
    bpm: song.bpm ? String(song.bpm) : '',
    key: song.key || '',
    durationSeconds: song.duration_seconds && song.duration_seconds > 0 ? song.duration_seconds : 0,
    timeSignature: song.time_signature || '',
    countInBars: song.count_in_bars ?? 1,
    pickupBeats: song.pickup_beats && song.pickup_beats > 0 ? song.pickup_beats : 0,
    backingTrack: !!song.backing_track,
  };
}

export interface SongEditPatch extends Partial<SongFormValues> {
  /** Columns outside the form's values (Spotify, status). */
  spotifyId?: string | null;
}

export interface SongEditResult {
  /** The song as saved (the patch applied), for the page and the lists. */
  saved?: Song;
  error?: Error;
  /** A bandmate changed the lyrics meanwhile: what is stored now (nothing saved). */
  conflict?: string | null;
  /** The chord chart (or the lyrics) changed since the sheet opened (`chartBase`): nothing saved. */
  stale?: true;
  /** New words over a song with line timing (case 40): the timing followed them; `retap`: lines to tap again. */
  timing?: { kept: true; retap: number[] };
}

/** The columns a patch changes on this song. */
export function songEditChanges(song: Song, patch: SongEditPatch): SongChanges & { spotify_id?: string | null } {
  const { spotifyId, ...values } = patch;
  const opened = formValuesOf(song);
  const changes: SongChanges & { spotify_id?: string | null } = songUpdatePayload(opened, { ...opened, ...values });
  if (spotifyId !== undefined && (spotifyId || null) !== (song.spotify_id || null)) changes.spotify_id = spotifyId || null;
  return changes;
}

/**
 * Case 40: new words keep the line timing of the lines still there (a word
 * changed keeps them all); the lines that are new are named to tap again.
 * Read also when the song opened with no timing: someone may have tapped it since.
 * Both saves use it (this one and the editor's, songDraftSave.ts). Null: no timing to carry.
 */
export async function timingForNewWords(
  song: Song,
  words: string | null | undefined,
  /** `must`: wait for the stored timing and throw when it can't be read (the editor: it holds the words rewritten, so what it opened with can't stand in). */
  opts: { lyricsBase?: string | null; must?: boolean } = {},
): Promise<ReturnType<typeof carryLineTiming>> {
  const { lyricsBase } = opts;
  const now = opts.must ? await readLineTiming(song.id) : await storedLineTiming(song);
  if (!now.timing) return null;
  return carryLineTiming(now.lyrics !== undefined ? now.lyrics : lyricsBase !== undefined ? lyricsBase : song.lyrics, words, now.timing);
}

/**
 * The timed lines (tapped, or a .lrc file's), when this save changes what their beats are
 * counted with (BPM, meter, recording): placed again so they keep their
 * moment (lrc.linesPlacedAgain). null: nothing to move.
 */
export async function lrcTimesAfter(song: Song, changes: Partial<Song> | SongChanges, carried?: LineTiming): Promise<LineTiming | null> {
  // Read from the song as it is stored: the one at hand may not have its timing (a list), or an older one.
  // The file only changed place (335): its own times come with it.
  const { audio_url: _file, ...rest } = changes as Partial<Song>;
  return lrcTimesFor(song.id, keptItsFile(song, changes as Partial<Song>) ? rest : changes, carried);
}

/** The same with only the song's id at hand (a tempo set from a rehearsal note). */
export async function lrcTimesFor(songId: string, changes: Partial<Song> | SongChanges, carried?: LineTiming): Promise<LineTiming | null> {
  if (!['bpm', 'time_signature', 'chord_chart', 'audio_url', 'tempo_map', 'first_downbeat_ms'].some((k) => k in changes)) return null;
  const { data, error } = await supabase.from('songs').select('bpm, time_signature, chord_chart, audio_url, tempo_map, first_downbeat_ms, line_timing').eq('id', songId).maybeSingle();
  if (error) throw error;
  const row = (data ?? {}) as ClockRow & { line_timing?: unknown };
  return linesPlacedAgain(carried ?? row.line_timing, row, { ...row, ...(changes as ClockRow) });
}

/** The other file's times from a .lrc, placed again the same way when the BPM or the meter changes (335). null: nothing to move. */
export async function otherTimesAfter(song: Song, changes: Partial<Song> | SongChanges): Promise<Record<string, unknown> | null> {
  if (!song.other_audio_url || movesFiles(song, changes) || !['bpm', 'time_signature', 'chord_chart'].some((k) => k in changes)) return null;
  const { data, error } = await supabase.from('songs').select('bpm, time_signature, chord_chart, other_audio_url, other_audio_timing').eq('id', song.id).maybeSingle();
  if (error) throw error;
  const row = (data ?? {}) as ClockRow & { other_audio_url?: string | null; other_audio_timing?: (ClockRow & { line_timing?: unknown }) | null };
  const own = row.other_audio_timing;
  const clock = { bpm: row.bpm, time_signature: row.time_signature, chord_chart: row.chord_chart, audio_url: row.other_audio_url, tempo_map: own?.tempo_map, first_downbeat_ms: own?.first_downbeat_ms };
  const placed = own && lrcPlacedAgain(own.line_timing, clock, { ...clock, ...(changes as ClockRow) });
  return placed ? { ...own, line_timing: placed } : null;
}

/** The files and the timings beside the one in front, as the database left them after they changed places (335); nothing when it can't be read. */
export async function filesAsStored(song: Song, changes: object): Promise<Partial<Song>> {
  if (!movesFiles(song, changes)) return {};
  try {
    const { data } = await supabase.from('songs').select('audio_url, other_audio_url, backing_track, first_downbeat_ms, track_arrangement, line_timing').eq('id', song.id).maybeSingle();
    return (data as Partial<Song> | null) ?? {};
  } catch {
    return {};
  }
}

/** Said while saving, wherever the words were edited: "Saved. Timing kept", or the lines to tap again. */
export function timingSavedText(words: string | null | undefined, retap: readonly number[]): string {
  const lines = retapLineNumbers(words, retap);
  return lines.length ? `${translate('Saved.')} ${retapLabel(lines, translate)}` : translate('Saved. Timing kept');
}

export async function saveSongEdit(...args: Parameters<typeof saveEdit>): Promise<SongEditResult> {
  const news: { held?: Held | null } = {};
  return saveEdit(args[0], args[1], args[2], news).finally(() => news.held?.done());
}

async function saveEdit(
  song: Song,
  patch: SongEditPatch,
  /** chartBase: the chord chart the sheet opened with; the save then lands only over it (saveSongIfChartUnchanged). */
  opts: {
    lyricsBase?: string | null;
    chartBase?: unknown;
    /** Called instead of telling the band: whoever saves tells it later (after a suggestion's answer, or its author hears twice). */
    tell?: (fields: SongField[]) => void;
  } = {},
  news: { held?: Held | null } = {},
): Promise<SongEditResult> {
  const changes: SongChanges = songEditChanges(song, patch);
  if (Object.keys(changes).length === 0) return { saved: song };
  const carried = 'lyrics' in changes ? await timingForNewWords(song, changes.lyrics, { lyricsBase: opts.lyricsBase }) : null;
  if (carried) changes.line_timing = carried.timing;
  try {
    const placed = await lrcTimesAfter(song, changes, carried?.timing);
    if (placed) changes.line_timing = placed;
    const others = await otherTimesAfter(song, changes);
    if (others) (changes as Record<string, unknown>).other_audio_timing = others;
    // Closed before its answer: the band still hears of it, if it was saved.
    if (!opts.tell) news.held = songNewsBefore(song, changes as Record<string, unknown>);
    if (opts.chartBase !== undefined && 'chord_chart' in changes) {
      const lyricsBase = 'lyrics' in changes ? (opts.lyricsBase !== undefined ? opts.lyricsBase : song.lyrics ?? null) : undefined;
      const res = await saveSongIfChartUnchanged(song.id, changes as SongChanges, { chart: opts.chartBase, lyrics: lyricsBase });
      if (res.error) return { error: res.error };
      if (res.stale) return { stale: true };
    } else if ('lyrics' in changes) {
      const { lyrics, ...rest } = changes;
      const base = opts.lyricsBase !== undefined ? opts.lyricsBase : song.lyrics ?? null;
      const res = await saveSongLyricsIfUnchanged(song.id, lyrics ?? null, base, rest as SongChanges);
      if (res.error) return { error: res.error };
      if (res.conflict !== undefined) return { conflict: res.conflict };
    } else {
      const { error } = await updateSong(song.id, changes as Partial<Song>);
      if (error) return { error };
    }
  } catch (error) {
    return { error: error as Error };
  }
  // Files the song no longer uses (replaced or removed); links stay where they are.
  const opened = formValuesOf(song);
  await removeSongFiles(replacedFiles(opened, changes).filter((r) => isStoredSongFile(r)));
  const fields = songFieldsChanged(changes as Record<string, unknown>);
  if (opts.tell) opts.tell(fields);
  else void notifySongUpdated(song.id, fields);
  const stored = { ...changes, ...(await filesAsStored(song, changes)) };
  const saved = { ...song, ...(stored as Partial<Song>) } as Song;
  try {
    window.dispatchEvent(new CustomEvent(SONG_SAVED, { detail: { id: song.id, patch: stored, ...('lyrics' in changes ? { lyrics: changes.lyrics ?? '' } : {}) } }));
  } catch {
    /* no window */
  }
  if (!carried) return { saved };
  showAppToast(timingSavedText(changes.lyrics, carried.retap), 'success');
  return { saved, timing: { kept: true, retap: carried.retap } };
}
