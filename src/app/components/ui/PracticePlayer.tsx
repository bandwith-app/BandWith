import React from 'react';
import { Loader2, Pause, Play, SkipBack, SkipForward, Square, X } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { retryPlayer, rewindPlayer, seekTo, stopPlayer, togglePlay, type PlayerState } from '@/lib/audioPlayer';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { openSongResource } from '@/lib/services/songFiles';
import { openLinkInApp } from '@/lib/openLink';
import { PreviousRecording } from './PreviousRecording';
import { cn } from './utils';
import { spotifyEmbedUrl, youTubeEmbedUrl, youTubeWatchUrl } from '@/lib/recordingLinks';

export const playerClockText = (s: number) => {
  const t = Math.max(0, Math.floor(s || 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

/** Practising a setlist (case 52): the songs either side (undefined: none there). */
export interface PracticeQueueControls {
  onPrevious?: () => void;
  onNext?: () => void;
}

/** Previous and next song of the setlist, off at its ends. */
const QueueButton: React.FC<{ dir: 'previous' | 'next'; queue: PracticeQueueControls }> = ({ dir, queue }) => {
  const t = useT();
  const go = dir === 'previous' ? queue.onPrevious : queue.onNext;
  return (
    <IconButton
      label={dir === 'previous' ? t('Previous song') : t('Next song')}
      size="sm"
      icon={dir === 'previous' ? <SkipBack /> : <SkipForward />}
      disabled={!go}
      onClick={() => {
        haptic.tap();
        go?.();
      }}
    />
  );
};

/** "Next: Valerie · Starts by itself" while a setlist is practiced (case 52). */
export const PracticeNextRow: React.FC<{ next: string | null | undefined }> = ({ next }) => {
  const t = useT();
  return (
    <p data-testid="practice-next" className="max-w-3xl mx-auto w-full flex items-baseline gap-2 min-w-0 bw-body-sm">
      {next ? (
        <>
          <span className="font-semibold truncate">{t('Next: {title}', { title: next })}</span>
          <span className="text-muted-foreground whitespace-nowrap">{t('Starts by itself')}</span>
        </>
      ) : (
        <span className="text-muted-foreground">{t('Last song of the setlist')}</span>
      )}
    </p>
  );
};

/** A setlist's song with no recording playing: previous, next and what comes next (case 52). */
export const PracticeQueueBar: React.FC<{ queue: PracticeQueueControls; children?: React.ReactNode }> = ({ queue, children }) => {
  const t = useT();
  return (
    <div
      role="region"
      aria-label={t('Setlist')}
      className="bw-practice-player shrink-0 border-t border-border bg-background px-4 pt-2 flex flex-col gap-1.5"
      style={{ paddingBottom: 'calc(var(--safe-bottom) + 8px)' }}
    >
      <div className="flex items-center gap-2 max-w-3xl mx-auto w-full">
        <QueueButton dir="previous" queue={queue} />
        <div className="flex-1 min-w-0">{children}</div>
        <QueueButton dir="next" queue={queue} />
      </div>
    </div>
  );
};

/**
 * The recording's player inside Practice's reader (case 47, 12-20): play
 * and pause, Stop (back to 0:00, the player stays), where it is, a seek bar,
 * and a separate X that closes it. In the reader itself, so on a phone it is
 * there while the lyrics are open (the mini player sat under them).
 */
export const PracticePlayerBar: React.FC<{ player: PlayerState; queue?: PracticeQueueControls | null; children?: React.ReactNode }> = ({ player, queue, children }) => {
  const t = useT();
  const busy = player.status === 'loading';
  const error = player.status === 'error';
  const pct = player.duration > 0 ? Math.min(100, (player.position / player.duration) * 100) : 0;
  return (
    <div
      role="region"
      aria-label={t('Practice player')}
      data-testid="practice-player"
      className="bw-practice-player shrink-0 border-t border-border bg-background px-4 pt-2 flex flex-col gap-1.5"
      style={{ paddingBottom: 'calc(var(--safe-bottom) + 8px)' }}
    >
      {children}
      <div className="flex items-center gap-2 max-w-3xl mx-auto w-full">
        {queue && <QueueButton dir="previous" queue={queue} />}
        {error && player.retry ? null : error && player.sourceUrl ? (
          <IconButton label={t('Open the link')} size="sm" icon={<Play />} onClick={() => void openSongResource(player.sourceUrl)} />
        ) : (
          <IconButton
            label={player.status === 'playing' ? t('Pause') : t('Play')}
            variant="filled"
            size="sm"
            disabled={busy || error}
            icon={busy ? <Loader2 className="animate-spin" /> : player.status === 'playing' ? <Pause /> : <Play />}
            onClick={() => togglePlay()}
          />
        )}
        <IconButton
          label={t('Stop')}
          size="sm"
          disabled={busy || error}
          icon={<Square />}
          onClick={() => {
            haptic.tap();
            rewindPlayer();
          }}
        />
        {queue && <QueueButton dir="next" queue={queue} />}
        <span className={cn('flex-1 min-w-0 bw-label-sm tabular-nums', error ? 'normal-case [overflow-wrap:anywhere]' : 'truncate')} role={error ? 'alert' : undefined}>
          {error ? player.error : busy ? (player.preparing ? t('Preparing…') : t('Loading…')) : `${playerClockText(player.position)} / ${playerClockText(player.duration)}`}
        </span>
        <IconButton label={t('Close the player')} size="sm" icon={<X />} onClick={stopPlayer} />
      </div>
      {error && player.retry && (
        <div className="max-w-3xl mx-auto w-full">
          <PillButton size="md" variant="dark" fullWidth={false} onClick={retryPlayer}>
            {t('Try again')}
          </PillButton>
        </div>
      )}
      {error && player.other && (
        <div className="max-w-3xl mx-auto w-full">
          <PillButton size="md" variant="dark" fullWidth={false} onClick={player.other.play}>
            {player.other.label}
          </PillButton>
        </div>
      )}
      <PreviousRecording why={player.previous} song={player.track} className="max-w-3xl mx-auto w-full text-muted-foreground" />
      {player.duration > 0 && !error && (
        <input
          type="range"
          aria-label={t('Position')}
          min={0}
          max={Math.round(player.duration)}
          step={1}
          value={Math.round(player.position)}
          onChange={(e) => seekTo(Number(e.target.value))}
          className="w-full max-w-3xl mx-auto h-1 accent-[var(--accent)]"
          style={{ background: `linear-gradient(to right, var(--accent) ${pct}%, color-mix(in srgb, currentColor 20%, transparent) ${pct}%)` }}
        />
      )}
    </div>
  );
};

/**
 * A song without a recording of its own, played from its YouTube video or
 * Spotify track (cases 49 and 50): the service's own player, small and in
 * view above the lyrics. YouTube in its privacy-enhanced player and visible
 * (its terms don't allow the sound alone); Spotify's player has its own
 * time, so the lyrics don't follow it.
 */
export const PracticeEmbed: React.FC<{
  video?: string | null;
  spotify?: string | null;
  title: string;
  /** The reader's header is folded (reading): Spotify's player folds with it, kept loaded so it goes on
   *  playing. A YouTube video never folds: playing its sound with the picture hidden breaks its terms. */
  folded?: boolean;
}> = ({ video, spotify, title, folded: headerFolded }) => {
  const t = useT();
  const youtube = youTubeEmbedUrl(video, typeof window === 'undefined' ? undefined : window.location.origin);
  const watch = youTubeWatchUrl(video);
  const sp = youtube ? null : spotifyEmbedUrl(spotify);
  if (!youtube && !sp) return null;
  const folded = !!headerFolded && !youtube;
  return (
    <div
      className={cn('bw-practice-embed shrink-0 grid transition-[grid-template-rows] duration-200 ease-out', folded ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]')}
      data-testid="practice-embed"
      data-youtube={youtube ? '' : undefined}
      data-folded={folded ? '' : undefined}
      aria-hidden={folded || undefined}
      {...((folded ? { inert: '' } : {}) as React.HTMLAttributes<HTMLDivElement>)}
    >
      <div className="min-h-0 overflow-hidden px-4 pb-2 flex flex-col gap-1.5">
        {youtube ? (
          // 200 px high at least: the size YouTube's player needs.
          <iframe
            src={youtube}
            title={t('Video · {title}', { title })}
            className="block rounded-[16px] bg-black border-0 w-full max-w-[356px] h-[200px]"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <iframe
            src={sp!}
            title={t('Spotify · {title}', { title })}
            className="block rounded-[12px] border-0 w-full max-w-[480px] h-[80px]"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
          />
        )}
        {youtube && watch && (
          // The small player can refuse a video (embedding off, or the app's origin): YouTube itself always plays it.
          <a
            href={watch}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => {
              // Inside the app on a phone or tablet, like the song's other links (12-20 case 56).
              e.preventDefault();
              void openLinkInApp(watch);
            }}
            className="bw-label-sm text-muted-foreground underline w-fit min-h-9 inline-flex items-center">
            {t('Open in YouTube')}
          </a>
        )}
      </div>
    </div>
  );
};

/**
 * A song opened to practice whose recording isn't playing yet (from "To
 * practice", case 57): the lime Practice starts it in the reader.
 */
export const PracticeStartBar: React.FC<{ onStart: () => void; bpm?: number | null }> = ({ onStart, bpm }) => {
  const t = useT();
  return (
    <div className="shrink-0 border-t border-border bg-background px-4 pt-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 12px)' }} data-testid="practice-start">
      <PillButton
        fullWidth
        spoken={bpm ? `${t('Practice')}: ${t('{bpm} BPM', { bpm })}` : undefined}
        icon={<Play className="w-[18px] h-[18px]" />}
        onClick={() => {
          haptic.tap();
          onStart();
        }}
      >
        {t('Practice')}
      </PillButton>
    </div>
  );
};
