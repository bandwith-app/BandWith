/**
 * The stage manager's bar (Dec 27, "one system"): Live's own (StageV2Transport), with the player's states in its
 * main button. It is the only Play on screen while this device plays the band's audio, on the stage manager's own
 * screen and in Live beside the card. Play in sync sends everyone; Stop is held.
 */
import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { regiaTransport } from '@/lib/liveTransport';
import { Pause, Square } from '@/app/components/icons';
import type { StageRegia } from '@/app/components/event/useStageRegia';
import { HoldButton, useJustBack } from './StageRegia';
import { useNoStrayTaps } from './useNoStrayTaps';
import { BAR_SIDE, StageV2Transport } from './StageV2';
import type { StageSong } from './StageMode';

const MONO: React.CSSProperties = { fontFamily: 'var(--font-mono)' };
const pad2 = (n: number) => String(n).padStart(2, '0');

export interface RegiaSync {
  /**
   * Live's Play for a song (counted in, the shared playhead starts, everyone's line and chords follow, the file
   * plays on it). False when it can't (no tempo, not the leader): the file plays alone.
   */
  play: (i: number) => boolean;
  stop: () => void;
  /** The song the playhead runs on (null: none). */
  songId: string | null;
  counting?: boolean;
  /** Rehearsals, the song running: the big button pauses it for everyone, as Live's. */
  pause?: () => void;
  /** …and paused: Resume from `place`; From the top is `play`. */
  paused?: { songId: string; place: string; resume: () => void };
}

/** Where the player is, for the song looked at. */
export function regiaHere(regia: StageRegia, song: { id?: string } | undefined, cued: boolean, sync?: RegiaSync) {
  const loaded = !!song && regia.loadedId != null && regia.loadedId === song.id;
  // Silent, whatever song the band went on to: the way back is the bar's button.
  const here = !cued && (loaded || !!regia.silenced);
  return {
    loaded,
    here,
    silent: !!regia.silenced && here,
    playing: regia.status === 'playing' && loaded,
    synced: !cued && (sync?.songId ? sync.songId === song?.id : !!sync?.counting),
    paused: !cued && !!sync?.paused && sync.paused.songId === song?.id,
    /** Something of the band's sounds or counts, whatever song is looked at. */
    sounds: regia.status === 'playing' || regia.status === 'loading' || !!sync?.songId || !!sync?.counting,
  };
}

/** Something plays: there is a Stop. (Paused, only beside its own song; ended, nothing is left to stop.) */
export const canStop = (regia: StageRegia, sync: RegiaSync | undefined, cued: boolean) => regia.status === 'playing' || (regia.status === 'paused' && !cued) || !!sync?.songId;

/** Beside the main button, never on it: held, so no song is cut off by a stray tap. */
export const RegiaStop: React.FC<{ regia: StageRegia; sync?: RegiaSync; cued?: boolean }> = ({ regia, sync, cued = false }) => {
  const t = useT();
  if (!canStop(regia, sync, cued)) return null;
  return (
    <HoldButton
      label={t('Stop')}
      hint={t('Hold to stop')}
      onHold={() => {
        // The band's playhead stops with the audio.
        if (sync?.songId) sync.stop();
        void regia.stop();
      }}
      className={cn(BAR_SIDE, 'grow basis-auto shrink-0 min-h-12 @max-[560px]:min-w-14 @max-[300px]:min-w-12')}
    >
      <Square className="w-5 h-5 shrink-0" />
      <span className="@max-[820px]:hidden [.bw-large-text_&]:hidden" style={MONO}>{t('Hold to stop')}</span>
      <span className="hidden @max-[820px]:inline @max-[560px]:hidden [.bw-large-text_&]:hidden" style={MONO}>{t('Stop')}</span>
    </HoldButton>
  );
};

