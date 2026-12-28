import React from 'react';
import { supabase } from '@/lib/supabase';

/** songs.score_shift as stored; undefined: it couldn't be read (offline, or a database without the column). */
export async function readScoreShift(songId: string): Promise<number | undefined> {
  try {
    const { data, error } = await supabase.from('songs').select('score_shift').eq('id', songId).maybeSingle();
    const n = error ? undefined : (data as { score_shift?: number } | null)?.score_shift;
    return typeof n === 'number' ? n : undefined;
  } catch {
    return undefined;
  }
}

/** The number a reader draws the score with: as given by who opened it, else read. `scored`: the song has a digital score. */
export function useScoreShift(songId: string | null | undefined, given: number | undefined, scored: boolean): number | undefined {
  const [read, setRead] = React.useState<{ songId: string; n: number | undefined } | null>(null);
  const ask = given === undefined && scored ? songId : null;
  React.useEffect(() => {
    if (!ask) return;
    let live = true;
    void readScoreShift(ask).then((n) => live && setRead({ songId: ask, n }));
    return () => {
      live = false;
    };
  }, [ask]);
  return given ?? (read && read.songId === songId ? read.n : undefined);
}
