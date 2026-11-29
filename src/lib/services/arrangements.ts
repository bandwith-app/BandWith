/**
 * Saving an arrangement (plan S3, migration 202): tonight's on the gig's
 * setlist row (setlist_songs.arrangement), every time's on the song
 * (songs.arrangement). Admins only (the tables' RLS). The members' phones get
 * it through the setlist's realtime and the live pack refresh (202's trigger).
 */
import { supabase } from '../supabase';
import type { Arrangement } from '../arrangement';

export async function saveArrangement(args: {
  scope: 'gig' | 'song';
  /** setlist_songs.id (StageSong.id). */
  rowId: string | undefined;
  /** songs.id. */
  songId: string | undefined;
  value: Arrangement | null;
}): Promise<{ error: unknown }> {
  const id = args.scope === 'gig' ? args.rowId : args.songId;
  if (!id) return { error: new Error('No song to save the arrangement on.') };
  const { error } = await supabase
    .from(args.scope === 'gig' ? 'setlist_songs' : 'songs')
    .update({ arrangement: args.value })
    .eq('id', id);
  return { error: error ?? null };
}
