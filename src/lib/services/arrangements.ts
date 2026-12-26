/**
 * Saving an arrangement (plan S3, migration 202): tonight's on the gig's
 * setlist row (setlist_songs.arrangement), every time's on the song
 * (songs.arrangement). Admins only (the tables' RLS). The members' phones get
 * it through the setlist's realtime and the live pack refresh (202's trigger).
 */
import { supabase } from '../supabase';
import { writeTiming } from './timedFile';
import type { Arrangement, TrackArrangement } from '../arrangement';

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

/**
 * The sections on the song's track (215, docs/plans/live-ready-songs.md §6,
 * D4): songs.track_arrangement, saved straight from the song form's
 * "Sections on this track" (not with the form). Admins only (songs' RLS).
 * Every phone gets it through the live pack (215's trigger follows it).
 */
export async function loadTrackArrangement(songId: string): Promise<{ value: unknown; error: unknown }> {
  const { data, error } = await supabase.from('songs').select('track_arrangement').eq('id', songId).maybeSingle();
  return { value: (data as { track_arrangement?: unknown } | null)?.track_arrangement ?? null, error: error ?? null };
}

/** null: the track plays the song as written. `audio`: the file it was made on. */
export async function saveTrackArrangement(args: { songId: string | undefined; audio?: string; value: TrackArrangement | null }): Promise<{ error: unknown }> {
  if (!args.songId) return { error: new Error('No song to save the track’s sections on.') };
  return writeTiming(supabase.from('songs').update({ track_arrangement: args.value }).eq('id', args.songId), args.audio, !args.value);
}
