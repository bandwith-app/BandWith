/**
 * Adding a song (song editor redesign, 12-15): one way for the quick add
 * sheet, the song picker's "New song" and the repertoire. Adding takes ten
 * seconds; the rest is prepared on the song's own page.
 *   · the same song already in the library stops the add once (asked again,
 *     a second copy is added);
 *   · a pick from the built-in list kept as picked is saved as 'catalog';
 *   · an admin chooses Ready or Learning, a member's song is 'suggested'
 *     (the server tells the admins, 108; the band of a new song, 337);
 *   · a recording is uploaded (a member's in their own folder) and removed
 *     again when the song isn't saved.
 */
import { filesOf, placeFiles } from '@/lib/songAudio';
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { getIsNetworkOnline } from '@/lib/offline/networkState';
import { supabase } from '@/lib/supabase';
import { NOT_ARCHIVED, updateSong, type Song } from '@/lib/services/songs';
import { asEdited, draftOf, mergeWithTheirs, type SongDraft } from '@/lib/songDraft';
import { readSongNow, saveSongDraft, type DraftSaveConflict, type DraftSaveResult } from '@/lib/songDraftSave';
import { beforeCutoff, createSongOrQueue, editQueuedSong, findDuplicateNearby, findWaitingDuplicate, saveSongEditOrQueue, SEND_CUTOFF_MS } from '@/lib/offline/repertoireQueue';
import { removeSongFiles, safeHttpsUrl, uploadSongFile } from '@/lib/services/songFiles';
import { normalizeLyrics } from '@/lib/songFormat';
import { lyricsTooLong, songIdentity } from '@/lib/songPayload';
import { joinGenres } from '@/lib/songGenres';
import { UserError } from '@/lib/userError';
import { t } from '@/lib/i18n';
import type { SongChart } from '@/lib/ireal';
import { carryLineTiming } from '@/lib/lineTimingCarry';
import { audioKey } from '@/lib/tempoMap';
import { clockOf, timingFromLineTimes, type LineTimes } from '@/lib/lrc';
import { timeColumns, type DraftLines, type DraftParts, type RecordingTime } from '@/lib/songClock';

/** A link sorted into the song's columns: Spotify, YouTube, or a recording link. */
export function linkFields(input: string): Pick<Partial<Song>, 'spotify_id' | 'youtube_url' | 'audio_url'> {
  const trimmed = input.trim();
  const spotify = trimmed.match(/spotify(?::|\.com\/)(?:.*?)track[:/]([a-zA-Z0-9]{10,40})/);
  if (spotify) return { spotify_id: spotify[1] };
  // Everything else must be an https link (no javascript:, data:, file: …).
  const url = safeHttpsUrl(trimmed);
  if (!url) return {};
  if (/(^|\.)(youtube\.com|youtu\.be)$/i.test(new URL(url).hostname)) return { youtube_url: url };
  return { audio_url: url };
}

/**
 * Songs being added right now (317: the sheet can be closed and opened again
 * while one is still saving): the same song a second time is caught here, as
 * the server can't see it yet. band + identity → title.
 */
const addingNow = new Map<string, { title: string; at: number }>();
onDeviceAccountLeaves(() => {
  addingNow.clear();
});
/** An add stuck longer than this (a file upload that never ends) no longer blocks the same song. */
const ADDING_HOLD_MS = 30_000;
/** Tests: forget the adds still running. */
export const resetAddingNow = () => addingNow.clear();

/** The band's library asked: the title of the same song, null for none, undefined when it couldn't be asked. */
async function askLibrary(bandId: string, title: string, artist: string): Promise<string | null | undefined> {
  try {
    const wanted = songIdentity(title, artist);
    const { data, error } = await supabase
      .from('songs')
      .select('title, artist')
      .eq('band_id', bandId)
      // An archived song (catalogue clean-up) is not in the library any more.
      .or(NOT_ARCHIVED)
      .ilike('title', title.trim().replace(/[\\%_]/g, (c) => `\\${c}`));
    if (error) return undefined;
    const hit = ((data || []) as Array<{ title: string; artist?: string | null }>).find((s) => songIdentity(s.title, s.artist) === wanted);
    return hit ? hit.title : null;
  } catch {
    return undefined;
  }
}

/** Title of a song with the same title and artist in the band's library, if any. */
export async function findDuplicateSong(bandId: string, title: string, artist: string): Promise<string | null> {
  return (await askLibrary(bandId, title, artist)) ?? null;
}

/** A file's name as a song title ("brooklyn_nights-demo.mp3" → "brooklyn nights demo"). */
export const titleFromFileName = (name: string) => name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();

