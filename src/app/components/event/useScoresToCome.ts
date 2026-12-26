import { useEffect, useState } from 'react';
import { isOwnFile, type LiveSong } from '@/lib/livePack';
import { scoresToCome } from '@/lib/pages/store';

type Size = Awaited<ReturnType<typeof scoresToCome>>;
const NOTHING: Size = { bytes: 0, unknown: 0 };

/** What the scores of these songs not on this device yet weigh (null: being asked). */
export function useScoresToCome(userId: string | undefined, songs: readonly LiveSong[] | undefined, on: boolean): Size | null {
  const key = (on && userId && songs?.flatMap((s) => (s.songId && s.score && isOwnFile(s.score) ? [`${s.songId} ${s.score}`] : [])).join('\n')) || '';
  const [size, setSize] = useState<{ key: string; size: Size } | null>(null);
  useEffect(() => {
    if (!key || !userId) return;
    let live = true;
    const charts = key.split('\n').map((k) => ({ songId: k.slice(0, k.indexOf(' ')), chart: k.slice(k.indexOf(' ') + 1) }));
    void scoresToCome(userId, charts)
      .catch(() => ({ bytes: 0, unknown: charts.length }))
      .then((s) => live && setSize({ key, size: s }));
    return () => {
      live = false;
    };
  }, [key, userId]);
  return !key ? NOTHING : size?.key === key ? size.size : null;
}
