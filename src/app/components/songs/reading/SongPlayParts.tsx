import React from 'react';
import { Loader2, Pause, Play, Square } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { useCountNow } from '@/app/components/ui/PracticeCountIn';
import { playerClockText } from '@/app/components/ui/PracticePlayer';
import { useT } from '@/lib/i18n';
import { openLinkInApp } from '@/lib/openLink';
import { barPlace } from '@/lib/practiceFollow';
import { youTubeWatchUrl } from '@/lib/recordingLinks';
import { sectionLabel } from '@/lib/songFormat';
import { openSongResource } from '@/lib/services/songFiles';
import type { PlaySource } from '@/lib/songPage/sources';
import type { SongPlace, SongPlay } from './useSongPlay';

/** "Chorus · Bar 3", as Live says it. */
export const usePlaceName = () => {
  const t = useT();
  return React.useCallback(
    (p: SongPlace) => (p.label ? t('{section} · Bar {n}', { section: sectionLabel(p.label, t), n: p.bar }) : t('Bar {n}', { n: p.bar })),
    [t],
  );
};

export const useSourceName = () => {
  const t = useT();
  return React.useCallback(
    (s: PlaySource) => (s === 'recording' ? t('Recording') : s === 'track' ? t('Backing track') : s === 'youtube' ? 'YouTube' : s === 'spotify' ? 'Spotify' : t('No sound')),
    [t],
  );
};

/** What Play does now. One button, always in the same place. */
export const usePlayButton = (play: SongPlay) => {
  const t = useT();
  const placeName = usePlaceName();
  const cls = 'w-[18px] h-[18px] shrink-0';
  if (play.phase === 'loading') return { is: 'loading', label: t('Stop'), short: t('Loading…'), icon: <Loader2 className={cn(cls, 'animate-spin')} /> };
  if (play.phase === 'counting') return { is: 'counting', label: t('Stop the count-in'), short: t('Stop'), icon: <Square className={cls} /> };
  if (play.phase === 'playing') return { is: 'playing', label: t('Pause'), short: t('Pause'), icon: <Pause className={cls} /> };
  const at = play.phase === 'paused' && play.timeline ? placeName(barPlace(play.timeline, play.barNow())) : null;
  return { is: play.phase, label: at ? t('Play from {place}', { place: at }) : t('Play', { context: 'song' }), short: t('Play', { context: 'song' }), icon: <Play className={cls} /> };
};

/** 120 is the app's, not the song's: said, with the way to set it (admins). */
const useNoTempo = (play: SongPlay) => {
  const t = useT();
  return play.noTempo ? t('No tempo yet, counting at {bpm}', { bpm: Math.round(play.countBpm) }) : null;
};

const SetTempo: React.FC<{ onSet: () => void }> = ({ onSet }) => {
  const t = useT();
  return (
    <button type="button" data-set-tempo onClick={onSet} className="min-h-11 self-start bw-label-sm underline underline-offset-4">
      {t('Set the tempo')}
    </button>
  );
};

/** The count, at the bottom of the page: the song over it is all there, its first line already lit. */
export const CountCard: React.FC<{ play: SongPlay; className?: string; /** Opens the tempo, for who can write it. */ onSetTempo?: () => void; /** What is read is in another key than the recording: its own, said before it starts. */ stays?: string | null; /** The page's one button stops it, in sight under the thumb (Laptop pose). */ bare?: boolean }> = ({ play, className, stays, bare, onSetTempo }) => {
  const t = useT();
  const noTempo = useNoTempo(play);
  const now = useCountNow(play.count, play.split);
  const waiting = !play.count;
  const title = waiting ? t('Loading…') : noTempo ?? t('Count-in · {bpm} BPM', { bpm: Math.round(play.countBpm) });
  return (
    <div data-song-count role="group" aria-label={title} className={cn('rounded-[20px] border border-border bg-card text-card-foreground pl-3 pr-2 min-h-16 py-1 flex items-center gap-3', className)}>
      <span data-song-count-number className="bw-num font-semibold leading-none tabular-nums text-[32px] w-[2ch] text-center shrink-0">
        {waiting ? <Loader2 className="w-6 h-6 mx-auto animate-spin" aria-hidden /> : now.number}
      </span>
      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className={cn('bw-label-md normal-case', noTempo ? 'line-clamp-2' : 'truncate')}>{title}</span>
        {noTempo && !waiting && onSetTempo ? (
          <SetTempo onSet={onSetTempo} />
        ) : (
          <span className="bw-body-sm text-muted-foreground truncate">{waiting ? t('Get ready') : stays ? t('The recording is in {key}', { key: stays }) : now.note}</span>
        )}
      </span>
      {!bare && <IconButton label={waiting ? t('Stop') : t('Stop the count-in')} icon={<Square />} className="border-border" onClick={play.press} />}
    </div>
  );
};