export interface QuickAddInput {
  bandId: string;
  isAdmin: boolean;
  userId?: string | null;
  title: string;
  artist?: string;
  key?: string;
  bpm?: string;
  durationSeconds?: number;
  genre?: string | null;
  /** Admins: Ready (default) or Learning. Members always suggest. */
  status?: 'ready' | 'learning';
  lyrics?: string;
  chordChart?: SongChart | null;
  /** Times read from a .lrc file: the song starts with its lines timed (it needs the BPM). */
  lineTimes?: LineTimes | null;
  /** The tempo of the file the band plays it with, and where its bar 1 is. */
  clock?: RecordingTime | null;
  /** When each line starts, and the parts the file plays, set before it was added. */
  lines?: DraftLines | null;
  parts?: DraftParts | null;
  /** A recording to upload. */
  recording?: File | null;
  /** Its backing track to upload (the recording beside it stays its own file, 335). */
  track?: File | null;
  /** A chart / sheet music file to upload (picked with the recording). */
  chart?: File | null;
  /** A link: Spotify, YouTube or a recording. */
  link?: string;
  /** The built-in list's song, when one was picked. */
  catalog?: { title: string; artist: string } | null;
  /** Asked again after "already in your library": add a second copy. */
  allowDuplicate?: boolean;
  /** A song waiting to be sent (317), edited: its waiting copy takes these values. */
  waitingId?: string;
  /** …as it was when the sheet opened: what was changed is measured against it. */
  waiting?: Song | null;
  /** The answer to `conflict`: what to write, over the song they saved. */
  resolved?: { base: Song; draft: SongDraft };
  /** The new editor's Add song (song_page_v2): the rest of what it can say at once, as the song's own columns. */
  more?: Partial<Pick<Song, 'genre' | 'notes' | 'time_signature' | 'count_in_bars' | 'pickup_beats' | 'backing_track' | 'youtube_url' | 'spotify_id' | 'audio_url' | 'other_audio_url' | 'chart_url' | 'band_marks'>>;
}

export interface QuickAddResult {
  song?: Song;
  /** Kept on the phone, sent when the signal is back (317): no signal, a network error, or no answer in 4 s. */
  queued?: Song;
  /** Kept because the server didn't answer in time. */
  timedOut?: boolean;
  duplicateOf?: string;
  /** Added or kept, but the band's library couldn't be asked for the same song: only this phone's was. */
  unchecked?: boolean;
  error?: Error;
  /** A waiting song sent meanwhile: the same field was changed here and by a bandmate. Nothing written. */
  conflict?: DraftSaveConflict;
  /** The waiting song was sent and then deleted: there is no saved song to keep any more. */
  gone?: boolean;
}

/** The new files beside what was typed (a link), each in its place. */
function songFilesOf(more: QuickAddInput['more'], recording?: string, track?: string): Pick<Partial<Song>, 'audio_url' | 'other_audio_url'> {
  const typed = filesOf(more ?? {});
  const files = placeFiles({ recording: recording ?? typed.recording, track: track ?? typed.track }, !!more?.backing_track);
  return { audio_url: files.audio_url ?? undefined, ...(files.other_audio_url ? { other_audio_url: files.other_audio_url } : {}) };
}

export async function quickAddSong(input: QuickAddInput): Promise<QuickAddResult> {
  const key = `${input.bandId}:${songIdentity(input.title.trim(), (input.artist || '').trim())}`;
  if (input.waitingId || !input.title.trim()) return addSong(input);
  // Held from the first check to the end (the duplicate check can wait up to 4 s).
  const held = addingNow.get(key);
  const busy = !!held && Date.now() - held.at < ADDING_HOLD_MS;
  if (!input.allowDuplicate && busy) return { duplicateOf: held!.title };
  const mine = !busy;
  const entry = { title: input.title.trim(), at: Date.now() };
  if (mine) addingNow.set(key, entry);
  try {
    return await addSong(input);
  } finally {
    if (mine && addingNow.get(key) === entry) addingNow.delete(key);
  }
}

/** The fields the add sheet shows, as the song's columns. */
const SHEET_COLUMNS = ['title', 'artist', 'key', 'bpm', 'duration_seconds', 'genre', 'lyrics', 'chord_chart', 'status', 'spotify_id', 'youtube_url', 'audio_url', 'other_audio_url', 'backing_track', 'chart_url'] as const;

/**
 * Save of a song that was waiting when its sheet opened and has been sent
 * since: only what was changed here is written, over the song as it is now
 * (a bandmate's work on the rest stays). No signal again: it waits, as any
 * change does.
 */
