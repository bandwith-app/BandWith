import React from 'react';
import type { FollowSong } from '@/app/components/dashboard/StageFollow';
import type { SongChart } from '@/lib/ireal';
import { downbeatFor, playableChart, timingForShown, type PracticeSong } from '@/lib/practiceFollow';
import { loadPracticeTiming, type PracticeTiming } from '@/lib/services/practiceTiming';
import { useOptionalAuth } from '@/lib/AuthContext';

export interface PracticeSongArgs {
  /** Null: nothing to play. */
  songId: string | null;
  ps: PracticeSong | null;
  chart: SongChart | null | undefined;
  /** The bars of its digital score. */
  form?: SongChart | null;
  /** As drawn (normalizeLyrics), so the line keys match the screen, and as stored. */
  lyrics: string;
  rawLyrics: string;
  /** Its own file is the clock: the file's order, its tempo map. Off: the band's order. */
  recording: boolean;
  /** The file's length, when known (seconds). */
  fileDuration: number;
  /** The BPM it is followed at (the song's own, or another when it has none). */
  bpm: number | null;
}

/**
 * A song as practicing alone follows it (the lyrics reader and the song's page): its timing as
 * saved now or in a Live pack on this device, where bar 1 is in its file, and the song the follow
 * engine reads.
 */
export function usePracticeSong({ songId, ps, chart: rawChart, form, lyrics, rawLyrics, recording, fileDuration, bpm }: PracticeSongArgs) {
  const audio = ps?.audio ?? null;
  const userId = useOptionalAuth()?.user?.id ?? null;
  // The tempo map and bar 1 (not in the song row: up to 32 KB, songs.ts), and the line timing
  // and track sections as saved now; offline, from a Live pack on this device.
  const [timing, setTiming] = React.useState<{ key: string; t: PracticeTiming | null } | null>(null);
  const timingKey = songId && ps ? `${songId}|${audio ?? ''}` : null;
  React.useEffect(() => {
    if (!songId || !timingKey) return;
    let live = true;
    loadPracticeTiming({ songId, audio, userId })
      .then((t) => {
        if (live) setTiming({ key: timingKey, t });
      })
      // Nothing more: the song row's own timing, at one tempo.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [songId, audio, userId, timingKey]);
  const loaded = timing && timing.key === timingKey ? timing.t : null;
  // Bar 1 as saved, unless it was set on a recording replaced since (its tempo map names another file).
  // Once loaded (the server, or offline the newest Live pack with this recording), its bar 1 is the one,
  // none included (a pack leaves out a bar 1 at the start): the song list's may be older.
  const savedBar1 = loaded ? (loaded.firstDownbeatMs ?? null) : (ps?.firstDownbeatMs ?? null);
  const downbeat = downbeatFor({ tempoMap: loaded?.tempoMap, audio, firstDownbeatMs: savedBar1 });
  // Synced on the lyrics as stored; the song is shown with them merged (a chord row into its line).
  const storedTiming = loaded?.fresh ? loaded.lineTiming : ps?.lineTiming;
  const lineTiming = React.useMemo(() => timingForShown(storedTiming, rawLyrics, lyrics), [storedTiming, rawLyrics, lyrics]);
  const trackArrangement = loaded?.fresh ? loaded.trackArrangement : ps?.trackArrangement;
  // A stored chart with broken bars isn't followed (the lyrics are): it would throw while drawing.
  const chart = React.useMemo(() => playableChart(rawChart), [rawChart]);

  // With the recording, a lyrics-only song with no length of its own is stretched to the file's.
  const fileSeconds = recording && fileDuration > 0 ? Math.round(fileDuration - (downbeat ?? 0) / 1000) : null;
  const followSong = React.useMemo<FollowSong | null>(() => {
    if (!songId || !ps) return null;
    const base = {
      id: songId,
      bpm,
      chart,
      form,
      lyrics,
      timeSignature: ps.timeSignature ?? null,
      lineTiming: lineTiming ?? null,
      ...(ps.trackPlan ? { trackPlan: ps.trackPlan } : {}),
      duration: ps.durationSeconds ?? (fileSeconds && fileSeconds > 0 ? fileSeconds : null),
    };
    // The recording plays as it is: its own order (a cut's sections), its tempo map. Without it, the band's order.
    return recording
      ? { ...base, backingTrack: true, audio, tempoMap: loaded?.tempoMap ?? null, firstDownbeatMs: downbeat, trackArrangement: trackArrangement ?? null }
      : { ...base, ...(ps.trackPlan ? { audio } : {}), arrangement: ps.arrangement ?? null };
  }, [songId, ps, bpm, chart, form, lyrics, lineTiming, fileSeconds, recording, audio, loaded?.tempoMap, downbeat, trackArrangement]);
  return { followSong, chart, downbeat, tempoMap: loaded?.tempoMap ?? null };
}
