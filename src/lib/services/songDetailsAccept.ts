/**
 * An admin says yes to a key, a tempo or a length a member suggested. The
 * database has no kind of its own for these values (songDetailsSuggestion.ts):
 * the app writes them on the song and the suggestion is closed as accepted.
 * One tap when that is all there is to it. A new tempo on a song with a
 * recording, or with a tempo map, moves what is counted on it: that is looked
 * at in Song info.
 */
import { supabase } from '@/lib/supabase';
import type { SongDetails } from '@/lib/songDetailsSuggestion';
import { tempoMapFor } from '@/lib/tempoMap';
import type { SongEditPatch } from '@/lib/songEdit';

/** What the song has now, of what decides. */
export interface DetailsNow {
  key?: string | null;
  bpm?: number | null;
  duration_seconds?: number | null;
  audio_url?: string | null;
  other_audio_url?: string | null;
  tempo_map?: unknown;
  other_audio_timing?: { tempo_map?: unknown } | null;
}

/** `accept`: in one tap. Else what a new tempo would move. */
export type DetailsWay = 'accept' | 'map' | 'recording';

/** Null: the song is gone. Throws when it can't be read. */
export async function readDetailsNow(songId: string): Promise<DetailsNow | null> {
  const { data, error } = await supabase.from('songs').select('key, bpm, duration_seconds, audio_url, other_audio_url, tempo_map, other_audio_timing').eq('id', songId).maybeSingle();
  if (error) throw error;
  return (data as DetailsNow | null) ?? null;
}

const FIELDS = ['key', 'bpm', 'duration_seconds'] as const;
const same = (a: unknown, b: unknown) => (a || null) === (b || null);

export function detailsWay(now: DetailsNow, proposed: SongDetails): DetailsWay {
  if (!('bpm' in proposed) || same(now.bpm, proposed.bpm)) return 'accept';
  if (tempoMapFor(now.tempo_map, now.audio_url) || tempoMapFor(now.other_audio_timing?.tempo_map, now.other_audio_url)) return 'map';
  return now.audio_url || now.other_audio_url ? 'recording' : 'accept';
}

/** A value to be replaced is no longer the one that was shown. */
export const detailsMoved = (shown: DetailsNow, now: DetailsNow, proposed: SongDetails): boolean => FIELDS.some((f) => f in proposed && !same(now[f], shown[f]) && !same(now[f], proposed[f]));

export function detailsPatch(proposed: SongDetails): SongEditPatch {
  return {
    ...('key' in proposed ? { key: proposed.key ?? '' } : {}),
    ...('bpm' in proposed ? { bpm: proposed.bpm ? String(proposed.bpm) : '' } : {}),
    ...('duration_seconds' in proposed ? { durationSeconds: proposed.duration_seconds ?? 0 } : {}),
  };
}
