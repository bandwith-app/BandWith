import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LineupPlayer } from '@/lib/stagePlot';
import { partsOf, type Part } from '@/lib/plugIn';
import { askPlugIn, getBandPlugs, NO_PLUGS, savePick, withPlugs, type BandPlugs, type PickResult } from '@/lib/services/plugIns';

/** What the band's members said about how they plug in. Null: not read (yet). */
export function useBandPlugs(bandId: string | null | undefined, enabled = true) {
  const [state, setState] = useState<{ bandId: string; data: BandPlugs } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!bandId || !enabled) return;
    let gone = false;
    setFailed(false);
    getBandPlugs(bandId)
      .then(({ data, error }) => {
        if (gone) return;
        if (error) setFailed(true);
        else setState({ bandId, data });
      })
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
    };
  }, [bandId, enabled, attempt]);
  const data = state && state.bandId === bandId ? state.data : null;
  const change = useCallback((fn: (d: BandPlugs) => BandPlugs) => setState((s) => (s ? { ...s, data: fn(s.data) } : s)), []);
  return { data, failed, change, reload: useCallback(() => setAttempt((n) => n + 1), []) };
}

export interface PlugIns {
  /** The lineup with everyone's picks: what a list is made from. */
  lineup: LineupPlayer[];
  parts: Part[];
  asked: ReadonlySet<string>;
  available: boolean;
  loading: boolean;
  failed: boolean;
  reload: () => void;
  /** Shown at once, taken back if it doesn't save. */
  pick: (part: Part, picks: string[]) => Promise<PickResult['result']>;
  ask: (userId: string) => Promise<'ok' | 'recent' | 'failed'>;
}

/** How everyone plugs in, for the page that shows and changes it. `onStage`: the band rider's list changed with a pick. */
export function usePlugIns({ bandId, lineup, userId, onStage }: { bandId: string; lineup: LineupPlayer[]; userId?: string; onStage?: (stage: NonNullable<Extract<PickResult, { result: 'ok' }>['stage']>) => void }): PlugIns {
  const { data, failed, change, reload } = useBandPlugs(bandId);
  const full = useMemo(() => withPlugs(lineup, (data ?? NO_PLUGS).plugs), [lineup, data]);
  const parts = useMemo(() => partsOf(full), [full]);
  // One pick at a time reaches the server, each over the one before.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef(full);
  latest.current = full;
  const pick = useCallback(
    (part: Part, picks: string[]) => {
      const own = part.userId === userId;
      const before = latest.current;
      const old = before.find((p) => p.id === part.userId)?.plugs;
      const put = (plugs: LineupPlayer['plugs']) => change((d) => ({ ...d, plugs: new Map(d.plugs).set(part.userId!, plugs ?? {}) }));
      put({ ...old, [part.key]: { picks, by: own ? 'self' : 'admin' } });
      const job = queue.current.then(async () => {
        const res = await savePick(bandId, before, part, picks, own).catch((): PickResult => ({ result: 'failed' }));
        if (res.result === 'ok') {
          if (res.stage) onStage?.(res.stage);
        } else {
          put(old);
          // They answered meanwhile: theirs shows.
          if (res.result === 'theirs') reload();
        }
        return res.result;
      });
      queue.current = job;
      return job;
    },
    [bandId, userId, change, onStage, reload],
  );
  const ask = useCallback(
    async (whose: string) => {
      const res = await askPlugIn(bandId, whose);
      if (res !== 'failed') change((d) => ({ ...d, asked: new Set(d.asked).add(whose) }));
      return res;
    },
    [bandId, change],
  );
  return { lineup: full, parts, asked: (data ?? NO_PLUGS).asked, available: !!data?.available, loading: !data && !failed, failed, reload, pick, ask };
}
