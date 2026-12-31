import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { useSyncExternalStore } from 'react';
import { isNoAnswer, isOfflineError } from '../offline/networkErrors';
import { queueLiveOp } from '../liveOutbox';
import { wordsNotKeptError } from '../notKept';
import { newLocalId, sessionUserId } from '../sessionUser';
import { supabase } from '../supabase';
import { UserError } from '../userError';
import { t } from '@/lib/i18n';
import { withLineTimes, type LineTimesAfter } from './suggestedLineTimes';
import { adoptSuggestionFiles, removeSongFiles } from './songFiles';
import type { SongChart } from '../ireal';
import type { SongSuggestion, SuggestionKind, SuggestionStatus } from '../songSuggestions';
// Storage room for an accepted song's files (Codex review of #295).
import { isStorageFullError, isSuggestionFile, songFilesFit, storageFullError } from './songFiles';
import { lockGate } from '@/lib/liveLock';

/**
 * Members suggest, admins review (migration 108). Rows are read under RLS:
 * admins get the band's, a member only their own. Changes go through
 * bw_review_song_suggestion (304's bw_review_song_suggestion_seen when a text
 * of the song is written over) / bw_withdraw_song_suggestion.
 */

const SELECT =
  '*, author:profiles!song_suggestions_created_by_fkey(id, full_name, email, avatar_url), reviewer:profiles!song_suggestions_reviewed_by_fkey(id, full_name, email, avatar_url)';

export async function listSongSuggestions(
  bandId: string,
  opts?: {
    status?: SuggestionStatus | SuggestionStatus[];
    createdBy?: string;
    songId?: string;
    limit?: number;
    /** Keyset page: only suggestions older than this one (newest first, ties by id). */
    before?: Pick<SongSuggestion, 'created_at' | 'id'>;
  },
): Promise<{ data: SongSuggestion[] | null; error: Error | null }> {
  try {
    let q = supabase
      .from('song_suggestions')
      .select(SELECT)
      .eq('band_id', bandId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false });
    if (opts?.status) q = Array.isArray(opts.status) ? q.in('status', opts.status) : q.eq('status', opts.status);
    if (opts?.createdBy) q = q.eq('created_by', opts.createdBy);
    if (opts?.songId) q = q.eq('song_id', opts.songId);
    if (opts?.before) {
      const at = JSON.stringify(opts.before.created_at);
      q = q.or(`created_at.lt.${at},and(created_at.eq.${at},id.lt.${JSON.stringify(opts.before.id)})`);
    }
    q = q.limit(opts?.limit ?? 200);
    const { data, error } = await q;
    if (error) throw error;
    return { data: (data || []) as unknown as SongSuggestion[], error: null };
  } catch (error: any) {
    return { data: null, error };
  }
}

