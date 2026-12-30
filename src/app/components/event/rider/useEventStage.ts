import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReload } from '../useReload';
import { changeCopy, keptRead } from '@/lib/offline/keptCopy';
import { useCopyAsShown } from '@/lib/offline/useCopyAsShown';
import { useBackOnline } from '@/app/hooks/useBackOnline';
import { stageSavedByHand } from '@/lib/unsavedEventParts';
import { getLocale, useT } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { getBandPlugs, NO_PLUGS, withPlugs, type BandPlugs } from '@/lib/services/plugIns';
import { starterStage, isStageEmpty, type LineupPlayer, type StageData } from '@/lib/stagePlot';
import { bandRiderFromGig, gigFromBandRider, hasBandRider, riderChanges, type BandRider, type RiderSection } from '@/lib/bandRider';
import { getBandStage, getBandTerms, saveBandStage } from '@/lib/services/bandStage';
import { getEventRider, getEventStage, newRiderVersion, riderShareLink, saveEventStageChecked, type EventRider } from '@/lib/services/eventStage';
import { buildContractPdfReady, contractFileName, createContract, fetchBandName, standardTerms, markRiderSent, listContracts, type Contract } from '@/lib/services/contracts';
import { shareFile, shareLink } from '@/lib/nativeFiles';
import { docLanguageFor } from '@/lib/i18n/docLanguage';
import { fetchBandPlan } from '@/lib/usePlan';
import { bandWithFooter } from '@/lib/planText';
import { defaultStageSize, type StageUnits } from '@/lib/stageUnits';
import type { ShowTimes } from '@/lib/showSchedule';
import { stageChangedAfterAgreed } from '@/lib/readiness';
import { isKeepable, sendOrKeep, waitingAction } from '@/lib/offline/keptActions';
import type { KeptStage } from '@/lib/offline/keptActionReplay';
import { subscribeToSyncQueue } from '@/lib/offline/syncQueue';
import { deviceAccount } from '@/lib/deviceAccount';
import { readRefusedLiveOps, refusedId, removeRefusedLiveOp } from '@/lib/liveOutbox';
import { asKept, mergeMine, mineFields, sameSection, STAGE_FIELDS, type StageField } from '@/lib/stageMerge';

export { mergeMine, mineFields, samePlots, sameSection, STAGE_FIELDS, type StageField } from '@/lib/stageMerge';

/** Stages of this gig saved with no signal and refused since (another admin's came first): to be decided here. */
const refusedStages = (eventId: string) =>
  readRefusedLiveOps(deviceAccount()).filter((op) => op.kind === 'action' && op.what === 'stage' && op.eventId === eventId);

interface Options {
  eventId?: string;
  /** The gig's own creation time: a stage saved at that very moment is the band rider's copy. */
  eventCreatedAt?: string | null;
  bandId?: string | null;
  eventTitle: string;
  eventDate?: string;
  venueName?: string;
  /** The gig's lineup, for the suggested plot and inputs. */
  lineup: LineupPlayer[];
  isAdmin: boolean;
  /** Personal gigs, quotes, rehearsals: nothing to load. */
  disabled?: boolean;
  /** The band's stage units (stageUnitsFor): feet and 20 A for US bands. */
  units?: StageUnits;
  /** The gig's load-in, soundcheck and show times, printed on the tech pack (plan R3). */
  times?: ShowTimes;
  /** Only looked at (a list's preview): nothing is written, a refused save isn't tried again from here. */
  preview?: boolean;
}

/**
 * Another admin (or the venue's answer) changed the stage after this screen
 * loaded it (case 260): nothing of `mine` was written. `byName` is who, when
 * known; `by` null is the venue's answer (no account); `byMe` is this user on
 * another screen.
 */
export interface StageConflict {
  by: string | null;
  byName: string | null;
  /** When theirs was saved, if the server says. */
  at?: string | null;
  byMe: boolean;
  /** The stage my editor opened with, to say what each side changed. */
  from?: StageData | null;
  /** What this screen tried to save. */
  mine: StageData;
  /** What is stored now. */
  theirs: StageData;
  /** The sections I changed since my screen loaded (Use mine writes only these). Absent: all. */
  mineChanged?: StageField[];
}

/** The band rider next to a gig's own stage (plan R6); admins only. */
export interface GigBandRider {
  /** False on a database without migration 208: nothing is shown. */
  available: boolean;
  /** The band has a rider with something in it. */
  exists: boolean;
  /** What this gig's saved stage changes ("2 differences from the band rider"). */
  changes: RiderSection[];
  /** "Save this gig's rider as the band rider". */
  saveFromGig: () => Promise<boolean>;
}

/**
 * The band's rider, for the admins' suggestion on a gig with nothing saved
 * yet, with its admin-only hospitality & notes. Null until loaded, and for
 * members (who never ask for either here).
 */
