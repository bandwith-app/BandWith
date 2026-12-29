/**
 * What Practice follows a song's recording with, beyond the song row
 * (src/lib/practiceFollow.ts): the tempo map and bar 1 (not in the
 * repertoire: up to 32 KB, songs.ts), and the synced lines and the track's
 * sections as saved now (an admin's "Sync lines" a moment ago counts at once).
 *
 * Offline (no answer, or an error): the Live pack kept on this device for a
 * gig or rehearsal, for the same recording (its tempo map is checked against
 * the file again when used: tempoMapFor), the newest one that has it.
 */
import { supabase } from '../supabase';
import { timingsOf } from '../songAudio';
import { hasTwoFiles } from './songs';
import { listPacks } from '../livePackStore';

export interface PracticeTiming {
  /** songs.tempo_map, raw. */
  tempoMap?: unknown;
  /** songs.first_downbeat_ms. */
  firstDownbeatMs?: number | null;
  /** Online only: songs.line_timing and songs.track_arrangement, raw, as saved now. */
  lineTiming?: unknown;
  trackArrangement?: unknown;
  /** Read from the server now (false: from a Live pack on this device). */
  fresh: boolean;
}

const COLUMNS = 'audio_url, tempo_map, first_downbeat_ms, line_timing, track_arrangement';
/** With the other file's, on a song with two (335). */
const BOTH = `${COLUMNS}, backing_track, other_audio_url, other_audio_timing`;

const downbeat = (ms: unknown) => (typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 ? ms : null);

/** `onUnread`: the server didn't answer and nothing on this device says: not the same as a song with no times. */
export async function loadPracticeTiming(args: { songId: string; audio: string | null; userId: string | null; onUnread?: () => void }): Promise<PracticeTiming | null> {
  try {
    const { data, error } = await supabase.from('songs').select(hasTwoFiles() ? BOTH : COLUMNS).eq('id', args.songId).maybeSingle();
    if (!error) {
      // The song has another recording now (replaced since the song list was read): its bar 1, map and
      // sections aren't this file's. The song list's own, then (Codex 12-18 round 4, #5).
      const stored = (data ?? {}) as unknown as Record<string, unknown>;
      const row = args.audio && data ? timingsOf(stored, args.audio) : stored;
      if (!row) return null;
      return {
        tempoMap: row.tempo_map ?? null,
        firstDownbeatMs: downbeat(row.first_downbeat_ms),
        lineTiming: row.line_timing ?? null,
        trackArrangement: row.track_arrangement ?? null,
        fresh: true,
      };
    }
  } catch {
    // Offline: the pack below.
  }
  if (!args.audio || !args.userId) {
    args.onUnread?.();
    return null;
  }
  try {
    // The newest pack with this song and this recording says how it is now (a map removed since: none).
    const packs = [...(await listPacks(args.userId))].sort((a, b) => String(b.savedAt ?? '').localeCompare(String(a.savedAt ?? '')));
    for (const pack of packs) {
      const s = pack.songs?.find((x) => x.songId === args.songId && x.audio === args.audio);
      if (s) return { tempoMap: s.tempoMap ?? null, firstDownbeatMs: downbeat(s.firstDownbeatMs), fresh: false };
    }
  } catch {
    // Nothing readable on the device.
  }
  args.onUnread?.();
  return null;
}
