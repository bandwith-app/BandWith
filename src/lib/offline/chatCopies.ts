import { isDeviceAccount } from '../deviceAccount';
import { supabase } from '../supabase';
import { dropCopy, readCopy } from './keptCopy';
import { getCacheKey, listOfflineKeys } from './storage';

/** An empty list is believed only beside my own profile: with no session the server answers nothing, with no error. */
const answersMe = async (userId: string): Promise<boolean> => {
  const { data, error } = await supabase.from('profiles').select('id').eq('id', userId).maybeSingle();
  return !error && (data as { id?: string } | null)?.id === userId;
};

/**
 * The messages kept of a chat that is no longer mine (off the gig, out of the band, the chat deleted) leave the
 * device. `mine`: every chat of the account, as just read whole. What was kept after `askedAt` isn't judged by it.
 */
export async function dropChatsNotMine(userId: string, mine: readonly string[], askedAt: number): Promise<void> {
  if (!isDeviceAccount(userId)) return;
  const prefix = getCacheKey(userId, null, 'kept:chat:');
  const gone = (await listOfflineKeys(prefix)).map((k) => k.slice(prefix.length)).filter((id) => !mine.includes(id));
  if (!gone.length || (!mine.length && !(await answersMe(userId)))) return;
  for (const id of gone) {
    const copy = await readCopy(`chat:${id}`, null);
    if (!isDeviceAccount(userId)) return;
    if (!copy || copy.savedAt < askedAt) await dropCopy(`chat:${id}`, null);
  }
}
