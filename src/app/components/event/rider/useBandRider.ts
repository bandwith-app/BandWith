import { useCallback, useEffect, useMemo, useState } from 'react';
import { useT } from '@/lib/i18n';
import { personTag } from '@/lib/plugIn';
import { starterStage, type LineupPlayer, type StageData } from '@/lib/stagePlot';
import { bandRiderFromGig, hasBandRider, withStageSize, type BandRider } from '@/lib/bandRider';
import { asKept, mergeMine, sameSection, STAGE_FIELDS } from '@/lib/stageMerge';
import { buildContractPdfReady, contractFileName, type Contract } from '@/lib/services/contracts';
import { docLanguageFor } from '@/lib/i18n/docLanguage';
import { fetchBandPlan } from '@/lib/usePlan';
import { bandWithFooter } from '@/lib/planText';
import { shareFile } from '@/lib/nativeFiles';
import { getBandStage, getBandTerms, saveBandStage, saveBandTerms } from '@/lib/services/bandStage';
import { defaultStageSize, type StageUnits } from '@/lib/stageUnits';
import type { EventStageState } from './useEventStage';

/**
 * The band rider for its own screen (plan R6): loaded, edited with the same
 * editors as a gig's stage (`state`), plus its hospitality & notes. Until
 * the band saves one, admins see a suggestion made from the band's members.
 */
export function useBandRider({ bandId, bandName = '', lineup, units = 'metric' }: { bandId?: string | null; bandName?: string; lineup: LineupPlayer[]; units?: StageUnits }) {
  const t = useT();
  const [rider, setRider] = useState<BandRider | null>(null);
  const [terms, setTerms] = useState('');
  const [available, setAvailable] = useState(true);
  // The database has monitor mixes (209): an empty list can be shown and saved.
  const [mixes, setMixes] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The band whose rider was read, both parts. Until then nothing is suggested,
  // edited or saved: a save replaces what the band has (cross audit 12-22, H2).
  const [loadedBand, setLoadedBand] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const loaded = !!bandId && loadedBand === bandId;
  const loading = !loaded && !failed;

  useEffect(() => {
    setLoadedBand(null);
    setFailed(false);
    setError(null);
    if (!bandId) return;
    let cancelled = false;
    // This screen is for admins: the hospitality & notes are theirs to read.
    Promise.all([getBandStage(bandId), getBandTerms(bandId)])
      .then(([r, text]) => {
        if (cancelled) return;
        const err = r.error ?? text.error;
        if (err) {
          console.warn('[band rider] load:', err);
          setFailed(true);
          return;
        }
        setRider(r.data && { ...r.data, stage: withStageSize(r.data.stage, units) });
        setTerms(text.data);
        setAvailable(r.available);
        setMixes(r.mixes);
        setLoadedBand(bandId);
      })
      .catch((err) => {
        if (cancelled) return;
        console.warn('[band rider] load:', err);
        setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [bandId, attempt, units]);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  const saved = loaded && !!rider;
  const lineupKey = lineup.map((p) => `${personTag(p)}:${p.name}:${p.instrument ?? ''}:${JSON.stringify(p.plugs ?? {})}`).join('|');
  const suggestion = useMemo(
    () => (!saved && loaded && lineup.length > 0 ? { ...starterStage(lineup, t, defaultStageSize(units)), ...(mixes ? { monitorMixes: [] } : {}) } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [saved, loaded, lineupKey, units, t, mixes],
  );
  const write = useCallback(
    async (next: BandRider): Promise<boolean> => {
      if (!bandId || !loaded) return false;
      setError(null);
      const prev = rider;
      setRider(next);
      // A musician's pick (349) or another admin may have written since this screen read it:
      // then only what was changed here goes over theirs.
      let send = next;
      const now = await getBandStage(bandId).catch(() => null);
      const theirs = now?.data?.stage && withStageSize(now.data.stage, units);
      if (theirs && (!prev || STAGE_FIELDS.some((f) => !sameSection(f, asKept(theirs)[f], asKept(prev.stage)[f])))) {
        const from = prev?.stage ?? suggestion;
        send = { ...next, stage: mergeMine(from, next.stage, theirs, !prev) };
        setRider(send);
      }
      const { error: err } = await saveBandStage(bandId, send);
      if (err) {
        setRider(prev);
        console.warn('[band rider] save:', err);
        setError(`${t('Could not save the changes.')} ${t('Check your connection and try again.')}`);
        return false;
      }
      return true;
    },
    [bandId, loaded, rider, suggestion, units, t],
  );

  const stage: StageData | null = saved ? rider!.stage : suggestion;

  const state: EventStageState = {
    units,
    available,
    loading,
    error,
    lineup,
    stage,
    saved,
    isSuggestion: !saved && !!suggestion,
    suggestionFrom: 'lineup',
    bandRider: undefined,
    rider: null,
    save: (next: StageData) => write(bandRiderFromGig(next, terms)),
    reload,
    createRider: async () => false,
    shareRiderLink: async () => 'failed' as const,
    shareRiderPdf: async () => {},
    riderNotMarked: false,
    markRiderSent: async () => true,
  };

  /** Hospitality & notes: saved apart from the stage (band_stage_terms, admins only). False: not saved, and its sheet says so. */
  const saveTerms = useCallback(
    async (text: string): Promise<boolean> => {
      if (!bandId || !loaded) return false;
      const { error: err } = await saveBandTerms(bandId, text);
      if (err) {
        console.warn('[band rider] terms:', err);
        return false;
      }
      setTerms(text.trim());
      return true;
    },
    [bandId, loaded],
  );

  /** The band rider as a PDF, for a venue there is no gig with yet. False: it couldn't be made. */
  const sharePdf = useCallback(async (): Promise<boolean> => {
    if (!bandId || !stage) return false;
    const doc: Contract = { id: 'band-rider', band_id: bandId, event_id: null, title: t('Technical rider · {event}', { event: bandName }), type: 'rider', status: 'draft', content: terms, created_at: new Date().toISOString() };
    try {
      const bandWith = bandWithFooter(await fetchBandPlan(bandId).catch(() => null));
      const blob = await buildContractPdfReady(doc, { bandName, lang: docLanguageFor(bandName), stage, stageUnits: units, bandWith });
      await shareFile(blob, contractFileName(doc), { title: doc.title, dialogTitle: t('Share rider PDF') });
      return true;
    } catch (e) {
      console.warn('[band rider] PDF:', e);
      return false;
    }
  }, [bandId, bandName, stage, terms, units, t]);

  /** Its list changed elsewhere, with somebody's pick: already saved. */
  const took = useCallback((next: StageData) => setRider((r) => (r ? { ...r, stage: next } : r)), []);

  return { state, took, sharePdf, rider: saved ? rider : null, terms, saveTerms, loading, failed, reload, available, ready: saved && hasBandRider(rider) };
}
