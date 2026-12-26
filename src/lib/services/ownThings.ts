/**
 * Somebody in no band: is anything here theirs? Their songs live in their own place (325), their
 * dates are events with no band. Asked once, when the server says "no bands"; the answer decides
 * between their own Home and "How do you start?" (useOwnPlace.ts).
 */
import { supabase } from '../supabase';
import { getMySpace } from './mySongs';

export interface OwnThings {
  songs: boolean;
  dates: boolean;
  /** "No band yet" chosen before, perhaps on another device. */
  solo: boolean;
}

/** With a signal that never answers the app says so, it doesn't wait for good. */
const WAIT_MS = 12000;

async function read(userId: string): Promise<OwnThings> {
  const songs = async () => {
    const { data: space, error } = await getMySpace(false);
    if (error) throw error;
    if (!space) return false;
    const res = await supabase.from('songs').select('id').eq('band_id', space.id).limit(1);
    if (res.error) throw res.error;
    return !!res.data?.length;
  };
  const dates = async () => {
    const res = await supabase.from('events').select('id').is('band_id', null).eq('created_by', userId).limit(1);
    if (res.error) throw res.error;
    return !!res.data?.length;
  };
  const solo = async () => {
    const res = await supabase.from('profiles').select('user_mode').eq('id', userId).maybeSingle();
    if (res.error) throw res.error;
    return res.data?.user_mode === 'solo';
  };
  const [s, d, m] = await Promise.all([songs(), dates(), solo()]);
  return { songs: s, dates: d, solo: m };
}

export async function getOwnThings(userId: string): Promise<{ data: OwnThings | null; error: Error | null }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, no) => {
    timer = setTimeout(() => no(new Error('network request failed: no answer in time')), WAIT_MS);
  });
  try {
    return { data: await Promise.race([read(userId), late]), error: null };
  } catch (error) {
    return { data: null, error: error as Error };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * "No band yet", as if chosen on "How do you start?": kept on the profile, so every device opens the
 * own Home at once, with no signal too. The database refuses it for somebody in a band (089), and a
 * band joined later takes it back (034). Not saved: it is asked again at the next start.
 */
export async function choseOwnPlace(userId: string): Promise<void> {
  const { error } = await supabase.from('profiles').update({ user_mode: 'solo' }).eq('id', userId);
  if (error) throw error;
}
