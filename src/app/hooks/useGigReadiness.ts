import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { inPlay } from '@/lib/setMarks';
import { supabase } from '@/lib/supabase';
import { hasSomethingToRead } from '@/lib/songFormat';
import { useEventTasks } from '@/lib/services/eventTasks';
import { computeReadiness, riderReadinessInput, stageChangedAfterAgreed, type Readiness, type ReadinessInput } from '@/lib/readiness';
import { getEventRider, getEventStage } from '@/lib/services/eventStage';
import { eventContractState } from '@/lib/services/contracts';
import { listCovers } from '@/lib/services/deputies';
import { withCovers, type Cover } from '@/lib/covers';
import { useSongScores } from '@/lib/score/store';
import { startSafetyNetPoll } from '@/lib/safetyNetPoll';
import { useEventLiveRefresh } from '@/app/components/event/useEventLiveRefresh';

/** A gig row as Home has it (database columns). */
export interface ReadinessGig {
  eventId: string;
  /** Band gigs have a rider (personal gigs don't). */
  band_id?: string | null;
  start_time?: string | null;
  venue_name?: string | null;
  venue_city?: string | null;
  setlist_id?: string | null;
  deposit_amount?: number | string | null;
  deposit_paid?: boolean | null;
  /** Checks this gig goes without (307). */
  not_needed?: string[] | null;
}

export interface GigReadinessState {
  /** Null until everything is loaded, so the count never jumps. */
  readiness: Readiness | null;
  /** A check could not be read (offline, server error): what is shown may not be all of it. */
  failed: boolean;
  /** Who plays for whom, read now; null: not read, the lineup's own say so. */
  covers: readonly Cover[] | null;
  reread: () => void;
}

/**
 * Show readiness of one gig for Home, from the same checks as the gig screen.
 * Loads the setlist size and the to-dos; the lineup comes from the caller.
 * `live` (Home's right side, always on screen): read again as the lineup, the
 * setlist or the to-dos change, and now and then for the rest.
 */
