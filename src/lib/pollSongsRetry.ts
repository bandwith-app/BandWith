/**
 * A rehearsal locked in from a poll whose focus songs were not saved
 * (Dec 20 feedback, block 4, case 119).
 *
 * The lock-in makes the rehearsal anyway (the date is what the band voted
 * for), says the songs were not saved, and keeps them on this device: the
 * rehearsal's page shows "6 songs not saved yet" with Try again, which saves
 * them as its setlist. Nothing is said to be saved until the server took it.
 */
import { useSyncExternalStore } from 'react';
import { supabase } from '@/lib/supabase';
import { createSetlist, deleteSetlist } from '@/lib/services/songs';
import { t } from '@/lib/i18n';

export interface PollSongs {
  bandId: string;
  /** The setlist's name ("Extra rehearsal setlist"). */
  name: string;
  songIds: string[];
}

const KEY = 'bw-poll-songs-v1';
const listeners = new Set<() => void>();
let cache: Record<string, PollSongs> | null = null;

function readAll(): Record<string, PollSongs> {
  if (cache) return cache;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    const parsed = raw ? JSON.parse(raw) : {};
    cache = parsed && typeof parsed === 'object' ? (parsed as Record<string, PollSongs>) : {};
  } catch {
    cache = {};
  }
  return cache;
}

function writeAll(next: Record<string, PollSongs>) {
  cache = next;
  try {
    if (Object.keys(next).length) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: kept for this session */
  }
  listeners.forEach((l) => l());
}

/** Keeps the songs the lock-in could not save, for the rehearsal `eventId`. */
export function keepPollSongs(eventId: string, songs: PollSongs) {
  if (!eventId || songs.songIds.length === 0) return;
  writeAll({ ...readAll(), [eventId]: songs });
}

export function forgetPollSongs(eventId: string) {
  const all = readAll();
  if (!(eventId in all)) return;
  const next = { ...all };
  delete next[eventId];
  writeAll(next);
}

/** The songs still waiting for this rehearsal, or null. */
export function pollSongsWaiting(eventId: string | null | undefined): PollSongs | null {
  if (!eventId) return null;
  return readAll()[eventId] ?? null;
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

/** Re-renders when the waiting songs of any rehearsal change. */
export function usePollSongsWaiting(eventId: string | null | undefined): PollSongs | null {
  return useSyncExternalStore(subscribe, () => pollSongsWaiting(eventId), () => null);
}

/**
 * Saves the waiting songs as the rehearsal's setlist. Null once the server
 * took both the setlist and the rehearsal's link to it; the error otherwise
 * (the songs stay waiting).
 */
export async function retryPollSongs(eventId: string): Promise<Error | null> {
  const waiting = pollSongsWaiting(eventId);
  if (!waiting) return null;
  const { data: setlist, error } = await createSetlist(
    { band_id: waiting.bandId, name: waiting.name },
    waiting.songIds.map((song_id, position) => ({ song_id, position, set_number: 1 })),
  );
  if (error || !setlist?.id) return error ?? new Error('setlist not saved');
  // 0 rows back = refused (row-level security), not saved.
  const { data: linked, error: linkError } = await supabase.from('events').update({ setlist_id: setlist.id }).eq('id', eventId).is('setlist_id', null).select('id');
  if (linkError || !linked || linked.length === 0) {
    await deleteSetlist(setlist.id).catch(() => {});
    return linkError ? new Error(linkError.message) : new Error('rehearsal not updated');
  }
  forgetPollSongs(eventId);
  return null;
}

/** What the lock-in saved, as the message after it. */
export function lockedInMessage(unsaved: { songs: number; link: boolean; tasks?: number; subs?: boolean } | undefined): { text: string; type: 'success' | 'error' } {
  if (unsaved?.tasks) {
    return {
      text: unsaved.songs > 0
        ? t('Rehearsal confirmed, but its songs and tasks weren’t saved. Open it to try again.')
        : t('Rehearsal confirmed, but its tasks weren’t saved. Open it to try again.'),
      type: 'error',
    };
  }
  if (unsaved && unsaved.songs > 0) {
    return {
      text: unsaved.songs === 1
        ? t('Rehearsal confirmed, but its song wasn’t saved. Open it to try again.')
        : t('Rehearsal confirmed, but its {count} songs weren’t saved. Open it to try again.', { count: unsaved.songs }),
      type: 'error',
    };
  }
  if (unsaved?.subs) return { text: t('Rehearsal confirmed, but the gig’s subs weren’t asked. Open it to try again.'), type: 'error' };
  if (unsaved?.link) return { text: t('Rehearsal confirmed, but the poll couldn’t be linked to it.'), type: 'error' };
  return { text: t('Rehearsal scheduled and confirmed!'), type: 'success' };
}
