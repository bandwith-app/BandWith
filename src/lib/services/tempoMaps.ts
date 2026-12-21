/**
 * The tempo map on the song (plan part T): songs.tempo_map with
 * songs.first_downbeat_ms (201), saved together from the review screen.
 * Admins only (songs' RLS and column grants). Every phone gets it through
 * the live pack (its trigger follows tempo_map).
 */
import { supabase } from '../supabase';
import { parseTempoMap, type TempoMap } from '../tempoMap';
import { markedAudio, type Bar1Marker } from '../trackBar1';

/** Bar 1 in ms (0: the file's very start, set; null: not set, also played from 0). */
const downbeat = (ms: number | null | undefined) => (typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 ? Math.min(600_000, Math.round(ms)) : null);

export async function saveTempoMap(args: {
  songId: string | undefined;
  /** The map, or bar 1 alone's marker (trackBar1.bar1Marker: which file it was set on). */
  tempoMap: TempoMap | Bar1Marker | null;
  firstDownbeatMs: number | null;
}): Promise<{ error: unknown }> {
  if (!args.songId) return { error: new Error('No song to save the tempo map on.') };
  const { error } = await supabase
    .from('songs')
    .update({ tempo_map: args.tempoMap, first_downbeat_ms: downbeat(args.firstDownbeatMs) })
    .eq('id', args.songId);
  return { error: error ?? null };
}

export async function loadTempoMap(
  songId: string,
): Promise<{ tempoMap: TempoMap | null; firstDownbeatMs: number | null; bar1On: string | null; error: unknown }> {
  const { data, error } = await supabase.from('songs').select('tempo_map, first_downbeat_ms').eq('id', songId).maybeSingle();
  const row = (data ?? {}) as { tempo_map?: unknown; first_downbeat_ms?: unknown };
  return {
    tempoMap: parseTempoMap(row.tempo_map),
    firstDownbeatMs: downbeat(row.first_downbeat_ms as number),
    // The file bar 1 was set on (a map's, or bar 1 alone's marker: case 67).
    bar1On: markedAudio(row.tempo_map),
    error: error ?? null,
  };
}
