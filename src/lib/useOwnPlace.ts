/**
 * In no band: where the app opens. Somebody with songs or dates of their own, who chose "No band
 * yet", or whose only band has just gone has a Home of their own; only a true newcomer is asked
 * "How do you start?". Until the server has answered, neither page shows.
 */
import React from 'react';
import { choseOwnPlace, getOwnThings } from './services/ownThings';
import { isOfflineError } from './offline/networkErrors';

/** The band just left, and whether songs of their own stayed. */
export interface LeftBand {
  band: string;
  songs: boolean;
}

export type OwnPlace = 'asking' | 'own' | 'none' | 'unread';

interface Input {
  userId: string | undefined;
  /** The list of bands as the server gave it; null while it isn't known (loading, or not read). */
  bands: readonly { name?: string | null }[] | null;
  /** The profile here already says "no band yet". */
  solo: boolean;
  /** "No band yet" is on the profile now: read it again. */
  onKept?: () => Promise<void> | void;
}

export function useOwnPlace({ userId, bands, solo, onKept }: Input): { place: OwnPlace; left: LeftBand | null; askAgain: () => Promise<void> } {
  const [answer, setAnswer] = React.useState<{ userId: string; place: 'own' | 'none' | 'unread'; left: LeftBand | null } | null>(null);
  // The band they were in, in this run: when the list empties, it was the last one.
  const was = React.useRef<{ userId: string; band: string } | null>(null);
  const kept = React.useRef(onKept);
  kept.current = onKept;
  const none = !!userId && !!bands && bands.length === 0;
  const wasIn = was.current?.userId === userId ? was.current : null;
  const mine = none && answer?.userId === userId ? answer : null;
  const asks = none && !mine && (!solo || !!wasIn);

  const run = React.useRef(0);
  const ask = React.useCallback(async (id: string) => {
    const mineRun = ++run.current;
    const left = was.current?.userId === id ? was.current.band : null;
    const { data, error } = await getOwnThings(id);
    if (mineRun !== run.current) return;
    const own = left !== null || !!data?.songs || !!data?.dates || !!data?.solo;
    // No signal is not "nothing of theirs"; a server that can't say it never stops somebody new.
    const place = own ? 'own' : error && isOfflineError(error) ? 'unread' : 'none';
    setAnswer({ userId: id, place, left: left === null ? null : { band: left, songs: !!data?.songs } });
    if (own) await (data?.solo ? Promise.resolve() : choseOwnPlace(id)).then(() => kept.current?.()).catch(() => undefined);
  }, []);

  const inBand = bands?.length ? bands[0].name ?? '' : null;
  React.useEffect(() => {
    if (!userId || inBand === null) return;
    was.current = { userId, band: inBand };
    run.current += 1;
    setAnswer(null);
  }, [userId, inBand]);
  React.useEffect(() => {
    if (asks && userId) void ask(userId);
  }, [asks, userId, ask]);

  const askAgain = React.useCallback(async () => {
    if (userId) await ask(userId);
  }, [userId, ask]);
  return { place: mine?.place ?? (asks ? 'asking' : none && solo ? 'own' : 'none'), left: mine?.left ?? null, askAgain };
}
