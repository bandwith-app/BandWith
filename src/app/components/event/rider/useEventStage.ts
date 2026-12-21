import { useCallback, useEffect, useMemo, useState } from 'react';
import { getLocale, useT } from '@/lib/i18n';
import { starterStage, isStageEmpty, type LineupPlayer, type StageData } from '@/lib/stagePlot';
import { bandRiderFromGig, gigFromBandRider, hasBandRider, riderChanges, type BandRider, type RiderSection } from '@/lib/bandRider';
import { getBandStage, getBandTerms, saveBandStage } from '@/lib/services/bandStage';
import { getEventRider, getEventStage, riderShareLink, saveEventStage, type EventRider } from '@/lib/services/eventStage';
import { buildContractPdfReady, contractFileName, createContract, fetchBandName, standardTerms, updateContract, type Contract } from '@/lib/services/contracts';
import { shareFile, shareLink } from '@/lib/nativeFiles';
import { docLanguageFor } from '@/lib/i18n/docLanguage';
import { fetchBandPlan } from '@/lib/usePlan';
import { bandWithFooter } from '@/lib/planText';
import { defaultStageSize, type StageUnits } from '@/lib/stageUnits';
import type { ShowTimes } from '@/lib/showSchedule';

interface Options {
  eventId?: string;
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
}

/** The band rider next to a gig's own stage (plan R6); admins only. */
export interface GigBandRider {
  /** False on a database without migration 208: nothing is shown. */
  available: boolean;
  /** The band has a rider with something in it. */
  exists: boolean;
  /** What this gig's saved stage changes ("2 changes for this gig"). */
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
  const [state, setState] = useState<{ bandId: string; rider: BandRider | null; terms: string; available: boolean } | null>(null);
  useEffect(() => {
    if (!bandId || !enabled) {
      setState(null);
      return;
    }
    let cancelled = false;
    Promise.all([getBandStage(bandId), getBandTerms(bandId)])
      .then(([r, terms]) => {
        if (!cancelled) setState({ bandId, rider: r.data ? { ...r.data, terms: terms.data } : null, terms: terms.data, available: r.available && !r.error });
      })
      .catch(() => {
        if (!cancelled) setState({ bandId, rider: null, terms: '', available: false });
      });
    return () => {
      cancelled = true;
    };
  }, [bandId, enabled]);
  const current = state && state.bandId === bandId ? state : null;
  const set = useCallback((rider: BandRider) => setState((s) => (s ? { ...s, rider } : s)), []);
  return { rider: current?.rider ?? null, terms: current?.terms ?? '', available: !!current?.available, loaded: !!current, set };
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
  return { stage: lineup.length > 0 ? starterStage(lineup, t, defaultStageSize(units)) : null, from: 'lineup' };
}

/**
 * Rider & stage of a gig: the saved stage (or, for admins, a suggestion made
 * from the lineup until they save it), the linked rider and the actions on
 * them. `available` is false on databases without migrations 092 / 093.
 */