async function saveSentSong(input: QuickAddInput, row: Partial<Song>, cutoffAt: number): Promise<QuickAddResult> {
  if (!input.isAdmin) throw new UserError(t('This song was sent meanwhile, and only an admin can change it now. What you typed is still here.'));
  const chordsLabel = t('Chords');
  // Asked and answered: what was chosen goes over what they had saved.
  let now: Song & { updated_by?: string | null };
  let draft: SongDraft;
  if (input.resolved) {
    now = input.resolved.base;
    draft = input.resolved.draft;
  } else {
    const was = input.waiting ?? ({ id: input.waitingId!, band_id: input.bandId, title: row.title, status: row.status } as Song);
    const read = getIsNetworkOnline() ? await beforeCutoff(readSongNow(was.id).then((song) => ({ song }), () => null), cutoffAt) : ({ done: false } as const);
    const answer = read.done ? read.value : null;
    if (answer && !answer.song) {
      throw Object.assign(new UserError(t('This song is no longer in your library, so it can’t be saved. What you typed is still here.')), { gone: true });
    }
    now = asEdited(answer?.song ?? was);
    const merged = mergeWithTheirs(asEdited(was), sheetDraft(input, was, row), now, chordsLabel);
    // The same field changed here and by a bandmate: asked, as the song's editor asks.
    if (merged.conflicts.length) return { conflict: { theirs: now, draft: merged.draft, conflicts: merged.conflicts, by: now.updated_by ?? null } };
    draft = merged.draft;
  }
  const statusChanged = draft.status !== now.status;
  const saved = await saveSongEditOrQueue<DraftSaveResult>({
    loaded: now,
    draft,
    owner: input.userId,
    chordsLabel,
    cutoffAt: Math.max(cutoffAt, Date.now() + 1000),
    send: async () => {
      const result = await saveSongDraft(now, draft, chordsLabel, asEdited);
      // The status is written apart (the editor's Save does the same).
      if (result.conflict || !statusChanged) return result;
      const { error } = await updateSong(now.id, { status: draft.status });
      if (error) throw error;
      return { ...result, saved: { ...result.saved!, status: draft.status } };
    },
  });
  if ('queued' in saved) return { queued: { ...now, ...row, id: now.id } as Song, ...(saved.timedOut ? { timedOut: true } : {}) };
  return saved.sent.conflict ? { conflict: saved.sent.conflict } : { song: saved.sent.saved };
}

/** The song as the add sheet would leave it, from the one it opened with. */
function sheetDraft(input: QuickAddInput, was: Song, row: Partial<Song>): SongDraft {
  // Emptied in the sheet: cleared. Not on the sheet at all (a file, a link not typed): as it was.
  const sheet: Record<string, unknown> = { ...was };
  for (const column of SHEET_COLUMNS) {
    if (column in row) sheet[column] = row[column];
    else if (['artist', 'key', 'bpm', 'duration_seconds', 'genre', 'lyrics', 'chord_chart'].includes(column)) sheet[column] = null;
  }
  const wanted = draftOf(asEdited(sheet as unknown as Song));
  return input.lineTimes ? { ...wanted, lineTimes: input.lineTimes } : wanted;
}

