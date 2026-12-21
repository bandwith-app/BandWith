import { useCallback, useEffect, useMemo, useState } from 'react';
import { useT } from '@/lib/i18n';
import { starterStage, type LineupPlayer, type StageData } from '@/lib/stagePlot';
import { bandRiderFromGig, hasBandRider, type BandRider } from '@/lib/bandRider';
import { getBandStage, getBandTerms, saveBandStage, saveBandTerms } from '@/lib/services/bandStage';
import { defaultStageSize, type StageUnits } from '@/lib/stageUnits';
import type { EventStageState } from './useEventStage';

/**
 * The band rider for its own screen (plan R6): loaded, edited with the same
 * editors as a gig's stage (`state`), plus its hospitality & notes. Until
 * the band saves one, admins see a suggestion made from the band's members.
 */
export function useBandRider({ bandId, lineup, units = 'metric' }: { bandId?: string | null; lineup: LineupPlayer[]; units?: StageUnits }) {
  const t = useT();
  const [rider, setRider] = useState<BandRider | null>(null);
  const [terms, setTerms] = useState('');
  const [loading, setLoading] = useState(true);
  const [available, setAvailable] = useState(true);
  // The database has monitor mixes (209): an empty list can be shown and saved.
  const [mixes, setMixes] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!bandId) return;
    let cancelled = false;
    setLoading(true);
    // This screen is for admins: the hospitality & notes are theirs to read.
    Promise.all([getBandStage(bandId), getBandTerms(bandId)])
      .then(([r, text]) => {
        if (cancelled) return;
        setRider(r.data);
        setTerms(text.data);
        setAvailable(r.available);
        setMixes(r.mixes);
        setError(r.error ? t('Could not load the rider & stage.') : null);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError(t('Could not load the rider & stage.'));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bandId, t]);

  const write = useCallback(
    async (next: BandRider): Promise<boolean> => {
      if (!bandId) return false;
      setError(null);
      const prev = rider;
      setRider(next);
      const { error: err } = await saveBandStage(bandId, next);
      if (err) {
        setRider(prev);
        console.warn('[band rider] save:', err);
        setError(`${t('Could not save the changes.')} ${t('Check your connection and try again.')}`);
        return false;
      }
      return true;
    },
    [bandId, rider, t],
  );

  const saved = !!rider;
  const lineupKey = lineup.map((p) => `${p.name}:${p.instrument ?? ''}`).join('|');
  const suggestion = useMemo(
    () => (!saved && !loading && lineup.length > 0 ? { ...starterStage(lineup, t, defaultStageSize(units)), ...(mixes ? { monitorMixes: [] } : {}) } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [saved, loading, lineupKey, units, t, mixes],
  );
  const stage: StageData | null = rider?.stage ?? suggestion;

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
    reload: () => {},
    createRider: async () => false,
    shareRiderLink: async () => 'failed' as const,
    shareRiderPdf: async () => {},
    riderNotMarked: false,
    markRiderSent: async () => true,
  };

  /** Hospitality & notes: saved apart from the stage (band_stage_terms, admins only). */
  const saveTerms = useCallback(
    async (text: string): Promise<boolean> => {
      if (!bandId) return false;
      setError(null);
      const { error: err } = await saveBandTerms(bandId, text);
      if (err) {
        console.warn('[band rider] terms:', err);
        setError(`${t('Could not save the changes.')} ${t('Check your connection and try again.')}`);
        return false;
      }
      setTerms(text.trim());
      return true;
    },
    [bandId, t],
  );

  return { state, rider, terms, saveTerms, loading, available, ready: hasBandRider(rider) };
}
