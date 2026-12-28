import React from 'react';
import { asSongChart, type SongChart } from '@/lib/ireal';
import { supabase } from '@/lib/supabase';
import type { SongNow } from './move';

interface Opened {
  songId?: string;
  songKey?: string | null;
  chart?: SongChart | null;
  lyrics?: string;
}

/**
 * The song as the reader measures its digital score against (move.ts): what it was opened with, and read from the
 * server when it was opened without its key or chart. `scored`: the song has a digital score.
 */
export function useSongNow(doc: Opened | null | undefined, scored: boolean): SongNow {
  const [read, setRead] = React.useState<{ songId: string; song: SongNow } | null>(null);
  const ask = scored && doc && (doc.chart === undefined || doc.songKey === undefined) ? doc.songId : undefined;
  React.useEffect(() => {
    if (!ask) return;
    let live = true;
    void (async () => {
      try {
        const { data, error } = await supabase.from('songs').select('key, chord_chart, lyrics').eq('id', ask).maybeSingle();
        const row = data as { key?: string | null; chord_chart?: unknown; lyrics?: string | null } | null;
        if (live && !error && row) setRead({ songId: ask, song: { key: row.key, chart: asSongChart(row.chord_chart), lyrics: row.lyrics } });
      } catch {
        /* no signal: what it was opened with */
      }
    })();
    return () => {
      live = false;
    };
  }, [ask]);
  return ask && read?.songId === ask ? read.song : { key: doc?.songKey, chart: doc?.chart, lyrics: doc?.lyrics };
}