function useBandRiderOf(bandId: string | null | undefined, enabled: boolean) {
  const [state, setState] = useState<{ bandId: string; rider: BandRider | null; terms: string; available: boolean; plugs: BandPlugs['plugs'] } | null>(null);
  useEffect(() => {
    if (!bandId || !enabled) {
      setState(null);
      return;
    }
    let cancelled = false;
    Promise.all([getBandStage(bandId), getBandTerms(bandId), getBandPlugs(bandId).catch(() => ({ data: NO_PLUGS }))])
      .then(([r, terms, plugs]) => {
        if (!cancelled) setState({ bandId, rider: r.data ? { ...r.data, terms: terms.data } : null, terms: terms.data, available: r.available && !r.error, plugs: plugs.data.plugs });
      })
      .catch(() => {
        if (!cancelled) setState({ bandId, rider: null, terms: '', available: false, plugs: NO_PLUGS.plugs });
      });
    return () => {
      cancelled = true;
    };
  }, [bandId, enabled]);
  const current = state && state.bandId === bandId ? state : null;
  const set = useCallback((rider: BandRider) => setState((s) => (s ? { ...s, rider } : s)), []);
  return { rider: current?.rider ?? null, terms: current?.terms ?? '', available: !!current?.available, loaded: !!current, plugs: current?.plugs ?? NO_PLUGS.plugs, set };
}

/**
 * Where a gig's stage starts before anyone saves one. The band rider fits a
 * band lineup; a solo gig (one musician or none named) starts from that
 * musician's own setup instead of the full band's plot and inputs (owner,
 * Dec 15: a 1-musician gig showed "Full band · 13 ch · 6 players").
 */
export function stageStart(
  bandRider: BandRider | null | undefined,
  lineup: LineupPlayer[],
  t: (s: string, v?: Record<string, string | number>) => string,
  units: StageUnits,
): { stage: StageData | null; from: 'band' | 'lineup' } {
  if (hasBandRider(bandRider) && lineup.length > 1) return { stage: gigFromBandRider(bandRider.stage), from: 'band' };
  return { stage: lineup.length > 0 ? starterStage(lineup, t, defaultStageSize(units), bandRider?.stage.monitorMixes) : null, from: 'lineup' };
}

/**
 * Rider & stage of a gig: the saved stage (or, for admins, a suggestion made
 * from the lineup until they save it), the linked rider and the actions on
 * them. `available` is false on databases without migrations 092 / 093.
 */
