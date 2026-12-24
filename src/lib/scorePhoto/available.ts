/**
 * May this band read scores from photos? Each page costs money, so the server
 * decides, per band (migration 130: `band_features`, with `platform_switches`
 * over it; docs/flags.md). The functions of 322 refuse by the same rows; this
 * is only for the button. Unlike `useBandFlag` an old answer never counts: no
 * answer now, or no signal, means no button.
 */
import { useEffect, useState } from 'react';
import { parseFlagSnapshot, resolveFlag } from '@/lib/flags';
import { useOnline } from '@/lib/offline/useOnline';
import { supabase } from '@/lib/supabase';

async function ask(bandId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('bw_band_features', { p_band_id: bandId });
    const said = error ? null : parseFlagSnapshot(data);
    return !!said && resolveFlag('score_photo', said);
  } catch {
    return false;
  }
}

/** Asked again each time the screen that shows the button opens, for another band, and back online. */
export function useScorePhotoOn(bandId: string | null | undefined): boolean {
  const online = useOnline();
  const [allowed, setAllowed] = useState<string | null>(null);
  useEffect(() => {
    setAllowed(null);
    if (!bandId || !online) return;
    let live = true;
    void ask(bandId).then((yes) => {
      if (live && yes) setAllowed(bandId);
    });
    return () => {
      live = false;
    };
  }, [bandId, online]);
  return online && !!bandId && allowed === bandId;
}
