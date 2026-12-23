/**
 * A rehearsal locked in from a poll whose focus songs were not saved
 * (Dec 20 feedback, block 4, case 119).
 *
 * The lock-in makes the rehearsal anyway (the date is what the band voted
 * for), says the songs were not saved, and keeps them on this device: the
 * rehearsal's page shows "6 songs not saved yet" with Try again, which saves
 * them as its setlist. Nothing is said to be saved until the server took it.
 * Kept for the account that locked it in: another one on this device never sees them.
 */
import { useSyncExternalStore } from 'react';
import { deviceAccount, onDeviceAccountChange, POLL_SONGS_PREFIX } from '@/lib/deviceAccount';
import { supabase } from '@/lib/supabase';
import { createSetlist, deleteSetlist } from '@/lib/services/songs';
import { t } from '@/lib/i18n';

export interface PollSongs {
  bandId: string;
  /** The setlist's name ("Extra rehearsal setlist"). */
  name: string;
  songIds: string[];
}

type Account = ReturnType<typeof deviceAccount>;
const keyOf = (account: string) => `${POLL_SONGS_PREFIX}${account}`;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const cache = new Map<string, Record<string, PollSongs>>();
const NONE: Record<string, PollSongs> = {};
onDeviceAccountChange(emit);

function readAll(account: Account): Record<string, PollSongs> {
  if (!account) return NONE;
  const known = cache.get(account);
  if (known) return known;
  let all: Record<string, PollSongs> = {};
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(keyOf(account)) : null;
    const parsed = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === 'object') all = parsed as Record<string, PollSongs>;
  } catch {
    /* unreadable: none */
  }
  cache.set(account, all);
  return all;
}

function writeAll(account: string, next: Record<string, PollSongs>) {
  cache.set(account, next);
  try {
    if (Object.keys(next).length) localStorage.setItem(keyOf(account), JSON.stringify(next));
    else localStorage.removeItem(keyOf(account));
  } catch {
    /* storage blocked: kept for this session */
  }
  emit();
}

/** Keeps the songs the lock-in could not save, for the rehearsal `eventId`. `account`: who locked it in. */
export function keepPollSongs(eventId: string, songs: PollSongs, account: Account = deviceAccount()) {
  if (!account || !eventId || songs.songIds.length === 0) return;
  writeAll(account, { ...readAll(account), [eventId]: songs });
}

export function forgetPollSongs(eventId: string, account: Account = deviceAccount()) {
  const all = readAll(account);
  if (!account || !(eventId in all)) return;
  const next = { ...all };
  delete next[eventId];
  writeAll(account, next);
}

/** The songs still waiting for this rehearsal, or null. */
export function pollSongsWaiting(eventId: string | null | undefined): PollSongs | null {
  if (!eventId) return null;
  return readAll(deviceAccount())[eventId] ?? null;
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
  const account = deviceAccount();
  const waiting = pollSongsWaiting(eventId);
  if (!waiting) return null;
  const { data: setlist, error } = await createSetlist(
    { band_id: waiting.bandId, name: waiting.name },
    waiting.songIds.map((song_id, position) => ({ song_id, position, set_number: 1 })),
  );
  if (error || !setlist?.id) return error ?? new Error('setlist not saved');
  // Another account came in meanwhile: nothing more is written as that one.
  if (deviceAccount() !== account) return new Error('the account changed');
  // 0 rows back = refused (row-level security), not saved.
  const { data: linked, error: linkError } = await supabase.from('events').update({ setlist_id: setlist.id }).eq('id', eventId).is('setlist_id', null).select('id');
  if (linkError || !linked || linked.length === 0) {
    await deleteSetlist(setlist.id).catch(() => {});
    return linkError ? new Error(linkError.message) : new Error('rehearsal not updated');
  }
  forgetPollSongs(eventId, account);
  return null;
}

/** What the lock-in saved, as the message after it. */
export function lockedInMessage(unsaved: { songs: number; link: boolean; tasks?: number; subs?: boolean } | undefined): { text: string; type: 'success' | 'error' } {
  if (unsaved?.tasks) {
    return {
      text: unsaved.songs > 0
        ? t('Rehearsal confirmed, but its songs and to-dos weren’t saved. Open it to try again.')
        : t('Rehearsal confirmed, but its to-dos weren’t saved. Open it to try again.'),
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
