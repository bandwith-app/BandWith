/**
 * The tempo map on the song (plan part T): songs.tempo_map with
 * songs.first_downbeat_ms (201), saved together from the review screen.
 * Admins only (songs' RLS and column grants). Every phone gets it through
 * the live pack (its trigger follows tempo_map).
 */
import type { LineTiming } from '../lineTiming';
import { lrcPlacedAgain, type ClockRow } from '../lrc';
import { supabase } from '../supabase';
import { parseTempoMap, type TempoMap } from '../tempoMap';
import { writeTiming } from './timedFile';
import { markedAudio, type Bar1Marker } from '../trackBar1';

/** Bar 1 in ms (0: the file's very start, set; null: not set, also played from 0). */
const downbeat = (ms: number | null | undefined) => (typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 ? Math.min(600_000, Math.round(ms)) : null);

export async function saveTempoMap(args: {
  songId: string | undefined;
  /** The file it was made on. */
  audio?: string;
  /** The map, or bar 1 alone's marker (trackBar1.bar1Marker: which file it was set on). */
  tempoMap: TempoMap | Bar1Marker | null;
  firstDownbeatMs: number | null;
  /** `lines`: the .lrc lines placed again by this save (undefined: none moved). */
}): Promise<{ error: unknown; lines?: LineTiming }> {
  if (!args.songId) return { error: new Error('No song to save the tempo map on.') };
  const clock = { tempo_map: args.tempoMap, first_downbeat_ms: downbeat(args.firstDownbeatMs) };
  // Lines timed by a .lrc file start at a moment of the recording: a new bar 1 or map doesn't move them.
  const now = await supabase.from('songs').select('bpm, time_signature, chord_chart, audio_url, tempo_map, first_downbeat_ms, line_timing').eq('id', args.songId).maybeSingle();
  if (now.error) return { error: now.error };
  const row = (now.data ?? {}) as ClockRow & { line_timing?: unknown };
  // Made on a file no longer in front (335): the lines there are the other file's, and stay.
  const moved = !!args.audio && !!row.audio_url && row.audio_url !== args.audio;
  const lines = moved ? null : lrcPlacedAgain(row.line_timing, row, { ...row, ...clock });
  const { error } = await writeTiming(
    supabase
      .from('songs')
      .update({ ...clock, ...(lines ? { line_timing: lines } : {}) })
      .eq('id', args.songId),
    args.audio,
    !args.tempoMap,
  );
  return { error, ...(lines && !error ? { lines } : {}) };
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
