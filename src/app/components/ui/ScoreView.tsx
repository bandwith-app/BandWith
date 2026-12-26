import React from 'react';
import { Capacitor } from '@capacitor/core';
import { FileText, Loader2 } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import { useT } from '@/lib/i18n';
import { useOptionalAuth } from '@/lib/AuthContext';
import { resolveSongFileUrl } from '@/lib/services/songFiles';
import { openBandChart, CHART_OFFLINE_MISSING } from '@/lib/bandChartOpen';
import { getIsNetworkOnline } from '@/lib/offline/networkState';
import { useSongPageV2 } from '@/lib/songPageV2';
import { useDrawsPages } from '@/lib/songPage/pagesShown';
import type { SongContent } from '@/lib/songFormat';
import { PagesView } from '@/app/components/pages/PagesView';
import type { FileTrouble } from '@/app/components/pages/usePageFiles';
import { cn } from './utils';

/** What the score file is, from its name: a picture shows as one, anything else as a document. */
export function scoreKind(ref: string): 'image' | 'pdf' {
  const path = ref.split(/[?#]/)[0].toLowerCase();
  return /\.(png|jpe?g|webp|gif|heic)$/.test(path) ? 'image' : 'pdf';
}

/** An older upload is saved as a link to the project's own storage, not as sb://. */
const OWN_STORAGE = [import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_WEB_URL]
  .filter((u): u is string => !!u)
  .map((u) => `${u.trim().replace(/\/+$/, '')}/storage/v1/object/`);

/**
 * A browser on Android (the app's WebView included) can't draw a PDF in a
 * page: there the score opens in the phone's own viewer, one tap away.
 * Everywhere else (the web, iPhone, iPad) it shows in the view itself.
 */
const inlinePdf = () => Capacitor.getPlatform() !== 'android';

/** The score's address to show: a signed link online; offline, the copy kept on this device (the gig's pack, or beside it: a `blob:` to let go after). */
async function scoreUrl(ref: string, userId: string | null | undefined, songId: string | null | undefined): Promise<string | null> {
  if (getIsNetworkOnline()) {
    const url = await resolveSongFileUrl(ref).catch(() => null);
    if (url) return url;
  }
  if (!userId) return null;
  const { bandChartFromPacks } = await import('@/lib/livePackStore');
  const kept = songId && Capacitor.isNativePlatform() ? await bandChartFromPacks(userId, songId, ref).catch(() => null) : null;
  if (!kept?.local) {
    const { keptScore } = await import('@/lib/pages/store');
    const copy = await keptScore(userId, ref).catch(() => null);
    return copy && URL.createObjectURL(copy);
  }
  const { Filesystem } = await import('@capacitor/filesystem');
  const { uri } = await Filesystem.getUri({ path: kept.local.path, directory: kept.local.directory as never });
  return Capacitor.convertFileSrc(uri);
}

export interface ScoreViewProps {
  score: string;
  songId?: string | null;
  title?: string;
  className?: string;
  /** The song's chart and words: the pages move with them. */
  song?: Pick<SongContent, 'chart' | 'lyrics'>;
  /** On the song's own page (PagesView `still`). */
  still?: { onPlace?: () => void };
}

/** The file in the phone's own viewer (or a new tab), and why it didn't open. */
function useOpenScore(score: string, songId: string | null | undefined) {
  const t = useT();
  const userId = useOptionalAuth()?.user?.id ?? null;
  const [problem, setProblem] = React.useState<string | null>(null);
  React.useEffect(() => setProblem(null), [score, songId]);
  const open = async () => {
    setProblem(null);
    const r = songId ? await openBandChart(userId, { id: songId, chart_url: score }) : 'failed';
    if (r === 'offline-missing') setProblem(t(CHART_OFFLINE_MISSING));
    else if (r === 'failed') setProblem(t('Could not open the chart. Try again.'));
  };
  return { open, problem };
}

/** Only the band's own files are drawn in the page: a link to another site opens outside (audit of #725, L2). */
const isOwnFile = (score: string) => score.startsWith('sb://') || OWN_STORAGE.some((base) => score.startsWith(base));

/**
 * The score uploaded to a song (songs.chart_url), as a view next to Lyrics,
 * Lyrics & chords and the Chord chart (case 46): in Practice, Live and the
 * rehearsal page alike (SongBody). Its pages are drawn one under the other
 * (PagesView); a file that can't be is shown by the browser, or opened outside.
 */
export const ScoreView: React.FC<ScoreViewProps> = (p) => {
  const v2 = useSongPageV2();
  const { score } = p;
  const outside = useOpenScore(score, p.songId);
  const [failed, setFailed] = React.useState<{ score: string; why: FileTrouble } | null>(null);
  const why = failed?.score === score ? failed.why : null;
  // Not on this device, and no signal: tried again once there is.
  React.useEffect(() => {
    if (why !== 'missing') return;
    const on = () => setFailed(null);
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, [why]);
  const inPage = v2 && !why && isOwnFile(score);
  useDrawsPages(score, inPage);
  if (!inPage) return <ScoreFile {...p} />;
  return (
    <div data-testid="score-view" className={cn('w-full pt-4', p.className)}>
      <PagesView score={score} songId={p.songId} title={p.title} song={p.song} still={p.still} outside={scoreKind(score) === 'pdf' ? outside : undefined} onFail={(w) => setFailed({ score, why: w })} />
    </div>
  );
};

const ScoreFile: React.FC<ScoreViewProps> = ({ score, songId, title, className }) => {
  const t = useT();
  const userId = useOptionalAuth()?.user?.id ?? null;
  const [state, setState] = React.useState<{ ref: string; url: string | null } | null>(null);
  const { open, problem } = useOpenScore(score, songId);
  React.useEffect(() => {
    let live = true;
    let mine: string | null = null;
    const letGo = () => mine?.startsWith('blob:') && URL.revokeObjectURL(mine);
    void scoreUrl(score, userId, songId).then((url) => {
      mine = url;
      if (live) setState({ ref: score, url });
      else letGo();
    });
    return () => {
      live = false;
      letGo();
    };
  }, [score, userId, songId]);
  const kind = scoreKind(score);
  const ownFile = isOwnFile(score);
  const url = state?.ref === score ? state.url : undefined;
  useDrawsPages(score, url !== null && (kind === 'image' || (ownFile && inlinePdf())));
  const label = title ? t('Score · {title}', { title }) : t('Score');
  return (
    <div data-testid="score-view" className={cn('w-full flex flex-col gap-3 pt-4', className)}>
      {url === undefined ? (
        <div className="flex items-center justify-center py-16" role="status" aria-label={t('Loading…')}>
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : url && kind === 'image' ? (
        <img src={url} alt={label} className="w-full h-auto rounded-[12px] bg-white" />
      ) : url && ownFile && inlinePdf() ? (
        <>
          <iframe src={url} title={label} className="w-full rounded-[12px] bg-white border-0" style={{ height: 'max(70vh, 480px)' }} />
          {/* A phone's browser may show only page 1 of a PDF, or none: its own viewer is always one tap away. */}
          <PillButton size="md" variant="outline" fullWidth={false} onClick={() => void open()}>
            {t('Open the score')}
          </PillButton>
        </>
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-[20px] bg-card text-card-foreground p-4">
          <FileText className="w-6 h-6" aria-hidden />
          <p className="bw-body-md">
            {url && !ownFile ? t('This score is a link to another site.') : url ? t('This device shows PDF scores in its own viewer.') : getIsNetworkOnline() ? t('Could not open the chart. Try again.') : t(CHART_OFFLINE_MISSING)}
          </p>
          <PillButton size="md" variant="outline" fullWidth={false} onClick={() => void open()}>
            {t('Open the score')}
          </PillButton>
        </div>
      )}
      {problem && (
        <p role="alert" className="bw-body-sm text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
};
