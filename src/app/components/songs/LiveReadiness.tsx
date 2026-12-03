/**
 * "Ready for Live" (docs/plans/live-ready-songs.md §4): what a song is missing
 * to be followed in Live mode, shown before the gig.
 *   SongReadinessRow     · the song page: one compact row (a check, or "2
 *                          things to fix") opening the list.
 *   SetlistReadinessRow  · a gig's or a rehearsal's setlist: "3 songs aren’t
 *                          ready for Live", opening those songs.
 * Admins see how to fix each check; members see the status only (D5).
 * The checks are src/lib/liveReadiness.ts.
 */
import React from 'react';
import { AlertCircle, CheckCircle2, ChevronRight, Edit3, Info } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import {
  readinessOfSong,
  setlistReadiness,
  type LiveSongLike,
  type Readiness,
  type ReadinessCheck,
  type SongRowLike,
} from '@/lib/liveReadiness';

type Translate = ReturnType<typeof useT>;

const checkTitle = (t: Translate, c: ReadinessCheck) =>
  ({ tempo: t('Tempo'), bar1: t('Bar 1'), chords: t('Chords'), lines: t('Lyric lines'), length: t('Track length') })[c.key];

/** What the check found, for everyone. */
const checkStatus = (t: Translate, c: ReadinessCheck): string => {
  switch (c.detail) {
    case 'set':
      return c.key === 'tempo' ? t('Set.') : t('Set in the track.');
    case 'missing':
      return t('No tempo: Live can’t follow the song.');
    case 'noTrack':
      return t('No track to line up with.');
    case 'unset':
      return t('Not set: the track and the screen can be off by the count-in.');
    case 'chart':
      return t('From the chord chart.');
    case 'inline':
      return t('Written over the words: they light as you sing.');
    case 'rows':
      return t('In chord rows: they light bar by bar while you sing.');
    case 'none':
      return t('No chords written: Live shows the words only.');
    case 'nothing':
      return t('No chords to show. Add lyrics with chords or a chord chart.');
    case 'synced':
      return t('Synced to the music.');
    case 'estimated':
      return t('Estimated from the song’s length.');
    case 'stale':
      return t('Lines need a new sync: the words changed.');
    case 'trackCut':
      return t('Tapped along the whole track: it now plays only some sections.');
    case 'matches':
      return t('Close to the lyrics’ length.');
    case 'sections':
      return t('Close to the length of the sections marked on the track.');
    case 'unknown':
      return t('No length to compare.');
    case 'trackShorter':
      return t('The track looks much shorter than the lyrics (a cut version?).');
  }
};

/** How to fix it, for admins. */
const checkFix = (t: Translate, c: ReadinessCheck): string | null => {
  if (c.status !== 'fix') return null;
  switch (c.key) {
    case 'tempo':
      return t('Tap the tempo in the song’s form.');
    case 'bar1':
      return t('Set where bar 1 is in the song’s form, under Tempo map.');
    case 'chords':
      return t('Add the lyrics, or import a chord chart.');
    case 'lines':
      return t('Sync the lines again in the song’s form, under Sync lines.');
    case 'length':
      return t('Mark the sections this track plays in the song’s form, under Sections on this track.');
    default:
      return null;
  }
};

const CheckIcon: React.FC<{ status: ReadinessCheck['status'] }> = ({ status }) =>
  status === 'ok' ? (
    <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
  ) : status === 'fix' ? (
    <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden />
  ) : (
    <Info className="w-5 h-5 shrink-0 mt-0.5 text-muted-foreground" aria-hidden />
  );

