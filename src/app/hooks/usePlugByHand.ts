import { useEffect, useState } from 'react';
import { getBandStage } from '@/lib/services/bandStage';
import { writtenByHand } from '@/lib/plugIn';

/** For each band that asks how I plug in: was its list saved before the choices? Not there: not read (yet). */
export function usePlugByHand(bandIds: string[]): Record<string, boolean> {
  const [found, setFound] = useState<Record<string, boolean>>({});
  const key = [...new Set(bandIds)].sort().join();
  useEffect(() => {
    let gone = false;
    for (const id of key ? key.split(',') : []) {
      void getBandStage(id)
        .then((r) => {
          if (gone || r.error) return;
          setFound((f) => ({ ...f, [id]: !!r.data?.stage && writtenByHand(r.data.stage.inputs) }));
        })
        .catch(() => {});
    }
    return () => {
      gone = true;
    };
  }, [key]);
  return found;
}