/** Where the song is: Stop, the part and the bar, the time, and a cursor that goes bar by bar. */
export const SongTransport: React.FC<{ play: SongPlay; onSetTempo?: () => void; /** The part is already written over the song (the track's strip): only the bar here. */ partAbove?: boolean }> = ({ play, partAbove, onSetTempo }) => {
  const t = useT();
  const noTempo = useNoTempo(play);
  const placeName = usePlaceName();
  const [, tick] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    if (play.phase !== 'playing') return;
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [play.phase]);
  /** Under the finger: the bar it is on, until the song is there. */
  const [held, setHeld] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (held == null) return;
    const id = window.setTimeout(() => setHeld(null), 600);
    return () => window.clearTimeout(id);
  }, [held]);
  const tl = play.timeline;
  const clock = play.clock();
  const max = tl ? tl.bars.length - 1 : Math.floor(clock.of);
  const value = Math.min(max, held ?? (tl ? play.barNow() : Math.floor(clock.at)));
  const at = tl ? barPlace(tl, value) : null;
  const place = at ? placeName(at) : null;
  const shown = at && partAbove ? placeName({ ...at, label: '' }) : place;
  const time = clock.of > 0 ? `${playerClockText(clock.at)} / ${playerClockText(clock.of)}` : null;
  return (
    <div data-song-transport className="flex items-center gap-3">
      <IconButton label={t('Stop')} icon={<Square />} className="border-border" onClick={play.stop} />
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 bw-label-sm normal-case">
          <span data-song-place>{shown ?? (play.phase === 'paused' ? t('Paused') : t('Playing'))}</span>
          {time && <span className="tabular-nums text-muted-foreground shrink-0">{time}</span>}
        </div>
        {play.stereoNext && (
          <span role="status" className="bw-body-sm text-muted-foreground">{t('Stereo from the next Play.')}</span>
        )}
        {play.split && play.stereo && (
          <button type="button" onClick={play.stereo} aria-label={t('Click on the right. Tap for stereo.')} className="min-h-11 self-start bw-label-sm underline underline-offset-4">
            {t('Click on the right')}
          </button>
        )}
        {noTempo && (
          <div className="flex flex-wrap items-center gap-x-3">
            <span data-no-tempo className="bw-body-sm text-muted-foreground">{noTempo}</span>
            {onSetTempo && <SetTempo onSet={onSetTempo} />}
          </div>
        )}
        {max > 0 && (
          <input
            type="range"
            data-song-cursor
            aria-label={t('Position')}
            aria-valuetext={place ?? time ?? undefined}
            min={0}
            max={max}
            step={1}
            value={value}
            onChange={(e) => {
              const to = Number(e.target.value);
              setHeld(to);
              if (tl) play.toBar(to);
              else play.toSecond(to);
            }}
            style={{ ['--at' as string]: `${(value / max) * 100}%` }}
          />
        )}
      </div>
    </div>
  );
};

/** YouTube's or Spotify's own player, whole and in sight. */
export const OutsideFrame: React.FC<{ play: SongPlay; title: string; video?: string | null; className?: string }> = ({ play, title, video, className }) => {
  const t = useT();
  const { outside, source } = play;
  if (!outside.src) return null;
  const yt = source === 'youtube';
  const watch = yt ? youTubeWatchUrl(video) : null;
  const file = play.sources.find((s) => s === 'recording' || s === 'track');
  return (
    <div data-song-outside={source} className={cn('px-4 pb-2 flex flex-col items-start', className)}>
      <iframe
        ref={outside.frame}
        key={outside.src}
        src={outside.src}
        onLoad={outside.onLoad}
        title={yt ? t('Video · {title}', { title }) : t('Spotify · {title}', { title })}
        className={cn('block border-0 w-full', yt ? 'max-w-[356px] h-[200px] rounded-[16px] bg-black' : 'max-w-[480px] h-20 rounded-[12px]')}
        allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
      {outside.tapIt && (
        <p role="status" className="bw-body-sm pt-2">
          {t('Press Play in the player.')}
        </p>
      )}
      {!outside.tapIt && play.follow.on && play.follow.ctx && (
        // Said here, where the song would light: nobody waits for it.
        <p data-no-highlight className="bw-body-sm text-muted-foreground pt-2">
          {t('The highlight doesn’t follow {player}.', { player: yt ? 'YouTube' : 'Spotify' })}
        </p>
      )}
      {(file || watch) && (
        <span className="flex flex-wrap items-center gap-x-4">
          {file && (
            <button type="button" onClick={() => play.pick(file)} className="min-h-11 bw-label-sm underline underline-offset-4">
              {file === 'track' ? t('Back to the backing track') : t('Back to the recording')}
            </button>
          )}
          {watch && (
            // The small player can refuse a video (embedding off, or the app's origin): YouTube itself always plays it.
            <a
              href={watch}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => {
                e.preventDefault();
                play.outside.pause();
                void openLinkInApp(watch);
              }}
              className="min-h-11 inline-flex items-center bw-label-sm text-muted-foreground underline underline-offset-4"
            >
              {t('Open in YouTube')}
            </a>
          )}
        </span>
      )}
    </div>
  );
};

/** The file can't play: why, and the ways on. */
export const PlayError: React.FC<{ play: SongPlay; className?: string }> = ({ play, className }) => {
  const t = useT();
  if (!play.error) return null;
  return (
    <div data-song-error className={cn('rounded-[20px] border border-border bg-card text-card-foreground px-4 py-3 flex flex-col gap-3', className)}>
      <p role="alert" className="bw-body-md [overflow-wrap:anywhere]">
        {play.error.text}
      </p>
      <span className="flex flex-wrap gap-2">
        {play.error.other && (
          <PillButton size="md" variant="outline" fullWidth={false} onClick={play.error.other.play}>
            {play.error.other.label}
          </PillButton>
        )}
        {play.error.retry && (
          <PillButton size="md" variant="outline" fullWidth={false} onClick={play.press}>
            {t('Try again')}
          </PillButton>
        )}
        <PillButton size="md" variant="outline" fullWidth={false} onClick={() => play.playWith('none')}>
          {t('Play without sound')}
        </PillButton>
        {play.error.link && (
          <PillButton size="md" variant="outline" fullWidth={false} onClick={() => void openSongResource(play.error!.link)}>
            {t('Open the link')}
          </PillButton>
        )}
      </span>
    </div>
  );
};