export const RegiaTransport: React.FC<{
  regia: StageRegia;
  songs: readonly StageSong[];
  /** The song looked at, and whether it is only cued here. */
  index: number;
  cued?: boolean;
  sync?: RegiaSync;
  /** "Count-in · 100 BPM", as under Live's Play. */
  countHint?: string;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  /** Play sent everyone to a song. */
  onSent?: () => void;
  onOptions?: () => void;
  accent: string;
  className?: string;
  style?: React.CSSProperties;
}> = ({ regia, songs, index, cued = false, sync, countHint, canPrev, canNext, onPrev, onNext, onSent, onOptions, accent, className, style }) => {
  const t = useT();
  const song = songs[index];
  const at = regiaHere(regia, song, cued, sync);
  const justBack = useJustBack(regia);
  const state = regiaTransport({
    here: at.here,
    status: regia.status,
    silenced: !!regia.silenced,
    comeback: regia.comeback,
    justBack,
    synced: at.synced,
    canPause: !!sync?.pause,
    paused: at.paused,
    counting: !!sync?.counting,
  });
  // (Not the song picked: a row, then Play, as fast as one likes.)
  const noStray = useNoStrayTaps([justBack, regia.silenced, regia.status === 'playing', regia.status === 'loading', sync?.songId, !!sync?.paused, !!sync?.counting].join());
  if (!song) return null;
  // The track is over: Play goes on with the next song, never the same one again.
  const on = state.kind === 'play' && !cued && at.loaded && regia.status === 'ended' && regia.nextIndex != null && songs[regia.nextIndex] ? regia.nextIndex : index;
  const send = () => {
    // The same Play as Live (the playhead starts); else the file alone.
    if (!sync?.play(on)) void regia.play(on);
    onSent?.();
  };
  const fileAlone = regia.status === 'paused' && at.here;
  const pause = () => {
    if (at.synced && sync?.pause) sync.pause();
    else void regia.pause();
  };
  const stops = state.kind === 'stop' || state.kind === 'paused';
  const lost = state.kind === 'silent' || state.kind === 'inSync';
  return (
    <div className={cn('bw-regia-dock shrink-0', className)} style={style} onClickCapture={noStray}>
      <StageV2Transport
        state={state}
        canPrev={canPrev}
        canNext={canNext}
        onPrev={onPrev}
        onNext={onNext}
        onPlay={state.kind === 'silent' || fileAlone ? () => void regia.toggle() : send}
        onStop={() => sync?.stop()}
        onPause={at.synced && sync?.pause ? sync.pause : () => void regia.toggle()}
        onResume={() => sync?.paused?.resume()}
        place={sync?.paused?.place || undefined}
        onFollow={() => {}}
        onStayOwn={() => {}}
        play={{
          label: fileAlone ? t('Play', { context: 'live' }) : t('Play in sync'),
          spoken: cued || on !== index ? `${t('Play in sync')} · ${t('Everyone jumps to {n} · {title}', { n: pad2(on + 1), title: songs[on].title })}` : fileAlone ? t('Play', { context: 'live' }) : t('Play in sync'),
        }}
        // With Stop beside it there is room for one line, whole.
        playHint={on !== index ? t('Next: {title}', { title: songs[on].title }) : fileAlone || canStop(regia, sync, cued) ? undefined : sync && countHint ? countHint : song.audio ? undefined : t('No audio')}
        hint={song.audio && at.loaded && regia.status === 'playing' ? t('Track + band') : undefined}
        beside={stops ? undefined : <RegiaStop regia={regia} sync={sync} cued={cued} />}
        prevAs={
          lost && (!at.synced || sync?.pause) ? (
            // The band still plays: Pause stays in reach, in the place of the song before.
            <button
              type="button"
              onClick={() => {
                haptic.medium();
                pause();
              }}
              aria-label={t('Pause')}
              className={BAR_SIDE}
            >
              <Pause className="w-6 h-6 shrink-0" aria-hidden />
              <span className="@max-[560px]:hidden" style={MONO}>{t('Pause')}</span>
            </button>
          ) : undefined
        }
        onOptions={onOptions}
        accent={accent}
      />
    </div>
  );
};