/** One suggestion by id (RLS: the band's for admins, your own for members), e.g. opened from a notification. */
export async function getSongSuggestion(id: string): Promise<{ data: SongSuggestion | null; error: Error | null }> {
  try {
    const { data, error } = await supabase.from('song_suggestions').select(SELECT).eq('id', id).maybeSingle();
    if (error) throw error;
    return { data: (data as unknown as SongSuggestion) ?? null, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
}

/** A correction to a band song, or a note for the band. */
/** Lyrics, a note and a message over the server's limits (108): the message to show, else null. */
export const SUGGESTION_LIMITS = { lyrics: 100_000, note: 2000, message: 1000 } as const;
function suggestionTooLong(input: { kind: string; lyrics?: string; note?: string; message?: string }): string | null {
  const over = (text: string | undefined, max: number) => (text ?? '').length > max;
  if (input.kind !== 'note' && over(input.lyrics, SUGGESTION_LIMITS.lyrics)) {
    return t('The lyrics are too long to save: {count} characters, the limit is {max}. Shorten them, the full text stays here.', {
      count: (input.lyrics ?? '').length,
      max: SUGGESTION_LIMITS.lyrics,
    });
  }
  const note = input.kind === 'note' ? (input.note ?? '').trim() : '';
  if (over(note, SUGGESTION_LIMITS.note)) {
    return t('This suggestion is too long to send: {count} characters, the limit is {max}.', { count: note.length, max: SUGGESTION_LIMITS.note });
  }
  const message = input.message?.trim() ?? '';
  if (over(message, SUGGESTION_LIMITS.message)) {
    return t('This suggestion is too long to send: {count} characters, the limit is {max}.', { count: message.length, max: SUGGESTION_LIMITS.message });
  }
  return null;
}

/** Suggestions that could be neither sent nor kept, by their content: the same one tried again keeps its id. */
const unkeptIds = new Map<string, string>();

export async function suggestSongChange(input: {
  bandId: string;
  songId: string;
  kind: Exclude<SuggestionKind, 'new_song'>;
  lyrics?: string;
  chordChart?: SongChart | null;
  note?: string;
  message?: string;
}): Promise<{ data: SongSuggestion | null; error: Error | null; queued?: true }> {
  // The server's limits (108), said here first: a change it would refuse is
  // never sent, nor queued to block the others (Codex review #292 round 6).
  const tooLong = suggestionTooLong(input);
  if (tooLong) return { data: null, error: new UserError(tooLong) };
  let row: Record<string, unknown> | null = null;
  // The same id if it waits: sent with the answer lost, it is still one suggestion (final audit M5).
  let id = newLocalId();
  // Whose change it is, read before the request: queued only for that account.
  const owner = await sessionUserId();
  try {
    const proposed =
      input.kind === 'note'
        ? { note: (input.note || '').trim() }
        : input.kind === 'practice'
        ? {}
        : {
            ...(input.lyrics !== undefined ? { lyrics: input.lyrics } : {}),
            ...(input.chordChart ? { chord_chart: input.chordChart } : {}),
          };
    row = {
      band_id: input.bandId,
      song_id: input.songId,
      kind: input.kind,
      proposed,
      message: input.message?.trim() || null,
      ...(owner ? { created_by: owner } : {}),
    };
    const content = JSON.stringify(row);
    id = unkeptIds.get(content) ?? id;
    const { data, error } = await supabase.from('song_suggestions').insert({ id, ...row }).select('*').single();
    // Sent before with the answer lost: it is already with the admins.
    const wasSent = (error as { code?: string } | null)?.code === '23505' && unkeptIds.has(content);
    if (error && !wasSent) throw error;
    unkeptIds.delete(content);
    notifySuggestionsChanged();
    return { data: data as unknown as SongSuggestion, error: null };
  } catch (error: any) {
    // No signal (a venue, a basement): kept on this phone, sent when back online.
    // Re-read now: a tab switched to another account meanwhile queues nothing.
    const me = row && owner && (isOfflineError(error) || isNoAnswer(error)) ? await sessionUserId() : null;
    if (row && me && me === owner) {
      // The device full: not kept, and it says so (the sheet stays with the words, final audit M7).
      const content = JSON.stringify(row);
      if (!queueLiveOp(me, { kind: 'suggestion', id, row })) {
        unkeptIds.set(content, id);
        return { data: null, error: wordsNotKeptError() };
      }
      unkeptIds.delete(content);
      return { data: null, error: null, queued: true };
    }
    return { data: null, error };
  }
}

export interface ReviewOptions {
  reason?: string;
  /** Accept with changes: the fields to write instead of the proposal. */
  applied?: { lyrics?: string | null; chord_chart?: SongChart | null; notes?: string | null };
}
/** The song's texts a review writes over. */
export type SongTexts = { lyrics?: string | null; chord_chart?: SongChart | null; notes?: string | null };

/**
 * Accept (as it is, or with `applied`) or reject; tells the member. `seen`:
 * the texts of the song the admin was looking at, only those this writes
 * over. When one changed since, nothing is written and `conflict` has the
 * song's texts now (304, audit of #725 M5).
 */
export async function reviewSongSuggestion(
  suggestion: Pick<SongSuggestion, 'id' | 'kind'> & Partial<Pick<SongSuggestion, 'song_id' | 'song_title' | 'proposed'>>,
  decision: 'accept' | 'reject',
  opts: ReviewOptions & { edited?: boolean; song?: { audio_url?: string | null; chart_url?: string | null } | null; seen?: SongTexts } = {},
): Promise<{ status: SuggestionStatus | null; error: Error | null; conflict?: SongTexts; times?: LineTimesAfter }> {
  try {
    // A suggested song whose recording doesn't fit in the band's storage
    // stays pending: its move would fail (Codex review of #295, 28cb3199).
    const files = [opts.song?.audio_url, opts.song?.chart_url];
    if (decision === 'accept' && suggestion.kind === 'new_song' && files.some(isSuggestionFile)) {
      const bandId = files.find(isSuggestionFile)!.slice('sb://song-files/'.length).split('/')[0];
      if (!(await songFilesFit(bandId, files))) return { status: null, error: storageFullError(bandId) };
    }
    const send = async () => supabase.rpc(opts.seen ? 'bw_review_song_suggestion_seen' : 'bw_review_song_suggestion', {
      p_id: suggestion.id,
      p_decision: decision,
      p_reason: opts.reason?.trim() || null,
      p_applied: opts.applied ?? null,
      // {}: nothing to write here, the values are on the song already.
      p_edited: !!(opts.edited || Object.keys(opts.applied ?? {}).length),
      ...(opts.seen ? { p_seen: opts.seen } : {}),
    });
    // The song's lines are timed: their times follow the words. Not read, nothing is accepted.
    const songId = decision === 'accept' && (suggestion.kind === 'lyrics' || suggestion.kind === 'chords') && suggestion.song_id;
    const { res: sent, times } = songId
      ? await withLineTimes({ id: songId, title: suggestion.song_title ?? '', suggestion: suggestion.id }, opts.applied ?? suggestion.proposed ?? {}, send, (r) => (r.error ? null : !(r.data as { conflict?: boolean } | null)?.conflict))
      : { res: await send(), times: null };
    const { data, error } = sent;
    if (error) throw error;
    const res = (data || {}) as { status?: SuggestionStatus; song_id?: string; files?: string[]; conflict?: boolean; current?: SongTexts };
    if (res.conflict) return { status: null, error: null, conflict: res.current ?? {} };
    // A rejected suggested song is gone: so are its files.
    if (res.files?.length) await removeSongFiles(res.files);
    // An accepted one keeps them, moved into the band's folders. The review is
    // already saved: if the move stops half-way the song still links to its
    // original file, and the repertoire finishes the move later (audit 09 #9).
    if (decision === 'accept' && suggestion.kind === 'new_song' && res.song_id && opts.song) {
      const moved = await adoptSuggestionFiles({ id: res.song_id, ...opts.song });
      // No room after all (filled meanwhile): said, never shown as approved.
      if (isStorageFullError(moved.error)) {
        notifySuggestionsChanged();
        return { status: null, error: moved.error };
      }
    }
    notifySuggestionsChanged();
    return { status: res.status ?? null, error: null, ...(times ? { times } : {}) };
  } catch (error: any) {
    return { status: null, error };
  }
}

/** The author takes a pending suggestion back. */
export async function withdrawSongSuggestion(id: string): Promise<{ error: Error | null }> {
  try {
    const { data, error } = await supabase.rpc('bw_withdraw_song_suggestion', { p_id: id });
    if (error) throw error;
    const files = ((data || {}) as { files?: string[] }).files;
    if (files?.length) await removeSongFiles(files);
    notifySuggestionsChanged();
    return { error: null };
  } catch (error: any) {
    return { error };
  }
}

/** Pending suggestions: the band's for admins, your own for members (RLS). 0 when offline. */
export async function countPendingSuggestions(bandId: string, createdBy?: string): Promise<number> {
  return (await countSongSuggestions(bandId, { status: 'pending', createdBy })) ?? 0;
}

/** How many suggestions have this status (the server's total, not a page). Null if it could not be read. */
export async function countSongSuggestions(
  bandId: string,
  opts: { status: SuggestionStatus | SuggestionStatus[]; createdBy?: string; except?: string[] },
): Promise<number | null> {
  try {
    let q = supabase.from('song_suggestions').select('id', { count: 'exact', head: true }).eq('band_id', bandId);
    q = Array.isArray(opts.status) ? q.in('status', opts.status) : q.eq('status', opts.status);
    if (opts.createdBy) q = q.eq('created_by', opts.createdBy);
    if (opts.except?.length) q = q.not('id', 'in', `(${opts.except.join()})`);
    const { count, error } = await q;
    return error ? null : count || 0;
  } catch {
    return null;
  }
}

// ── The review screen, opened from anywhere (repertoire, inbox, push) ──

export interface SuggestionsScreen {
  /** Open this suggestion's detail. */
  suggestionId?: string;
  /** Its band, when the Repertoire shows another one than the open band. */
  bandId?: string;
  /** Opened straight on this suggestion (a notification): its Back leaves the pages that came with it too. */
  leave?: () => void;
}

let screen: SuggestionsScreen | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export const openSongSuggestions = (s: SuggestionsScreen = {}) => {
  screen = { ...s };
  emit();
};
export const closeSongSuggestions = () => {
  screen = null;
  emit();
};
export const songSuggestionsOpen = () => screen !== null;
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useSongSuggestionsScreen = () => useSyncExternalStore(subscribe, () => screen, () => screen);

// ── "Suggest a change" for one song (members), from anywhere ──

export interface SuggestTarget {
  id: string;
  band_id: string;
  title: string;
  artist?: string | null;
  lyrics?: string | null;
  notes?: string | null;
  /** Key, tempo and length now: "Key, tempo or length" starts from them. */
  key?: string | null;
  bpm?: number | null;
  duration_seconds?: number | null;
  /** Which part to start on. */
  start?: 'text' | 'note' | 'details';
  /** A note to start from (e.g. one of my personal notes). */
  note?: string;
}

let suggestTarget: SuggestTarget | null = null;
const suggestListeners = new Set<() => void>();
export const openSuggestChange = (song: SuggestTarget) => {
  if (lockGate(() => openSuggestChange(song))) return;
  suggestTarget = { ...song };
  suggestListeners.forEach((l) => l());
};
export const closeSuggestChange = () => {
  suggestTarget = null;
  suggestListeners.forEach((l) => l());
};
// Its account left: the next one never finds it open.
onDeviceAccountLeaves(() => {
  closeSongSuggestions();
  closeSuggestChange();
  unkeptIds.clear();
});
const subscribeSuggest = (l: () => void) => {
  suggestListeners.add(l);
  return () => suggestListeners.delete(l);
};
export const useSuggestChangeTarget = () => useSyncExternalStore(subscribeSuggest, () => suggestTarget, () => suggestTarget);

/** Lists and counts refresh after a review, a withdrawal or a new suggestion. */
export const SUGGESTIONS_CHANGED = 'bw:song-suggestions-changed';
export const notifySuggestionsChanged = () => {
  try {
    window.dispatchEvent(new CustomEvent(SUGGESTIONS_CHANGED));
  } catch {
    /* no window (tests) */
  }
};
