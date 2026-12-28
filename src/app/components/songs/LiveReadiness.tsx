/**
 * "Ready for Live" (docs/plans/live-ready-songs.md §4): what a song is missing
 * to be followed in Live mode, shown before the gig.
 *   SongReadinessRow     · the song page: one compact row (a check, or "2
 *                          things to fix") opening the list.
 *   SetlistReadinessRow  · a gig's or a rehearsal's setlist: "3 songs aren’t
 *                          ready for Live", opening those songs.
 * Admins see how to fix each check, and on the song page each fix opens its
 * exact step (song editor, 12-15); members see the status only (D5), with
 * "Tell the admin".
 * The checks are src/lib/liveReadiness.ts.
 */
import React from 'react';
import { AlertCircle, CheckCircle2, ChevronRight, Info, MessageSquare } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { SongWords } from '@/app/components/strong/SongRows';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import {
  readinessOfSong,
  nothingWritten,
  setlistReadiness,
  type LiveSongLike,
  type Readiness,
  type ReadinessCheck,
  type ReadinessKey,
  type SongRowLike,
} from '@/lib/liveReadiness';
import { retapLabel } from '@/lib/lineTimingCarry';
import { useAtRehearsal } from '@/lib/atRehearsal';

type Translate = ReturnType<typeof useT>;

const checkTitle = (t: Translate, c: ReadinessCheck) =>
  ({ tempo: t('Tempo'), bar1: t('Bar 1'), chords: t('Chords'), lines: t('Lyrics timing'), length: t('Track length') })[c.key];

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
    case 'score':
      return t('From the digital score.');
    case 'inline':
      return t('Written over the words: they light as you sing.');
    case 'rows':
      return t('In chord rows: they light bar by bar while you sing.');
    case 'none':
      return t('No chords written: Live shows the words only.');
    case 'pages':
      return t('In the PDF or photos: Live shows the pages.');
    case 'nothing':
      return t('No chords to show. Add lyrics with chords or a chord chart.');
    case 'synced':
      return t('Synced to the music.');
    case 'estimated':
      return t('Estimated from the song’s length.');
    case 'guessed':
      return t('Estimated: the song has no length yet.');
    case 'stale':
      return t('Lines need a new sync: the words changed.');
    case 'trackCut':
      return t('Tapped along the whole track: it now plays only some sections.');
    case 'retap':
      return retapLabel(c.lines ?? [], t);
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
      return t('Set the tempo: tap it or take it from the recording.');
    case 'bar1':
      return t('Set where bar 1 is, under Where the song starts.');
    case 'chords':
      return t('Add the lyrics, or import a chord chart.');
    case 'lines':
      return t('Time the lyrics again, under Lyrics timing.');
    case 'length':
      return t('Mark the song parts this track plays, under Song parts on the recording.');
    default:
      return null;
  }
};

const CheckIcon: React.FC<{ status: ReadinessCheck['status'] }> = ({ status }) =>
  status === 'ok' ? (
    <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
  ) : status === 'fix' ? (
    <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
  ) : (
    <Info className="w-5 h-5 shrink-0 mt-0.5 text-muted-foreground" aria-hidden />
  );

