/** A track in Live, on the device that plays it: in the key of tonight and, for who runs it, with its click on the right. */
import { keyLabel, type SongChart } from '@/lib/ireal';
import { meterFor, planOf, shiftFor } from './plan';
import { asItIs, type Playing } from './playing';

export interface LiveTrackSong {
  audio?: string | null;
  trackPlan?: unknown;
  backingTrack?: boolean;
  key?: string;
  timeSignature?: string | null;
  chart?: SongChart | null;
}

/** Null: the file as it is. */
export function playsInLive(song: LiveTrackSong, split: boolean): Playing | null {
  const plan = planOf({ track_plan: song.trackPlan });
  const its = plan && plan.file === song.audio ? plan : null;
  if (!song.audio || (!its && !split)) return null;
  const how: Playing = { plan: its, shift: its && song.backingTrack !== false ? shiftFor(its.key, song.key ?? keyLabel(song.chart?.key)) : 0, meter: meterFor(song), split };
  return asItIs(how) ? null : how;
}

/** An address of it as it has to sound, for whoever asks to let go of; null: only the file as it is. */
export async function liveTrackUrl(ref: string, songId: string | null, how: Playing): Promise<string | null> {
  const blob = await prepareLiveTrack(ref, songId, how);
  return blob && URL.createObjectURL(blob);
}

export async function prepareLiveTrack(ref: string, songId: string | null, how: Playing): Promise<Blob | null> {
  try {
    const [{ mixed }, { playableUrl }] = await Promise.all([import('./mix'), import('@/lib/regiaAudio')]);
    return await mixed(
      ref,
      async () => {
        const src = await playableUrl(ref, songId);
        // The recording there was before has another tempo.
        if (!src || src.previous) throw new Error('none');
        try {
          const got = await fetch(src.url);
          if (!got.ok) throw new Error(String(got.status));
          return await got.arrayBuffer();
        } finally {
          if (src.url.startsWith('blob:')) URL.revokeObjectURL(src.url);
        }
      },
      how,
    );
  } catch {
    return null;
  }
}