export function useGigReadinessState(
  gig: ReadinessGig | null,
  lineup: ReadinessInput['lineup'] | undefined,
  isAdmin: boolean,
  live = false,
): GigReadinessState {
  const eventId = gig?.eventId ?? null;
  const setlistId = gig?.setlist_id ?? null;
  const { tasks, loading: tasksLoading, error: tasksUnread, savedAt: tasksFrom, reload: rereadTasks } = useEventTasks(eventId);
  // An older copy can't say that all is done.
  const tasksError = tasksUnread || !!tasksFrom;
  // Read again: what is known stays on screen until the new answer.
  const [docsTurn, setDocsTurn] = useState(0);
  const [songsTurn, setSongsTurn] = useState(0);
  const [coveredTurn, setCoveredTurn] = useState(0);
  const [failed, setFailed] = useState({ docs: false, songs: false, covered: false });
  const mark = useCallback((key: 'docs' | 'songs' | 'covered', v: boolean) => setFailed((f) => (f[key] === v ? f : { ...f, [key]: v })), []);
  const [songs, setSongs] = useState<{ setlistId: string | null; count: number; covered: number; bare: string[] } | null>(null);
  const bandId = gig?.band_id ?? null;
  // A song with nothing but its digital score is covered too.
  const scores = useSongScores(bandId, useMemo(() => songs?.bare ?? [], [songs]));
  // Rider (members may read it) and, for admins, the contract.
  const [docs, setDocs] = useState<{ eventId: string; rider: ReadinessInput['rider']; contract: ReadinessInput['contract'] } | null>(null);

  useEffect(() => {
    if (!eventId) return;
    let cancelled = false;
    setDocs((d) => (d?.eventId === eventId ? d : null));
    (async () => {
      const [r, c] = await Promise.all([
        bandId ? getEventRider(eventId) : Promise.resolve(null),
        bandId && isAdmin ? eventContractState(eventId) : Promise.resolve(null),
      ]);
      // 259: with a rider, the stage says whether the venue's agreement still
      // holds. No rider, nothing to check. A failed read leaves the rider
      // unknown rather than "agreed".
      const s = r?.data ? await getEventStage(eventId) : null;
      if (cancelled) return;
      const stage = s?.data;
      const changed = !!stage && stageChangedAfterAgreed({ saved: stage.saved, agreedResetAt: stage.agreedResetAt, venueAgreed: stage.data.venueAgreed }, r?.data ?? null);
      const riderFailed = !!r?.error || !!s?.error;
      mark('docs', riderFailed || !!c?.error);
      // A second read that fails leaves what the first one said.
      setDocs((d) => ({
        eventId,
        rider: r && !riderFailed ? riderReadinessInput(r.data, changed) : r ? d?.rider : undefined,
        contract: c && !c.error ? c.data : c ? d?.contract : undefined,
      }));
    })().catch(() => {
      if (cancelled) return;
      mark('docs', true);
      setDocs((d) => d ?? { eventId, rider: undefined, contract: undefined });
    });
    return () => {
      cancelled = true;
    };
  }, [eventId, bandId, isAdmin, docsTurn, mark]);

  // Admins: a declined member counts as an empty place unless a deputy is free.
  const someoneDeclined = isAdmin && !!lineup?.some((m) => (m.status || '').toLowerCase() === 'declined');
  const [covered, setCovered] = useState<{ eventId: string; list: Cover[] | null } | null>(null);
  useEffect(() => {
    if (!eventId || !someoneDeclined) {
      mark('covered', false);
      return;
    }
    let cancelled = false;
    setCovered((c) => (c?.eventId === eventId ? c : null));
    void listCovers(eventId).then((list) => list, () => null).then((list) => {
      if (cancelled) return;
      mark('covered', !list);
      setCovered((c) => (list ? { eventId, list } : c ?? { eventId, list: null }));
    });
    return () => {
      cancelled = true;
    };
  }, [eventId, someoneDeclined, coveredTurn, mark]);

  useEffect(() => {
    if (!setlistId) {
      setSongs({ setlistId: null, count: 0, covered: 0, bare: [] });
      mark('songs', false);
      return;
    }
    let cancelled = false;
    setSongs((s) => (s?.setlistId === setlistId ? s : null));
    supabase
      .from('setlist_songs')
      .select('*, song:songs(lyrics, chord_chart, chart_url)')
      .eq('setlist_id', setlistId)
      .then(({ data, error }) => {
        if (cancelled) return;
        // On an error the count stays unknown: no readiness rather than a wrong one.
        // The Spares aren't counted (366).
        const rows = inPlay((data ?? []) as unknown as { spare?: boolean | null; song_id?: string | null; song?: { lyrics?: string | null; chord_chart?: unknown; chart_url?: string | null } | null }[]);
        mark('songs', !!error);
        const bare = rows.filter((r) => !hasSomethingToRead({ lyrics: r.song?.lyrics, chart: r.song?.chord_chart, score: r.song?.chart_url }));
        setSongs((s) => (error ? s : { setlistId, count: rows.length, covered: rows.length - bare.length, bare: bare.flatMap((r) => r.song_id ?? []) }));
      });
    return () => {
      cancelled = true;
    };
  }, [setlistId, songsTurn, mark]);

  const reread = useCallback(() => {
    setDocsTurn((n) => n + 1);
    setSongsTurn((n) => n + 1);
    setCoveredTurn((n) => n + 1);
    void rereadTasks();
  }, [rereadTasks]);
  useEventLiveRefresh({
    eventId: eventId ?? undefined,
    setlistId: setlistId ?? undefined,
    disabled: !live,
    onMembers: () => setCoveredTurn((n) => n + 1),
    onTasks: () => void rereadTasks(),
    onSetlist: () => setSongsTurn((n) => n + 1),
  });
  // The rider, the contract and a sub's yes have no live channel here.
  useEffect(() => (live && eventId ? startSafetyNetPoll(reread) : undefined), [live, eventId, reread]);

  const readiness = useMemo(() => {
    if (!gig || !lineup || tasksLoading || !songs || songs.setlistId !== setlistId || !docs || docs.eventId !== gig.eventId) return null;
    if (someoneDeclined && covered?.eventId !== gig.eventId) return null;
    return computeReadiness({
      timeSet: !!gig.start_time,
      venueSet: !!(gig.venue_name || gig.venue_city),
      lineup: someoneDeclined && covered?.list ? withCovers(lineup, covered.list) : lineup,
      setlistSongs: songs.count,
      lyricsCovered: songs.covered + songs.bare.filter((id) => scores.has(id)).length,
      rider: docs.rider,
      contract: docs.contract,
      tasks,
      deposit: isAdmin ? { amount: Number(gig.deposit_amount) || 0, paid: !!gig.deposit_paid } : undefined,
      notNeeded: gig.not_needed,
    });
  }, [gig, lineup, tasksLoading, songs, scores, setlistId, tasks, isAdmin, docs, someoneDeclined, covered]);

  // While something is read again, the last answer for this gig stays.
  const last = useRef<{ eventId: string; readiness: Readiness } | null>(null);
  if (readiness && eventId) last.current = { eventId, readiness };
  return {
    readiness: readiness ?? (live && eventId && lineup && last.current?.eventId === eventId ? last.current.readiness : null),
    failed: failed.docs || failed.songs || failed.covered || !!tasksError,
    covers: covered && covered.eventId === eventId ? covered.list : null,
    reread,
  };
}

/** The same, for a card that says it once. */
export const useGigReadiness = (...args: [ReadinessGig | null, ReadinessInput['lineup'] | undefined, boolean]): Readiness | null =>
  useGigReadinessState(...args).readiness;