export function useEventStage({ eventId, bandId, eventTitle, eventDate, venueName, lineup, isAdmin, disabled, units = 'metric', times }: Options) {
  const t = useT();
  const [stage, setStage] = useState<StageData | null>(null);
  const [saved, setSaved] = useState(false);
  const [available, setAvailable] = useState(true);
  const [rider, setRider] = useState<EventRider | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);
  const band = useBandRiderOf(bandId, isAdmin && !disabled);

  useEffect(() => {
    if (!eventId || !bandId || disabled) {
      setStage(null);
      setRider(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    (async () => {
      const [s, r] = await Promise.all([getEventStage(eventId), getEventRider(eventId)]);
      if (cancelled) return;
      if (s.error) {
        console.warn('[rider] load:', s.error);
        setError(t('Could not load the rider & stage.'));
      } else setError(null);
      setAvailable(s.data !== null || !!s.error);
      setStage(s.data?.data ?? null);
      setSaved(!!s.data?.saved);
      setRider(r.data);
      setLoading(false);
    })().catch((e) => {
      if (cancelled) return;
      console.warn('[rider] load:', e);
      setError(t('Could not load the rider & stage.'));
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [eventId, bandId, disabled, reloadKey, t]);

  // Nothing saved yet: admins start from the band rider when the band has
  // one (plan R6), else from the lineup. Shown as a suggestion until saved.
  const lineupKey = lineup.map((p) => `${p.name}:${p.instrument ?? ''}`).join('|');
  const fromBand = hasBandRider(band.rider) && lineup.length > 1;
  // The database has monitor mixes (209): the suggestion starts with an empty list, so they can be added.
  const hasMixes = stage?.monitorMixes !== undefined;
  const suggestion = useMemo(() => {
    if (!isAdmin || saved) return null;
    const start = stageStart(band.rider, lineup, t, units);
    if (!start.stage) return null;
    return { ...start.stage, ...(hasMixes && !start.stage.monitorMixes ? { monitorMixes: [] } : {}) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, saved, lineupKey, units, t, band.rider, hasMixes]);
  const shown: StageData | null = saved ? stage : stage && !isStageEmpty(stage) ? stage : suggestion ?? stage;
  const isSuggestion = !saved && !!suggestion && shown === suggestion;
  const suggestionFrom: 'band' | 'lineup' = fromBand ? 'band' : 'lineup';

  const changes = useMemo(
    () => (saved && stage && hasBandRider(band.rider) ? riderChanges(band.rider.stage, stage) : []),
    [saved, stage, band.rider],
  );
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

  const save = useCallback(
    async (next: StageData): Promise<boolean> => {
      if (!eventId || !bandId) return false;
      setError(null);
      const prev = { stage, saved };
      setStage(next);
      setSaved(true);
      const { error: err } = await saveEventStage(eventId, bandId, next);
      if (err) {
        setStage(prev.stage);
        setSaved(prev.saved);
        console.warn('[rider] save:', err);
        setError(`${t('Could not save the changes.')} ${t('Check your connection and try again.')}`);
        return false;
      }
      return true;
    },
    [eventId, bandId, stage, saved],
  );

  /** Admins: a rider document linked to this gig (Contracts & docs). */
  const createRider = useCallback(async (): Promise<boolean> => {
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
    return true;
  }, [eventId, bandId, eventTitle, eventDate, venueName, units, bandTerms, t]);

  // 12-20 #140: the link or the PDF went out but the rider is still a draft
  // (marking it failed): said on the page, with "Mark as sent".
  const [riderNotMarked, setRiderNotMarked] = useState(false);
  /** Admins: a rider still in draft is marked sent once the link or the PDF has gone out. True when it is marked. */
  const markSent = useCallback(async (): Promise<boolean> => {
    if (!rider || rider.sentAt) return true;
    const now = new Date().toISOString();
    const status = rider.viewedAt ? 'viewed' : 'sent';
    const { data, error: upErr } = await updateContract(rider.id, { status, sent_at: now });
    if (upErr || !data) {
      console.warn('[rider] not marked as sent:', upErr);
      setRiderNotMarked(true);
      return false;
    }
    setRiderNotMarked(false);
    setRider({ ...rider, sentAt: now, status });
    return true;
  }, [rider]);

  /** Admins: share the venue's web link. */
  const shareRiderLink = useCallback(async (): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> => {
    if (!rider) return 'failed';
    setError(null);
    const { data: url, error: err } = await riderShareLink(rider.id);
    if (err || !url) {
      console.warn('[rider] link:', err);
      setError(t('Could not create the link.'));
      return 'failed';
    }
    try {
      const res = await shareLink(url, {
        title: rider.title,
        text: t('Technical rider for {event}: stage plot, input list and who brings what.', { event: eventTitle }),
        dialogTitle: t('Share rider link'),
      });
      if (res !== 'cancelled') await markSent();
      return res;
    } catch (e: any) {
      console.warn('[rider] share link:', e);
      setError(t('Could not share the link.'));
      return 'failed';
    }
  }, [rider, eventTitle, markSent, t]);

  /**
   * Rider PDF with the stage, for the share sheet, in the venue's language
   * (like the other client documents). Members get it without client
   * details. Shared by an admin (not just downloaded), it counts as sent.
   */
  const shareRiderPdf = useCallback(async (): Promise<void> => {
    if (!bandId) return;
    setError(null);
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
      created_at: new Date().toISOString(),
    };
    try {
      const bandName = await fetchBandName(bandId);
      // The rider made here is filed under the venue (createRider), so its language is remembered there.
      const bandWith = bandWithFooter(bandId ? await fetchBandPlan(bandId).catch(() => null) : null);
      const lang = docLanguageFor(venueName || eventTitle);
      const blob = await buildContractPdfReady(doc, { bandName, lang, stage: shown, stageUnits: units, bandWith, times });
      const res = await shareFile(blob, contractFileName(doc), { title: doc.title, dialogTitle: t('Share rider PDF') });
      if (res === 'shared' && isAdmin) await markSent();
    } catch (e: any) {
      console.warn('[rider] PDF:', e);
      setError(t('Could not create the PDF.'));
    }
  }, [bandId, eventId, eventTitle, eventDate, venueName, isAdmin, rider, shown, units, times, markSent, t]);

  return {
    units,
    available,
    loading,
    error,
    lineup,
    stage: shown,
    saved,
    isSuggestion,
    suggestionFrom,
    bandRider,
    rider,
    save,
    reload,
    createRider,
    shareRiderLink,
    shareRiderPdf,
    riderNotMarked,
    markRiderSent: markSent,
  };
}

export type EventStageState = ReturnType<typeof useEventStage>;

/**
 * Rider & stage while a gig is being created (iPad composer, Figma iPad · 04
 * "New gig": Setlist · Rider & stage · Tasks). Nothing exists in the database
 * yet, so edits stay here and are saved with the gig (persistComposerStage).
 * `riderWanted`: also create the rider document when the gig is created.
 */
export function useDraftStage({ lineup, isAdmin, units = 'metric', bandId }: { lineup: LineupPlayer[]; isAdmin: boolean; units?: StageUnits; bandId?: string | null }) {
  const t = useT();
  const [stage, setStage] = useState<StageData | null>(null);
  const [riderWanted, setRiderWanted] = useState(false);
  // The new gig will start from the band rider (the database copies it, 208):
  // show that, not a plot from the lineup the gig would not get.
  const band = useBandRiderOf(bandId, isAdmin);
  const lineupKey = lineup.map((p) => `${p.name}:${p.instrument ?? ''}`).join('|');
  const start = useMemo(
    () => (!isAdmin || stage ? null : stageStart(band.rider, lineup, t, units)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isAdmin, !!stage, lineupKey, units, t, band.rider],
  );
  const suggestion = start?.stage ?? null;
  // A solo gig of a band with a rider: the database copies the band rider
  // into every new gig (208), so the solo setup is saved over it.
  const soloOverride = !stage && start?.from === 'lineup' && hasBandRider(band.rider) ? suggestion : null;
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
    suggestionFrom: start?.from ?? (hasBandRider(band.rider) && lineup.length > 1 ? 'band' : 'lineup'),
    bandRider: undefined,
    rider: null,
    save: async (next: StageData) => {
      setStage(next);
      return true;
    },
    reload: () => {},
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
  const pending: StageData | null = stage ?? (riderWanted ? suggestion : soloOverride);
  return { state, riderWanted, pending, edited: !!stage };
}
