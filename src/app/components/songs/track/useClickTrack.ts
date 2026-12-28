/** Whether the app makes the click of a track here: with the band's plan or, for a song of mine, with any band I run. */
import React from 'react';
import { useOptionalBand } from '@/lib/BandContext';
import { isRealBand } from '@/lib/bandFeatures';
import { clickTrackIn } from '@/lib/plans';
import { fetchBandPlan, knownPlan, usePlan } from '@/lib/usePlan';

const NONE: string[] = [];

export function useClickTrack(bandId: string | null | undefined): boolean {
  const its = clickTrackIn(usePlan(bandId));
  const bands = useOptionalBand()?.bands;
  const real = !!bandId && !!bands?.some((b) => b.id === bandId && isRealBand(b));
  // My songs are nobody's band: they have no plan of their own.
  const run = its || real || !bands ? NONE : bands.filter((b) => isRealBand(b) && b.user_role === 'admin').map((b) => b.id);
  const asked = run.join();
  const paidIn = (ids: string[]) => ids.some((id) => knownPlan(id) && clickTrackIn(knownPlan(id)));
  const [elsewhere, setElsewhere] = React.useState(() => paidIn(run));
  React.useEffect(() => {
    const ids = asked ? asked.split(',') : NONE;
    setElsewhere(paidIn(ids));
    if (!ids.length) return;
    let live = true;
    void Promise.all(ids.map((id) => fetchBandPlan(id))).then((plans) => live && setElsewhere(plans.some((p) => p && clickTrackIn(p))));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `asked` says which bands
  }, [asked]);
  return its || elsewhere;
}