const CheckList: React.FC<{
  readiness: Readiness;
  isAdmin: boolean;
  only?: 'fix';
  /** The song page: a fix opens its step. */
  onFix?: (key: ReadinessKey) => void;
  /** The song page, for members: tell the admin what is missing. */
  onTellAdmin?: (note: string) => void;
}> = ({ readiness, isAdmin, only, onFix, onTellAdmin }) => {
  const t = useT();
  const checks = only ? readiness.checks.filter((c) => c.status === only) : readiness.checks;
  // Without a tempo the lyrics can't be timed (their row in the editor is off): that is fixed first.
  const noTempo = readiness.checks.some((c) => c.key === 'tempo' && c.status === 'fix');
  return (
    <ul className="flex flex-col gap-3">
      {checks.map((c) => {
        const waits = noTempo && c.key === 'lines';
        const own = isAdmin ? checkFix(t, c) : null;
        const fix = own && waits ? t('Set the tempo first.') : own;
        return (
          <li key={c.key} className="flex items-start gap-3" data-check={c.key} data-status={c.status}>
            <CheckIcon status={c.status} />
            <span className="flex flex-col gap-0.5 min-w-0">
              <span className="bw-label-sm">{checkTitle(t, c)}</span>
              <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{checkStatus(t, c)}</span>
              {fix &&
                (onFix && !waits ? (
                  <button
                    type="button"
                    onClick={() => onFix(c.key)}
                    data-fix={c.key}
                    className="self-start min-h-9 flex items-center gap-1 bw-body-sm text-left underline underline-offset-2 [overflow-wrap:anywhere]"
                  >
                    {fix}
                    <ChevronRight className="w-4 h-4 shrink-0" aria-hidden />
                  </button>
                ) : (
                  <span className="bw-body-sm [overflow-wrap:anywhere]">{fix}</span>
                ))}
              {!isAdmin && onTellAdmin && c.status === 'fix' && (
                <PillButton
                  size="sm"
                  variant="outline"
                  fullWidth={false}
                  className="self-start mt-1"
                  icon={<MessageSquare className="w-4 h-4" />}
                  onClick={() => onTellAdmin(t('Ready for Live · {check}: {status}', { check: checkTitle(t, c), status: checkStatus(t, c) }))}
                >
                  {t('Tell the admin')}
                </PillButton>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
};

const countLabel = (t: Translate, n: number) => (n === 1 ? t('1 thing to fix') : t('{count} things to fix', { count: n }));

interface SongReadinessProps {
  song: SongRowLike;
  isAdmin: boolean;
  /** Opens the step that fixes a check (admins). */
  onFix?: (key: ReadinessKey) => void;
  /** Members: a note to the admin about a check. */
  onTellAdmin?: (note: string) => void;
}

/** What Live needs from this song, check by check. */
export const SongReadinessSheet: React.FC<SongReadinessProps & { open: boolean; onClose: () => void }> = ({ song, isAdmin, onFix, onTellAdmin, open, onClose }) => {
  const t = useT();
  const readiness = React.useMemo(() => readinessOfSong(song), [song]);
  return (
    <BwSheet
      open={open}
      onClose={onClose}
      title={t('Ready for Live')}
      tone="light"
      zIndex={110}
    >
      <div className="flex flex-col gap-4 pb-2">
        <p className="bw-body-sm text-muted-foreground">{t('What Live needs to follow this song with the band: checked before the gig.')}</p>
        <CheckList
          readiness={readiness}
          isAdmin={isAdmin}
          onFix={
            onFix
              ? (key) => {
                  onClose();
                  onFix(key);
                }
              : undefined
          }
          onTellAdmin={
            onTellAdmin
              ? (note) => {
                  onClose();
                  onTellAdmin(note);
                }
              : undefined
          }
        />
      </div>
    </BwSheet>
  );
};

/** "Ready", or how many things are left to fix (the song page's Options). */
export const songReadinessLabel = (song: SongRowLike, t: Translate): { ready: boolean; label: string } => {
  const r = readinessOfSong(song);
  if (r.ready && nothingWritten(r)) return { ready: false, label: t('No words or chords yet') };
  return { ready: r.ready, label: r.ready ? t('Ready', { context: 'live' }) : countLabel(t, r.toFix) };
};

/** The song page's row. */
export const SongReadinessRow: React.FC<SongReadinessProps> = (props) => {
  const t = useT();
  const [open, setOpen] = React.useState(false);
  const readiness = React.useMemo(() => readinessOfSong(props.song), [props.song]);
  const state = songReadinessLabel(props.song, t);
  const Icon = state.ready ? CheckCircle2 : readiness.ready ? Info : AlertCircle;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        data-live-ready={state.ready ? '' : undefined}
        data-testid="live-readiness"
        className="w-full min-h-11 px-3 rounded-[14px] bg-card text-card-foreground flex items-center gap-2 text-left"
      >
        <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden />
        <span className="bw-label-sm flex-1 min-w-0 truncate">{t('Ready for Live')}</span>
        <span className={cn('bw-label-sm shrink-0 max-w-[55%] text-right', readiness.ready ? 'text-muted-foreground' : '')}>{state.label}</span>
        <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      <SongReadinessSheet {...props} open={open} onClose={() => setOpen(false)} />
    </>
  );
};

/** A setlist's line: how many songs won't follow live well, and which. */
export function SetlistReadinessRow<T extends LiveSongLike>({
  songs,
  isAdmin,
  onOpen,
}: {
  songs: T[];
  isAdmin: boolean;
  /**
   * Case 248: opens that song on the step that fixes `key` (its first fix for
   * the row's Open). Without it the list only says what is missing.
   */
  onOpen?: (song: T, key: ReadinessKey) => void;
}): React.ReactElement | null {
  const t = useT();
  const atRehearsal = useAtRehearsal();
  const [open, setOpen] = React.useState(false);
  const go = (song: T, key: ReadinessKey) => {
    setOpen(false);
    onOpen?.(song, key);
  };
  const { notReady, unwritten } = React.useMemo(() => setlistReadiness(songs), [songs]);
  // A song with something to fix is listed once, above.
  const alsoUnwritten = unwritten.filter((song) => !notReady.some((x) => x.song === song));
  if (!songs.length) return null;
  if (!notReady.length && !unwritten.length) {
    return (
      <p data-live-ready="" data-testid="setlist-live-readiness" className="flex items-center gap-2 bw-body-sm text-muted-foreground">
        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden />
        {atRehearsal ? t('All songs are ready for the rehearsal') : t('All songs are ready for Live')}
      </p>
    );
  }
  const label = !notReady.length
    ? unwritten.length === 1 ? t('Sound is ready. 1 song has no words or chords yet') : t('Sound is ready. {count} songs have no words or chords yet', { count: unwritten.length })
    : notReady.length === 1 ? (atRehearsal ? t('1 song isn’t ready for the rehearsal') : t('1 song isn’t ready for Live')) : atRehearsal ? t('{count} songs aren’t ready for the rehearsal', { count: notReady.length }) : t('{count} songs aren’t ready for Live', { count: notReady.length });
  // Nothing written alone is no alarm: a band that plays by ear is fine.
  const Icon = notReady.length ? AlertCircle : Info;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        data-testid="setlist-live-readiness"
        className="w-full min-h-11 px-4 rounded-[16px] bg-card text-card-foreground flex items-center gap-2 text-left"
      >
        <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden />
        <span className="bw-body-sm flex-1 min-w-0">{label}</span>
        <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      <BwSheet open={open} onClose={() => setOpen(false)} title={t('Ready for Live')} tone="light" zIndex={110}>
        <div className="flex flex-col gap-5 pb-2">
          {notReady.length > 0 && (
            <p className="bw-body-sm text-muted-foreground">
              {isAdmin ? t('Fix these before the gig, so Live follows every song with the band.') : t('Your admins can fix these before the gig.')}
            </p>
          )}
          <ul className="flex flex-col gap-5">
            {notReady.map(({ song, readiness }, i) => {
              const first = readiness.checks.find((c) => c.status === 'fix')?.key;
              return (
                <li key={i} className="flex flex-col gap-3">
                  <span className="flex items-center gap-3">
                    <SongWords title={song.title} artist={song.artist} songKey={song.key} own={song.ownKey} />
                    {onOpen && first && (
                      <PillButton
                        size="sm"
                        variant="outline"
                        fullWidth={false}
                        aria-label={t('Open {title}', { title: song.title })}
                        onClick={() => go(song, first)}
                      >
                        {t('Open', { context: 'verb' })}
                      </PillButton>
                    )}
                  </span>
                  <CheckList readiness={readiness} isAdmin={isAdmin} only="fix" onFix={onOpen ? (key) => go(song, key) : undefined} />
                </li>
              );
            })}
          </ul>
          {alsoUnwritten.length > 0 && (
            <section className="flex flex-col gap-3" aria-label={t('No words or chords yet')}>
              <h3 className="bw-label-sm">{t('No words or chords yet')}</h3>
              <ul className="flex flex-col gap-3">
                {alsoUnwritten.map((song, i) => (
                  <li key={i} className="flex items-center gap-3">
                    <SongWords title={song.title} artist={song.artist} songKey={song.key} own={song.ownKey} />
                    {onOpen && (
                      <PillButton size="sm" variant="outline" fullWidth={false} aria-label={t('Open {title}', { title: song.title })} onClick={() => go(song, 'chords')}>
                        {t('Open', { context: 'verb' })}
                      </PillButton>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </BwSheet>
    </>
  );
}
