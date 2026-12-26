import { useMemo } from 'react';
import { useBand } from '@/lib/BandContext';
import { isRealBand } from '@/lib/bandFeatures';
import { bandMarks, type BandMark } from '@/lib/bandColor';

/** My bands' marks, for where bands are mixed; none with one band, there is nothing to tell apart. */
export function useBandMarks(): Record<string, BandMark> {
  const { bands } = useBand();
  return useMemo(() => bandMarks((bands ?? []).filter(isRealBand)), [bands]);
}