export function useEventStage({ eventId, bandId, eventTitle, eventDate, venueName, lineup, eventCreatedAt, isAdmin, disabled, units = 'metric', times, preview = false }: Options): EventStageShape {
  const t = useT();
  const [readStage, setStage] = useState<StageData | null>(null);
  const [savedThere, setSaved] = useState(false);
  /** Saved with no signal: on this device until it is sent, and what the page shows. */
  const [kept, setKept] = useState<KeptStage | null>(null);
  const keptRef = useRef<KeptStage | null>(null);
  keptRef.current = kept;
  const stage = kept ? kept.next : readStage;
  // Only the doors, the curfew or who to call: the gig has no stage of its own yet, and the suggestion stays.
  // No plot at all: never laid out (the doors or the curfew made the row, even if taken off again).
  const onlyDay = !!stage && (stage.plots?.length === 0 || Object.keys(stage.showInfo ?? {}).length > 0) && isStageEmpty(stage) && !stage.venueAgreed && !stage.monitorMixes?.length;
  const saved = (savedThere || !!kept) && !onlyDay;
  // The server's "changed after the venue agreed" mark (300).
  const [agreedResetAt, setAgreedResetAt] = useState<string | null>(null);
  const [conflict, setConflict] = useState<(StageConflict & { revision: number | null; from: StageData | null; firstSave: boolean; agreedResetAt: string | null; refused?: string }) | null>(null);
  // What the next save goes over, current even between two saves of one tap
  // (Save, then + New layout): the stored revision, and the stage my edits
  // started from. While a conflict waits, that stays the stage from before
  // it, so a second try still knows which sections are mine (260).
  const known = useRef<{ saved: boolean; revision: number | null; base: StageData | null }>({
    saved: false,
    revision: null,
    base: null,
  });
  const [available, setAvailable] = useState(true);
  const [rider, setRider] = useState<EventRider | null>(null);
  // When the stage was last saved, and whether anyone changed it since it was made (300 counts the changes).
  const [touched, setTouched] = useState<{ at: string | null; changed: boolean }>({ at: null, changed: false });
  // What was read: until then (or with no signal) nobody knows what this gig has.
  const [stageRead, setStageRead] = useState(false);
  const [riderRead, setRiderRead] = useState(false);
  // The first read is over, well or badly.
  const [settled, setSettled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { key: reloadKey, reload, ended } = useReload();
  /** Set below: a stage refused meanwhile is asked for once this one is read. */
  const askAgain = useRef<(() => void) | null>(null);
  const band = useBandRiderOf(bandId, isAdmin && !disabled);
  /** Shown from the copy kept on this device, read then (no signal). */
  const [fromDevice, setFromDevice] = useState<number | null>(null);
  const [unread, setUnread] = useState(false);
  useBackOnline(reload, !!eventId && !disabled && (fromDevice !== null || unread));
  /** The event read at least once: a later read that fails leaves what is on the page. */
  const readFor = useRef<string | null>(null);
  /** The gig whose stage, and rider, the server has given here: a copy never takes their place. */
  const stageFor = useRef<string | null>(null);
  const riderFor = useRef<string | null>(null);
  // Made, sent, or a new version from here. (The stage's copy: saveEventStageChecked.)
  useCopyAsShown(`rider:${eventId}`, bandId, rider, { fresh: () => riderFor.current === eventId });

  useEffect(() => {
    if (!eventId || !bandId || disabled) {
      setStage(null);
      setRider(null);
      readFor.current = null;
      ended(false);
      return;
    }
    let cancelled = false;
    let read = false;
    setLoading(true);
    (async () => {
      const [s, r] = await Promise.all([
        keptRead(`stage:${eventId}`, bandId, () => getEventStage(eventId), () => stageFor.current === eventId),
        keptRead(`rider:${eventId}`, bandId, () => getEventRider(eventId), () => riderFor.current === eventId),
      ]);
      if (cancelled) return;
      if (!s.error && !s.savedAt) stageFor.current = eventId;
      if (!r.error && !r.savedAt) riderFor.current = eventId;
      setFromDevice(s.savedAt || r.savedAt ? Math.min(s.savedAt ?? Infinity, r.savedAt ?? Infinity) : null);
      setUnread(!!s.error || !!r.error);
      const again = readFor.current === eventId;
      readFor.current = eventId;
      if (s.error) console.warn('[rider] load:', s.error);
      if (!s.error || !again) {
        setError(s.error ? t('Could not load the rider & stage.') : null);
        setAvailable(s.data !== null || !!s.error);
        setStage(s.data?.data ?? null);
        setSaved(!!s.data?.saved);
        setTouched({ at: s.data?.updatedAt ?? null, changed: (s.data?.revision ?? 0) > 0 });
        setStageRead(!s.error);
        known.current = { saved: !!s.data?.saved, revision: s.data?.revision ?? null, base: s.data?.saved ? s.data.data : null };
        setAgreedResetAt(s.data?.agreedResetAt ?? null);
      }
      if (!r.error || !again) {
        setRiderRead(!r.error);
        setRider(r.data);
      }
      setSettled(true);
      setLoading(false);
      if (!s.error && !s.savedAt) askAgain.current?.();
      // A copy from the device is no fresh read: whoever asked for one isn't told it came.
      read = !s.error && !r.error && !s.savedAt && !r.savedAt;
    })()
      .catch((e) => {
        if (cancelled) return;
        console.warn('[rider] load:', e);
        if (readFor.current !== eventId) setError(t('Could not load the rider & stage.'));
        setSettled(true);
        setLoading(false);
      })
      .then(() => {
        if (!cancelled) ended(read);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId, bandId, disabled, reloadKey, t, ended]);

  // Nothing saved yet: admins start from the band rider when the band has
  // one (plan R6), else from the lineup. Shown as a suggestion until saved.
  const lineupKey = lineup.map((p) => `${p.id ?? ''}:${p.name}:${p.instrument ?? ''}`).join('|');
  const fromBand = hasBandRider(band.rider) && lineup.length > 1;
  // The database has monitor mixes (209): the suggestion starts with an empty list, so they can be added.
  const hasMixes = stage?.monitorMixes !== undefined;
  const suggestion = useMemo(() => {
    if (!isAdmin || saved) return null;
    const start = stageStart(band.rider, withPlugs(lineup, band.plugs), t, units);
    if (!start.stage) return null;
    return { ...start.stage, ...(hasMixes && !start.stage.monitorMixes ? { monitorMixes: [] } : {}), ...(onlyDay && stage?.showInfo ? { showInfo: stage.showInfo } : {}) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, saved, lineupKey, units, t, band.rider, band.plugs, hasMixes, onlyDay, stage?.showInfo]);
  // The band rider's copy is made with the gig (208), so it has the gig's own time; a stage made or
  // changed for this gig was saved later (its revision starts at 0 too, 300).
  const changedHere = saved && (touched.changed || !touched.at || !eventCreatedAt || Date.parse(touched.at) !== Date.parse(eventCreatedAt));
  const shown: StageData | null = saved ? stage : stage && !isStageEmpty(stage) ? stage : suggestion ?? stage;
  const isSuggestion = !saved && !!suggestion && shown === suggestion;
  // A first save starts from what the screen showed (the suggestion): only
  // what I changed on it counts as mine if another admin saved first (260).
  const shownRef = useRef<StageData | null>(null);
  shownRef.current = shown;
  const suggestionFrom: 'band' | 'lineup' = fromBand ? 'band' : 'lineup';

  const changes = useMemo(
    () => (saved && stage && hasBandRider(band.rider) ? riderChanges(band.rider.stage, stage) : []),
    [saved, stage, band.rider],
  );
  // The doors and the curfew alone don't make the copy this gig's own.
  const day = stage?.showInfo;
  const onlyTimes = !!stage && !!(day?.doors || day?.curfew) && !day.contactName && !day.contactPhone && hasBandRider(band.rider) && changes.length === 0;
  const edited = changedHere && !onlyTimes;
  const setBandRider = band.set;
  const bandTerms = band.terms;
  const saveFromGig = useCallback(async (): Promise<boolean> => {
    if (!bandId || !shown) return false;
    setError(null);
    const next = bandRiderFromGig(shown, bandTerms);
    const { error: err } = await saveBandStage(bandId, next);
    if (err) {
      console.warn('[rider] band rider:', err);
      setError(`${t('Could not save the changes.')} ${t('Check your connection and try again.')}`);
      return false;
    }
    setBandRider(next);
    return true;
  }, [bandId, shown, bandTerms, setBandRider, t]);
  const bandRider: GigBandRider | undefined = useMemo(
    () => (isAdmin && band.loaded ? { available: band.available, exists: fromBand, changes, saveFromGig } : undefined),
    [isAdmin, band.loaded, band.available, fromBand, changes, saveFromGig],
  );

  // Saved, or met another admin's: this screen knows the stage now, whatever the first read did.
  const ownStage = useCallback(() => {
    setSaved(true);
    setStageRead(true);
    setTouched((v) => ({ ...v, changed: true }));
  }, []);
  /**
   * Saves the stage over the revision this screen loaded (case 260). The
   * screen keeps showing what is stored until the save went through, so a
   * failed save never puts an editor's fields back (case 257). Another
   * change meanwhile writes nothing and opens `conflict`.
   */
  const write = useCallback(
    async (next: StageData, expected: number | null, from: StageData | null, /** The one in "Not saved" this is about. */ refused?: string, /** "Use mine": decided. */ settled = false): Promise<boolean> => {
      if (!eventId || !bandId) return false;
      setError(null);
      // "The venue agreed" goes with the save only when this screen changed it: a
      // stale tick never turns the agreement back on (259).
      const agreedTouched = !from || from.venueAgreed !== next.venueAgreed;
      // Out of "Not saved": decided, or all of it is in what is saved now. Anything else still waits for an answer.
      const forget = () => {
        const me = deviceAccount();
        if (!me) return;
        for (const op of refusedStages(eventId)) {
          const was = op.kind === 'action' ? (op.mutation.payload as KeptStage) : null;
          const inIt = !!was?.from && mineFields(asKept(was.from), asKept(was.next), asKept(next))?.length === 0;
          if ((settled && refusedId(op) === refused) || inIt || (was && STAGE_FIELDS.every((f) => sameSection(f, asKept(was.next)[f], asKept(next)[f])))) removeRefusedLiveOp(me, refusedId(op));
        }
      };
      const waits = await waitingAction('save_stage', { eventId });
      const payload: KeptStage = waits
        ? { ...waits, next, mine: [...(waits.mine ?? []).slice(-4), waits.next] }
        : { eventId, bandId, title: eventTitle, next, expected, from };
      const out = await sendOrKeep('save_stage', payload, async () => {
        const answer = await saveEventStageChecked(eventId, bandId, next, expected, agreedTouched);
        if (answer.status === 'failed' && isKeepable(answer.error)) throw answer.error;
        return answer;
      }, undefined, { landed: (answer) => answer.status === 'saved' }).catch((e: unknown) => ({ sent: { status: 'failed' as const, error: e } }));
      if ('kept' in out) {
        setKept(payload);
        setConflict(null);
        forget();
        stageSavedByHand(eventId);
        return true;
      }
      const res = out.sent;
      if (res.status === 'saved') forget();
      if (res.status === 'saved') {
        // The server decides "venue agreed": a change after the agreement turns it off (300).
        const stored = res.venueAgreed !== undefined ? { ...next, venueAgreed: res.venueAgreed } : next;
        known.current = { saved: true, revision: res.revision, base: stored };
        setStage(stored);
        ownStage();
        if (res.agreedResetAt !== undefined) setAgreedResetAt(res.agreedResetAt);
        setConflict(null);
        // The wizard's stage waiting for Try again is not to be written over it (79).
        stageSavedByHand(eventId);
        return true;
      }
      if (res.status === 'conflict') {
        // Compared as stored, or my own dragged item would read as a change.
        const mine = asKept(next);
        const theirs = asKept(res.theirs);
        const mineChanged = mineFields(from && asKept(from), mine, theirs);
        // A first save: no stored stage behind this screen (not a demo row without a revision).
        const firstSave = expected === null && !known.current.saved;
        // Nothing of mine is missing from the stored stage (my save landed and
        // its reply was lost): that is the stage now, with nothing to ask. On a
        // first save an untouched suggestion changes nothing either, but is only
        // saved if theirs is the same stage.
        if (mineChanged && mineChanged.length === 0 && (!firstSave || STAGE_FIELDS.every((f) => sameSection(f, mine[f], theirs[f])))) {
          known.current = { saved: true, revision: res.revision, base: res.theirs };
          setStage(res.theirs);
          ownStage();
          setAgreedResetAt(res.agreedResetAt);
          setConflict(null);
          forget();
          stageSavedByHand(eventId);
          return true;
        }
        // The screen shows what is stored now; mine waits in the question.
        // Who I am, only when it matters: my own change on another screen.
        let me: string | null = null;
        try {
          me = (await supabase.auth.getUser()).data.user?.id ?? null;
        } catch {
          me = null;
        }
        setStage(res.theirs);
        ownStage();
        setAgreedResetAt(res.agreedResetAt);
        setConflict({
          by: res.by,
          byName: res.byName,
          at: res.at,
          byMe: !!res.by && res.by === me,
          mine: next,
          theirs: res.theirs,
          mineChanged,
          revision: res.revision,
          from,
          firstSave,
          agreedResetAt: res.agreedResetAt,
          refused,
        });
        return false;
      }
      console.warn('[rider] save:', res.error);
      setError(`${t('Could not save the changes.')} ${t('Check your connection and try again.')}`);
      return false;
    },
    [eventId, bandId, eventTitle, ownStage, t],
  );

  // Saved with no signal, now or before the app was closed; read again once it is sent (or refused).
  useEffect(() => {
    if (!eventId || disabled) {
      setKept(null);
      return;
    }
    let alive = true;
    const off = subscribeToSyncQueue(() => {
      void waitingAction('save_stage', { eventId }).then((now) => {
        if (!alive) return;
        const before = keptRef.current;
        if (now) return setKept(now);
        if (!before) return;
        setStage(before.next);
        setSaved(true);
        setKept(null);
        reload();
      });
    });
    return () => {
      alive = false;
      off();
    };
  }, [eventId, disabled, reload]);
  // Refused because another admin's came first: asked here, once the stage as it is now is read. Once per opening.
  const asked = useRef<string | null>(null);
  askAgain.current = () => {
    const op = eventId && isAdmin && !preview ? refusedStages(eventId)[0] : undefined;
    if (!op || op.kind !== 'action' || op.reason !== 'changed' || keptRef.current || asked.current === refusedId(op)) return;
    asked.current = refusedId(op);
    const { next, expected, from } = op.mutation.payload as KeptStage;
    void write(next, expected, from, refusedId(op));
  };

  /**
   * `from`: the stage the editor opened with (default: the one last stored, or
   * the suggestion on screen). Only what differs from it is mine if another
   * change came first; the revision stays the one stored, so a try again
   * after a conflict still asks.
   */
  const save = useCallback((next: StageData, from?: StageData | null, expected?: number | null) => {
    const k = known.current;
    const start = from !== undefined ? from : k.saved ? k.base : shownRef.current;
    return write(next, expected !== undefined ? expected : k.saved ? k.revision : null, start ?? null);
  }, [write]);
  /**
   * The doors and the curfew, from the gig's own times (not from the Rider & stage page): only
   * those two are written, over the stage as it is now. A suggestion is not saved with them.
   */
  const saveVenueTimes = useCallback(async (times: { doors?: string; curfew?: string }): Promise<boolean> => {
    if (!eventId) return false;
    if (!keptRef.current) {
      const now = await getEventStage(eventId).catch(() => null);
      if (now && !now.error && now.data) known.current = { saved: now.data.saved, revision: now.data.revision ?? null, base: now.data.data };
    }
    const k = known.current;
    const from = keptRef.current?.next ?? k.base ?? readStage;
    if (!from) return false;
    // Only the times named here: the other one may have been written by somebody else since.
    const showInfo = { ...from.showInfo };
    for (const key of ['doors', 'curfew'] as const) {
      const time = times[key];
      if (time) showInfo[key] = time;
      else if (time !== undefined) delete showInfo[key];
    }
    return write({ ...from, showInfo }, k.saved ? k.revision : null, from);
  }, [eventId, readStage, write]);
  /** The revision last stored (an editor remembers it when it opens). */
  const storedRevision = useCallback(() => (known.current.saved ? known.current.revision : null), []);

  /** Case 260: "Use mine" writes what I changed over their stage; "Use theirs" drops my edit. */
  const resolveConflict = useCallback(
    async (choice: 'mine' | 'theirs'): Promise<boolean> => {
      const c = conflict;
      if (!c) return false;
      if (choice === 'theirs') {
        // Their stage is the one on screen now: the next save goes over it.
        known.current = { saved: true, revision: c.revision, base: c.theirs };
        const me = deviceAccount();
        if (me && eventId) refusedStages(eventId).filter((op) => refusedId(op) === c.refused).forEach((op) => removeRefusedLiveOp(me, refusedId(op)));
        setConflict(null);
        return true;
      }
      return write(mergeMine(c.from, c.mine, c.theirs, c.firstSave), c.revision, c.theirs, c.refused, true);
    },
    [conflict, eventId, write],
  );
  /**
   * The X of the question: decide later. The editor stays open with my text;
   * the next try still asks, and counts as mine only what changed since the
   * editor opened (`mineFields`): their changes stay theirs.
   */
  const closeConflict = useCallback(() => setConflict(null), []);
  /** The stage as the server stored it last (a save may have changed "venue agreed"). */
  const stored = useCallback(() => keptRef.current?.next ?? known.current.base, []);

  /** Admins: a rider document linked to this gig (Contracts & docs). */
  const makeRider = useCallback(async (): Promise<EventRider | null | false> => {
    if (!eventId || !bandId) return false;
    setError(null);
    const { error: err } = await createContract({
      bandId,
      type: 'rider',
      title: t('Technical rider · {event}', { event: eventTitle }),
      clientName: venueName || eventTitle,
      eventName: eventTitle,
      eventDate,
      // The band's own hospitality & notes when its rider has them (plan R6).
      content: bandTerms || standardTerms('rider', getLocale(), units),
      eventId,
    });
    if (err) {
      setError(err.message);
      return false;
    }
    const r = await getEventRider(eventId);
    setRider(r.data);
    setRiderRead(!r.error);
    return r.data;
  }, [eventId, bandId, eventTitle, eventDate, venueName, units, bandTerms, t]);
  const createRider = useCallback(async () => (await makeRider()) !== false, [makeRider]);

  // 12-20 #140: the link or the PDF went out but the rider is still a draft
  // (marking it failed): said on the page, with "Mark as sent".
  const [riderNotMarked, setRiderNotMarked] = useState(false);
  /** Admins: a rider still in draft is marked sent once the link or the PDF has gone out. True when it is marked. */
  const markSent = useCallback(async (which: EventRider | null = rider): Promise<boolean> => {
    if (!which || which.sentAt) return true;
    const { data, error: upErr } = await markRiderSent(which.id);
    if (upErr || !data) {
      console.warn('[rider] not marked as sent:', upErr);
      setRiderNotMarked(true);
      return false;
    }
    setRiderNotMarked(false);
    setRider({ ...which, status: data.status, sentAt: data.sent_at ?? null, viewedAt: data.viewed_at ?? null });
    // The venue was quicker: what they said is read too.
    if (data.status !== 'sent' && eventId) {
      const again = await getEventRider(eventId);
      if (again.data) setRider(again.data);
    }
    return true;
  }, [rider, eventId]);

  /**
   * Admins: share the venue's web link. A stage still only suggested (from
   * the band rider or the lineup) is saved first, so the venue's page shows
   * the plot and inputs seen here, never an empty page (case 258); one that
   * could not be saved is not shared.
   */
  const shareRiderLink = useCallback(async (which: EventRider | null = rider): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> => {
    if (!which) return 'failed';
    setError(null);
    if (keptRef.current) {
      setError(t('Your stage changes haven’t been sent yet. Share the rider once you’re back online.'));
      return 'failed';
    }
    if (!saved && shown && !isStageEmpty(shown)) {
      if (!(await save(shown))) return 'failed';
      if (await waitingAction('save_stage', { eventId })) {
        setError(t('Your stage changes haven’t been sent yet. Share the rider once you’re back online.'));
        return 'failed';
      }
    }
    const { data: url, error: err } = await riderShareLink(which.id);
    if (err || !url) {
      console.warn('[rider] link:', err);
      setError(t('Could not create the link.'));
      return 'failed';
    }
    try {
      const res = await shareLink(url, {
        title: which.title,
        text: t('Technical rider for {event}: stage plot, input list and who brings what.', { event: eventTitle }),
        dialogTitle: t('Share rider link'),
      });
      if (res !== 'cancelled') await markSent(which);
      return res;
    } catch (e: any) {
      console.warn('[rider] share link:', e);
      setError(t('Could not share the link.'));
      return 'failed';
    }
  }, [rider, saved, shown, save, eventId, eventTitle, markSent, t]);

  /**
   * Case 259: the stage changed after the venue agreed. The next rider
   * version goes to the venue, who reads and answers the stage as it is now.
   */
  const sendNewVersion = useCallback(async (): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> => {
    if (!rider) return 'failed';
    setError(null);
    const { data: next, error: err } = await newRiderVersion(rider);
    if (err || !next) {
      console.warn('[rider] new version:', err);
      setError(`${t('Could not save the changes.')} ${t('Check your connection and try again.')}`);
      // The rider may have moved on elsewhere: read it again for the next try.
      if (eventId) {
        const again = await getEventRider(eventId);
        if (again.data) setRider(again.data);
      }
      return 'failed';
    }
    setRider(next);
    void changeCopy<{ id: string }[]>('contracts', bandId, (list) => list.map((c) => (c.id === next.id ? { ...c, version: next.version, status: next.status, sent_at: null, viewed_at: null } : c)));
    // The server took its mark away with the new version (300).
    setAgreedResetAt(null);
    return shareRiderLink(next);
  }, [rider, eventId, bandId, shareRiderLink, t]);

  /**
   * Rider PDF with the stage, for the share sheet, in the venue's language
   * (like the other client documents). Members get it without client
   * details. Shared by an admin (not just downloaded), it counts as sent.
   */
  const shareRiderPdf = useCallback(async (): Promise<void> => {
    if (!bandId) return;
    setError(null);
    // "Requirements & notes": what the venue's link holds, the rider's own text, else the band's. Only admins read it
    // (075): a member's PDF goes without, and the card says so.
    let content: string | undefined;
    if (isAdmin) {
      const linked = rider ?? (riderRead || !eventId ? null : (await getEventRider(eventId)).data);
      if (linked) {
        const list = await keptRead('contracts', bandId, () => listContracts(bandId)).catch(() => null);
        const own = list?.data?.find((c) => c.id === linked.id);
        // Never a PDF that silently lacks them.
        if (!own) return setError(`${t('Could not create the PDF.')} ${t('Check your connection and try again.')}`);
        content = own.content ?? undefined;
      } else content = bandTerms || undefined;
    }
    const doc: Contract = {
      id: rider?.id || 'stage',
      band_id: bandId,
      event_id: eventId,
      title: rider?.title || t('Technical rider · {event}', { event: eventTitle }),
      type: 'rider',
      status: rider?.status || 'draft',
      event_name: eventTitle,
      event_date: eventDate || null,
      client_name: venueName || null,
      version: rider?.version,
      content,
      created_at: new Date().toISOString(),
    };
    try {
      const bandName = await fetchBandName(bandId);
      // The rider made here is filed under the venue (createRider), so its language is remembered there.
      const bandWith = bandWithFooter(bandId ? await fetchBandPlan(bandId).catch(() => null) : null);
      const lang = docLanguageFor(venueName || eventTitle);
      const blob = await buildContractPdfReady(doc, { bandName, lang, stage: shown, stageUnits: units, bandWith, times });
      const res = await shareFile(blob, contractFileName(doc), { title: doc.title, dialogTitle: t('Share rider PDF') });
      if (res === 'shared' && isAdmin) await markSent(rider);
    } catch (e: any) {
      console.warn('[rider] PDF:', e);
      setError(t('Could not create the PDF.'));
    }
  }, [bandId, eventId, eventTitle, eventDate, venueName, isAdmin, rider, riderRead, bandTerms, shown, units, times, markSent, t]);

  // Case 259: changed after the venue agreed, and nobody has answered since.
  const changedAfterAgreed = stageChangedAfterAgreed({ saved, agreedResetAt, venueAgreed: stage?.venueAgreed }, rider);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plugged = useMemo(() => withPlugs(lineup, band.plugs), [lineupKey, band.plugs]);

  return {
    units,
    available,
    loading,
    error,
    lineup: plugged,
    stage: shown,
    saved,
    edited,
    stageRead,
    riderRead,
    /** Shown from the copy kept on this device, read then (no signal). */
    savedAt: fromDevice,
    waiting: !!kept,
    settled,
    isSuggestion,
    suggestionFrom,
    bandRider,
    rider,
    save,
    reload,
    createRider,
    shareRiderLink: () => shareRiderLink(),
    shareRiderPdf,
    riderNotMarked,
    markRiderSent: () => markSent(),
    changedAfterAgreed,
    sendNewVersion: rider ? sendNewVersion : undefined,
    conflict,
    resolveConflict,
    closeConflict,
    stored,
    storedRevision,
    saveVenueTimes,
  };
}

/** What the Rider & stage page reads; the band rider and the composer leave the gig-only parts out. */
export interface EventStageShape {
  units: StageUnits;
  available: boolean;
  loading: boolean;
  error: string | null;
  lineup: LineupPlayer[];
  stage: StageData | null;
  saved: boolean;
  /** This gig's own stage, not just the band rider's copy. True too when it can't be told. */
  edited?: boolean;
  /** The stage, and the rider, were read: false while loading and when it failed. */
  stageRead?: boolean;
  riderRead?: boolean;
  savedAt?: number | null;
  /** Saved with no signal: on this device until it is sent. */
  waiting?: boolean;
  /** The first read is over, well or badly. */
  settled?: boolean;
  isSuggestion: boolean;
  suggestionFrom: 'band' | 'lineup';
  bandRider: GigBandRider | undefined;
  rider: EventRider | null;
  /** `from`: the stage the editor opened with; `expected`: the revision it was stored at. */
  save: (next: StageData, from?: StageData | null, expected?: number | null) => Promise<boolean>;
  /** Ends when it is read again. */
  reload: () => void | Promise<unknown>;
  createRider: () => Promise<boolean>;
  shareRiderLink: () => Promise<'shared' | 'copied' | 'cancelled' | 'failed'>;
  shareRiderPdf: () => Promise<void>;
  /** 12-20 #140: the link or the PDF went out but the rider is still a draft (marking it failed). */
  riderNotMarked: boolean;
  /** Marks the rider as sent. True when it is. */
  markRiderSent: () => Promise<boolean>;
  /** Case 259: the stage changed after the venue agreed (server mark, 300) and nobody answered since. */
  changedAfterAgreed?: boolean;
  /** Case 259: the rider's next version, shared with the venue. */
  sendNewVersion?: () => Promise<'shared' | 'copied' | 'cancelled' | 'failed'>;
  /** Case 260: another change came first; nothing of mine was written. */
  conflict?: StageConflict | null;
  resolveConflict?: (choice: 'mine' | 'theirs') => Promise<boolean>;
  closeConflict?: () => void;
  /** The stage as last stored by the server, current between two saves of one tap. */
  stored?: () => StageData | null;
  storedRevision?: () => number | null;
  /** The gig's times pencil: the doors and the curfew alone. */
  saveVenueTimes?: (times: { doors?: string; curfew?: string }) => Promise<boolean>;
}

export type EventStageState = EventStageShape;

/**
 * Rider & stage while a gig is being created (iPad composer, Figma iPad · 04
 * "New gig": Setlist · Rider & stage · Tasks). Nothing exists in the database
 * yet, so edits stay here and are saved with the gig (persistComposerStage).
 * `riderWanted`: also create the rider document when the gig is created.
 */
export function useDraftStage({
  lineup,
  isAdmin,
  units = 'metric',
  bandId,
  initial,
}: {
  lineup: LineupPlayer[];
  isAdmin: boolean;
  units?: StageUnits;
  bandId?: string | null;
  /** From a gig draft (Dec 20 feedback 97): the rider & stage as they were left. */
  initial?: { stage?: StageData | null; riderWanted?: boolean } | null;
}) {
  const t = useT();
  const [stage, setStage] = useState<StageData | null>(() => initial?.stage ?? null);
  const [riderWanted, setRiderWanted] = useState(() => !!initial?.riderWanted);
  // The new gig will start from the band rider (the database copies it, 208):
  // show that, not a plot from the lineup the gig would not get.
  const band = useBandRiderOf(bandId, isAdmin);
  const lineupKey = lineup.map((p) => `${p.id ?? ''}:${p.name}:${p.instrument ?? ''}`).join('|');
  const start = useMemo(
    () => (isAdmin ? stageStart(band.rider, withPlugs(lineup, band.plugs), t, units) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isAdmin, lineupKey, units, t, band.rider, band.plugs],
  );
  const suggestion = stage ? null : (start?.stage ?? null);
  // A solo gig of a band with a rider: the database copies the band rider
  // into every new gig (208), so the solo setup is saved over it.
  const soloSetup = start?.from === 'lineup' && hasBandRider(band.rider) ? start.stage : null;
  const shown = stage ?? suggestion;
  const state: EventStageState = {
    units,
    available: true,
    loading: false,
    error: null,
    lineup,
    stage: shown,
    saved: !!stage,
    isSuggestion: !stage && !!suggestion,
    suggestionFrom: (stage ? null : start?.from) ?? (hasBandRider(band.rider) && lineup.length > 1 ? 'band' : 'lineup'),
    bandRider: undefined,
    rider: null,
    save: async (next: StageData) => {
      setStage(next);
      return true;
    },
    reload: () => Promise.resolve(),
    createRider: async () => {
      setRiderWanted((w) => !w);
      return true;
    },
    shareRiderLink: async () => 'failed' as const,
    shareRiderPdf: async () => {},
    riderNotMarked: false,
    markRiderSent: async () => true,
  };
  /** What to save with the gig: the edited stage, the suggestion when a rider is wanted, or a solo gig's own setup. */
  const pending: StageData | null = stage ?? (riderWanted ? suggestion : soloSetup);
  return { state, riderWanted, pending, soloSetup, edited: !!stage };
}
