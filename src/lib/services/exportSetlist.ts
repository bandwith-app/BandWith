import { fetchBandPlan } from '@/lib/usePlan';
import { madeWithMark } from '@/lib/planText';
import { playedKeyOf, setShift } from '@/lib/songPage/setKeys';
import { t } from '@/lib/i18n';

/** A song as a setlist plays it, for the PDF. */
export interface ExportSetlistSong {
  title: string;
  artist?: string | null;
  /** The song's own key. */
  own?: string | null;
  /** The key this setlist plays it in; empty: its own. */
  inSet?: string | null;
  bpm?: number | null;
  durationSeconds?: number | null;
  setNumber: number;
  /** Its set's name, and whether it is one of the Spares (366). */
  setName?: string;
  spare?: boolean;
}

/**
 * "Export setlist as PDF", from Setlists and from a gig: the same file (share sheet on phones,
 * download on the web). Drawn here, so it works with no signal. Throws when it can't.
 */
export async function exportSetlistPdf(opts: {
  name: string;
  bandId?: string | null;
  bandName?: string | null;
  /** Under the name: the gig and its date. */
  subtitle?: string;
  songs: ExportSetlistSong[];
}): Promise<void> {
  const [{ generateSetlistPdf }, { shareFile }] = await Promise.all([import('./setlistPdf'), import('@/lib/nativeFiles')]);
  const { name, bandId, bandName, subtitle } = opts;
  const plan = bandId ? await fetchBandPlan(String(bandId)).catch(() => null) : null;
  const { blob, fileName } = generateSetlistPdf({
    name,
    bandName,
    subtitle,
    madeWith: madeWithMark(plan),
    songs: opts.songs.map(({ own, inSet, ...song }) => {
      const moved = own ? setShift(inSet, own) : 0;
      return { ...song, ...(moved ? { key: playedKeyOf(inSet, own!), moved } : { key: own }) };
    }),
  });
  await shareFile(blob, fileName, { title: t('{name} · setlist', { name }), dialogTitle: t('Export setlist') });
}