const CheckList: React.FC<{ readiness: Readiness; isAdmin: boolean; only?: 'fix' }> = ({ readiness, isAdmin, only }) => {
  const t = useT();
  const checks = only ? readiness.checks.filter((c) => c.status === only) : readiness.checks;
  return (
    <ul className="flex flex-col gap-3">
      {checks.map((c) => {
        const fix = isAdmin ? checkFix(t, c) : null;
        return (
          <li key={c.key} className="flex items-start gap-3" data-check={c.key} data-status={c.status}>
            <CheckIcon status={c.status} />
            <span className="flex flex-col gap-0.5 min-w-0">
              <span className="bw-label-sm">{checkTitle(t, c)}</span>
              <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{checkStatus(t, c)}</span>
              {fix && <span className="bw-body-sm [overflow-wrap:anywhere]">{fix}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
};

const countLabel = (t: Translate, n: number) => (n === 1 ? t('1 thing to fix') : t('{count} things to fix', { count: n }));

/** The song page's row. */
export const SongReadinessRow: React.FC<{ song: SongRowLike; isAdmin: boolean; onEdit: () => void }> = ({ song, isAdmin, onEdit }) => {
  const t = useT();
  const [open, setOpen] = React.useState(false);
  const readiness = React.useMemo(() => readinessOfSong(song), [song]);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        data-live-ready={readiness.ready ? '' : undefined}
        data-testid="live-readiness"
        className="w-full min-h-11 px-3 rounded-[14px] bg-card text-card-foreground flex items-center gap-2 text-left"
      >
        {readiness.ready ? <CheckCircle2 className="w-[18px] h-[18px] shrink-0" aria-hidden /> : <AlertCircle className="w-[18px] h-[18px] shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />}
        <span className="bw-label-sm flex-1 min-w-0 truncate">{t('Ready for Live')}</span>
        <span className={cn('bw-label-sm shrink-0', readiness.ready ? 'text-muted-foreground' : '')}>{readiness.ready ? t('Ready') : countLabel(t, readiness.toFix)}</span>
        <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      <BwSheet
        open={open}
        onClose={() => setOpen(false)}
        title={t('Ready for Live')}
        tone="light"
        zIndex={110}
        footer={
          isAdmin && !readiness.ready ? (
            <PillButton
              icon={<Edit3 className="w-[18px] h-[18px]" />}
              onClick={() => {
                setOpen(false);
                onEdit();
              }}
            >
              {t('Edit the song')}
            </PillButton>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-4 pb-2">
          <p className="bw-body-sm text-muted-foreground">{t('What Live needs to follow this song with the band: checked before the gig.')}</p>
          <CheckList readiness={readiness} isAdmin={isAdmin} />
        </div>
      </BwSheet>
    </>
  );
};

/** A setlist's line: how many songs won't follow live well, and which. */
export const SetlistReadinessRow: React.FC<{ songs: LiveSongLike[]; isAdmin: boolean }> = ({ songs, isAdmin }) => {
  const t = useT();
  const [open, setOpen] = React.useState(false);
  const { notReady } = React.useMemo(() => setlistReadiness(songs), [songs]);
  if (!songs.length) return null;
  if (!notReady.length) {
    return (
      <p data-live-ready="" data-testid="setlist-live-readiness" className="flex items-center gap-2 bw-body-sm text-muted-foreground">
        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden />
        {t('All songs are ready for Live')}
      </p>
    );
  }
  const label = notReady.length === 1 ? t('1 song isn’t ready for Live') : t('{count} songs aren’t ready for Live', { count: notReady.length });
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        data-testid="setlist-live-readiness"
        className="w-full min-h-11 px-4 rounded-[16px] bg-card text-card-foreground flex items-center gap-2 text-left"
      >
        <AlertCircle className="w-[18px] h-[18px] shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
        <span className="bw-body-sm flex-1 min-w-0">{label}</span>
        <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      <BwSheet open={open} onClose={() => setOpen(false)} title={t('Ready for Live')} tone="light" zIndex={110}>
        <div className="flex flex-col gap-5 pb-2">
          <p className="bw-body-sm text-muted-foreground">
            {isAdmin ? t('Fix these before the gig, so Live follows every song with the band.') : t('Your admins can fix these before the gig.')}
          </p>
          <ul className="flex flex-col gap-5">
            {notReady.map(({ song, readiness }, i) => (
              <li key={i} className="flex flex-col gap-3">
                <span className="bw-body-md font-medium [overflow-wrap:anywhere]">{song.title}</span>
                <CheckList readiness={readiness} isAdmin={isAdmin} only="fix" />
              </li>
            ))}
          </ul>
        </div>
      </BwSheet>
    </>
  );
};
