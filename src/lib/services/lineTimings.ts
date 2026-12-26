/**
 * Sync lines (docs/plans/live-ready-songs.md §5): songs.line_timing (171),
 * saved straight from the song form's "Sync lines" screen, not with the form.
 * Admins only (songs' RLS and column grants). Every phone gets it through
 * the live pack (its trigger follows line_timing).
 */
import { supabase } from '../supabase';
import { audioKey } from '../tempoMap';
import { writeTiming } from './timedFile';
import { asLineTiming, type LineTiming } from '../lineTiming';
import { asSongChart, type SongChart } from '../ireal';

/** What Sync lines works from: the song as stored (the form may hold unsaved edits). */
export interface LineSyncSource {
  lyrics: string | null;
  bpm: number | null;
  timeSignature: string | null;
  durationSeconds: number | null;
  lineTiming: LineTiming | null;
  tempoMap: unknown;
  firstDownbeatMs: number | null;
  /** songs.chord_chart: where Live places the lines today on a chart song (the estimate to start from). */
  chart: SongChart | null;
  /** songs.track_arrangement (215, D4), raw: a cut track can't be tapped along, only bars per line. */
  trackArrangement: unknown;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export async function loadLineSync(songId: string): Promise<{ source: LineSyncSource | null; error: unknown }> {
  const cols = 'lyrics, bpm, time_signature, duration_seconds, line_timing, tempo_map, first_downbeat_ms, chord_chart';
  const ask = (c: string) => supabase.from('songs').select(c).eq('id', songId).maybeSingle();
  let { data, error } = await ask(`${cols}, track_arrangement`);
  // 215 not on this database yet: as before, without the track's sections.
  if (error && /track_arrangement/.test(String((error as { message?: unknown }).message ?? ''))) ({ data, error } = await ask(cols));
  if (error || !data) return { source: null, error: error ?? null };
  const row = data as unknown as Record<string, unknown>;
  return {
    source: {
      lyrics: typeof row.lyrics === 'string' ? row.lyrics : null,
      bpm: num(row.bpm),
      timeSignature: typeof row.time_signature === 'string' ? row.time_signature : null,
      durationSeconds: num(row.duration_seconds),
      lineTiming: asLineTiming(row.line_timing),
      tempoMap: row.tempo_map ?? null,
      firstDownbeatMs: num(row.first_downbeat_ms),
      chart: asSongChart(row.chord_chart),
      trackArrangement: row.track_arrangement ?? null,
    },
    error: null,
  };
}

/** null: back to the estimate. `audio`: the recording it was tapped on. */
export async function saveLineTiming(args: { songId: string | undefined; audio?: string; lineTiming: LineTiming | null }): Promise<{ error: unknown }> {
  if (!args.songId) return { error: new Error('No song to save the line timing on.') };
  const line_timing = args.lineTiming && args.audio ? { ...args.lineTiming, audio: audioKey(args.audio) } : args.lineTiming;
  return writeTiming(supabase.from('songs').update({ line_timing }).eq('id', args.songId), args.audio, !line_timing);
}