async function addSong(input: QuickAddInput): Promise<QuickAddResult> {
  const title = input.title.trim();
  const artist = (input.artist || '').trim();
  if (!title) return { error: new UserError(t('Song title is required')) };
  const link = input.link?.trim() ? linkFields(input.link) : {};
  if (input.link?.trim() && Object.keys(link).length === 0) return { error: new UserError(t('Links must start with https://')) };
  const lyrics = input.lyrics?.trim() ? normalizeLyrics(input.lyrics) : '';
  if (lyrics && lyricsTooLong(lyrics)) return { error: new UserError(t('The lyrics are too long to save. Shorten them on the song’s page.')) };

  // 317: an answer within 4 s from the tap, or the song is kept on the phone.
  const cutoffAt = Date.now() + SEND_CUTOFF_MS;
  const offline = !getIsNetworkOnline();
  let unchecked: { unchecked?: true } = {};
  if (!input.allowDuplicate && !input.waitingId) {
    // The songs waiting on this phone first: the server doesn't know them, and one sent meanwhile is found there next.
    const waiting = await findWaitingDuplicate(input.userId, input.bandId, title, artist);
    if (waiting) return { duplicateOf: waiting };
    const asked = offline ? ({ done: false } as const) : await beforeCutoff(askLibrary(input.bandId, title, artist), cutoffAt);
    // No answer: the songs kept on this phone and the ones waiting are asked instead.
    // An answer that is a title (or none); a failed check asks the phone's songs instead.
    const answered = asked.done && (asked.value === null || typeof asked.value === 'string');
    const dup = answered ? (asked.value as string | null) : await findDuplicateNearby(input.userId, input.bandId, title, artist);
    if (dup) return { duplicateOf: dup };
    if (!answered) unchecked = { unchecked: true };
  }
  // Files need a connection (the sheet offers "Add without the file" first).
  if (offline && (input.recording || input.track || input.chart)) return { error: new UserError(t('Files need a connection. Add the song now and the file later.')) };

  const uploaded: string[] = [];
  try {
    // A member's files for a song they suggest go in their own folder (108).
    const upload = async (file: File, track?: boolean) => {
      const up = await uploadSongFile(input.bandId, file, input.isAdmin ? { track } : { suggestedBy: input.userId });
      if (up.error) throw up.error;
      uploaded.push(up.ref);
      return up.ref;
    };
    const audio = input.recording ? await upload(input.recording) : undefined;
    const track = input.track ? await upload(input.track, true) : undefined;
    const chartRef = input.chart ? await upload(input.chart) : undefined;
    const bpm = parseInt(input.bpm || '', 10);
    const suggested = !input.isAdmin;
    const fromCatalog = !!input.catalog && input.catalog.title === title && input.catalog.artist === artist;
    const files = audio || track ? songFilesOf(input.more, audio, track) : {};
    const front = files.audio_url ?? input.more?.audio_url;
    const time = input.isAdmin && input.clock && front ? timeColumns(input.clock, front) : null;
    // With no bar 1 set, the times count from the start of the track, as tapped lines do.
    const set = input.isAdmin && lyrics && input.lines?.timing ? carryLineTiming(input.lines.lyrics, lyrics, input.lines.timing)?.timing : null;
    const timing = set
      ? { ...set, ...(input.lines?.on && front ? { audio: audioKey(front) } : {}) }
      : input.isAdmin && input.lineTimes && lyrics && bpm > 0
        ? timingFromLineTimes(input.lineTimes, lyrics, clockOf({ bpm, time_signature: input.more?.time_signature, chord_chart: input.chordChart, audio_url: front, ...time }))?.timing
        : null;
    const row: Partial<Song> = {
      band_id: input.bandId,
      title,
      ...(artist ? { artist } : {}),
      ...(input.key?.trim() ? { key: input.key.trim() } : {}),
      ...(bpm > 0 ? { bpm } : {}),
      ...(input.durationSeconds && input.durationSeconds > 0 ? { duration_seconds: input.durationSeconds } : {}),
      ...(input.genre ? { genre: joinGenres([input.genre]) ?? undefined } : {}),
      ...(lyrics ? { lyrics: lyrics.replace(/\s+$/, '') } : {}),
      ...(input.chordChart ? { chord_chart: input.chordChart as unknown as Song['chord_chart'] } : {}),
      ...(timing ? { line_timing: timing } : {}),
      ...link,
      ...(input.more ?? {}),
      ...files,
      ...((time ?? {}) as Partial<Song>),
      ...((input.isAdmin && input.parts?.order && front ? { track_arrangement: { v: 1, audio: audioKey(front), order: input.parts.order } } : {}) as Partial<Song>),
      ...(chartRef ? { chart_url: chartRef } : {}),
      status: suggested ? 'suggested' : input.status ?? 'ready',
      priority: 'medium',
      source: fromCatalog ? 'catalog' : 'manual',
    };
    if (input.waitingId) {
      // A waiting song edited: its waiting copy changes, still sent once.
      if (await editQueuedSong(input.waitingId, row as Partial<Song> & { title: string }, input.userId)) {
        return { queued: { ...row, id: input.waitingId } as Song };
      }
      // Sent while its sheet was open: the change goes on the song in the library (walk 5-Z1).
      const song = await saveSentSong(input, { ...row, ...link } as Partial<Song>, cutoffAt);
      uploaded.length = 0;
      return song;
    }
    const sent = await createSongOrQueue(row as Partial<Song> & { title: string }, {
      bandId: input.bandId,
      owner: input.userId,
      suggested: !input.isAdmin,
      // After a file upload the 4 s start at the send (the upload took its own time).
      ...(uploaded.length ? {} : { cutoffAt }),
    });
    if (sent.queued) {
      uploaded.length = 0; // the waiting song names its file: it stays
      return { queued: sent.queued, ...(sent.timedOut ? { timedOut: true } : {}), ...unchecked };
    }
    const data = sent.song;
    if (sent.error || !data) throw sent.error ?? new Error('not saved');
    uploaded.length = 0; // saved: the file belongs to the song now
    return { song: data, ...unchecked };
  } catch (error) {
    if (uploaded.length) await removeSongFiles(uploaded);
    return { error: error as Error, ...((error as { gone?: boolean }).gone ? { gone: true } : {}) };
  }
}
