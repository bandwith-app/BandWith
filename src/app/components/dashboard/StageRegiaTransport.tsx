/**
 * The stage manager's bar (Dec 27, "one system"): Live's own (StageV2Transport), with the player's states in its
 * main button. It is the one main Play while this device plays the band's audio, on the stage manager's own screen
 * and in Live beside the card. Play in sync sends everyone, in one line; Stop is held, and has
 * its place whatever plays.
 */
import React, { useEffect, useState } from 'react';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { regiaTransport } from '@/lib/liveTransport';
import { Pause, Square } from '@/app/components/icons';
import type { StageRegia } from '@/app/components/event/useStageRegia';
import { RegiaMixNotice } from './RegiaMixNotice';
import { HoldButton, useJustBack } from './StageRegia';
import { useNoStrayTaps } from './useNoStrayTaps';
import { BAR_SHAPE, BAR_SIDE, StageV2Transport } from './StageV2';
import type { StageSong } from './StageMode';

const MONO: React.CSSProperties = { fontFamily: 'var(--font-mono)' };
const pad2 = (n: number) => String(n).padStart(2, '0');

export interface RegiaSync {
  /**
   * Live's Play for a song (counted in, the shared playhead starts, everyone's line and chords follow, the file
   * plays on it). False when it can't (no tempo, not the leader): the file plays alone.
   */
  play: (i: number) => boolean;
  /** Ends the count or the song for everyone: only who leads has it. */
  stop?: () => void;
  /** The song the playhead runs on (null: none). */
  songId: string | null;
  counting?: boolean;
  /** Somebody in the band counts in: Resume starts at once. */
  byBand?: boolean;
  /** …and the song on screen starts as Play is pressed. */
  onTheOne?: boolean;
  /** Rehearsals, the song running: the big button pauses it for everyone, as Live's. */
  pause?: () => void;
  /** …and paused: Resume from `place`; From the top is `play`. */
  paused?: { songId: string; place: string; resume: () => void };
  /** Who leads paused the band; this device only runs the tracks. */
  bandPaused?: boolean;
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
  };
}

/** A song of the list counts, plays or is loading: its row has nothing to start. */
export const regiaBusy = (regia: StageRegia, song: { id?: string }, onAir: boolean, sync?: RegiaSync) => {
  const at = regiaHere(regia, song, !onAir, sync);
  return at.synced || (at.loaded && (regia.status === 'playing' || regia.status === 'loading'));
};

/** What the stage manager's buttons answer to: for a moment after it changes, no tap counts (the bar's, and the list's). */
export const regiaNow = (regia: StageRegia, sync?: RegiaSync) => [!!regia.silenced, regia.status === 'playing', regia.status === 'loading', sync?.songId, !!sync?.paused, !!sync?.counting].join();

/** Play for everyone, from the bar or a row: Live's own (counted in, the playhead starts); else the file alone. */
export const playForAll = (regia: StageRegia, sync: RegiaSync | undefined, i: number) => {
  // Not made yet: it goes to the card, which says so; the band isn't counted in over silence.
  if (regia.waits?.(i)) return void regia.play(i);
  if (!sync?.play(i)) void regia.play(i);
};

/** The file left part way through, to go on from there: paused, or read again since (stereo, the key) at its place. */
export const leftPaused = (regia: StageRegia) => regia.status === 'paused' || (regia.status === 'ready' && regia.positionMs > 0);

/** Something plays: Stop answers. (Paused, only beside its own song, and not the band's: that has Resume and From the top; ended, nothing is left to stop.) */
export const canStop = (regia: StageRegia, sync: RegiaSync | undefined, cued: boolean) => regia.status === 'playing' || (leftPaused(regia) && !cued && !sync?.paused) || (!!sync?.stop && (!!sync.songId || !!sync.counting));

/** Stop ends it for everyone: the band's own playhead or count, not a file sounding here alone while the band is paused. */
export const stopsAll = (sync: RegiaSync | undefined) => !!sync?.stop && !sync.paused;

/** Ends what plays: the band's playhead with the recording; for who doesn't lead, only the recording here. */
export const stopAll = (regia: StageRegia, sync: RegiaSync | undefined) => {
  const counting = !!sync?.stop && !!sync.counting;
  if (counting || sync?.songId) sync?.stop?.();
  if (!counting) void regia.stop();
};

/** Always in the same place, off when nothing plays: held, so no song is cut off by a stray tap. While it counts nothing sounds yet: a tap is enough. `main`: the one thing to do now. */
export const StopButton: React.FC<{ counting: boolean; off: boolean; onStop: () => void; main?: boolean; /** The song is over: nothing to protect, a tap stops, as Next. */ over?: boolean }> = ({ counting, off, onStop, main = false, over = false }) => {
  const t = useT();
  const tap = counting || (over && !off);
  return (
    <HoldButton
      label={counting ? t('Stop the count-in') : t('Stop')}
      hint={tap ? undefined : t('Hold to stop')}
      tap={tap}
      tells={!tap}
      still={cn(BAR_SHAPE, main ? 'bg-white' : 'bg-[#1a1a1a]')}
      data-count-stop={counting ? '' : undefined}
      disabled={off}
      onHold={onStop}
      fillClassName={main ? 'bg-black/20' : undefined}
      className={cn(BAR_SIDE, main && 'bg-white text-black', 'grow basis-auto shrink-0 min-h-14 @min-[440px]:min-h-16 min-w-14 @max-[300px]:min-w-12')}
    >
      <Square className="w-5 h-5 shrink-0" />
      <span data-stop-word className="@max-[440px]:hidden @max-[640px]:[.bw-large-text_&]:hidden" style={MONO}>{t('Stop')}</span>
    </HoldButton>
  );
};

/** The file goes quiet over this long after the band is paused (`stop` fades it). */
const FADES_FOR = 900;

/**
 * `paused`: the band's song is, so there is nothing to stop, as on Live's own bar: Resume or From the top take the file with them.
 * Only a file started here by itself since then still answers to Stop; not the one fading out, or Stop would come and go beside them.
 */
export const RegiaStop: React.FC<{ regia: StageRegia; sync?: RegiaSync; cued?: boolean; main?: boolean; over?: boolean; paused?: boolean }> = ({ regia, sync, cued = false, main, over, paused = false }) => {
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    if (!paused) return setQuiet(false);
    const t = setTimeout(() => setQuiet(true), FADES_FOR);
    return () => clearTimeout(t);
  }, [paused]);
  // (Resume counts in: Stop ends the count.)
  const off = paused && !sync?.counting ? !quiet || regia.status !== 'playing' : !canStop(regia, sync, cued);
  return <StopButton counting={!!sync?.stop && !!sync.counting} off={off} onStop={() => stopAll(regia, sync)} main={main} over={over} />;
};

/** Who a song sent gets to: everyone; with no signal, who follows by Bluetooth, or nobody. */
export type BandReach = 'all' | 'bluetooth' | 'none';

/** What Play in sync does with a song that is only cued here. `stops`: what Stop, held, would end. */
export const cueSays = (t: ReturnType<typeof useT>, reach: BandReach, stops?: string) =>
  reach === 'none'
    ? stops ? t('Play in sync starts only on this device. Hold Stop to end {title}.', { title: stops }) : t('Play in sync starts only on this device.')
    : reach === 'bluetooth'
      ? stops ? t('Play in sync brings only who follows you by Bluetooth. Hold Stop to end {title}.', { title: stops }) : t('Play in sync brings only who follows you by Bluetooth.')
      : stops ? t('Play in sync sends everyone here. Hold Stop to end {title}.', { title: stops }) : t('Play in sync sends everyone here.');

export const RegiaTransport: React.FC<{
  regia: StageRegia;
  songs: readonly StageSong[];
  /** The song looked at, and whether it is only cued here. */
  index: number;
  cued?: boolean;
  reach?: BandReach;
  sync?: RegiaSync;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  /** A song plays: Prev and Next are held. */
  held?: boolean;
  told?: boolean;
  /** The song on the band is over by its own line, nothing sounding. */
  over?: boolean;
  /** It is said beside the song: not here again. */
  saysEnd?: boolean;
  /** Changes when the song looked at changed by itself: no tap already on its way counts. */
  guard?: string;
  /** Play sent everyone to a song. */
  onSent?: () => void;
  onOptions?: () => void;
  accent: string;
  className?: string;
  style?: React.CSSProperties;
}> = ({ regia, songs, index, cued = false, reach = 'all', sync, canPrev, canNext, onPrev, onNext, held, told, over = false, saysEnd = false, guard, onSent, onOptions, accent, className, style }) => {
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
    over: over && !cued,
  });
  // (Not the song picked: a row, then Play, as fast as one likes.)
  const noStray = useNoStrayTaps([justBack, regiaNow(regia, sync), guard].join());
  if (!song) return null;
  // The track is over: Play goes on with the next song, never the same one again.
  const on = state.kind === 'play' && !cued && at.loaded && regia.status === 'ended' && regia.nextIndex != null && songs[regia.nextIndex] ? regia.nextIndex : index;
  const send = () => {
    playForAll(regia, sync, on);
    onSent?.();
  };
  // (The band paused: its button is From the top, for everyone. The file alone started, and the band stayed paused.)
  const fileAlone = leftPaused(regia) && at.here && !at.paused;
  // No signal: nobody hears Play but this device, and it says so before the press (walk 14b: "Play in sync", with the band in silence).
  const alone = reach === 'none' && !cued;
  // Its file isn't made yet: Play waits, and the line over the bar says so and offers the file as it is.
  const waits = state.kind === 'play' && regia.waits?.(on);
  const again = over && at.synced && on === index;
  const preparing = waits && regia.mix?.state === 'preparing';
  const pause = () => {
    if (at.synced && sync?.pause) sync.pause();
    else void regia.pause();
  };
  const lost = state.kind === 'silent' || state.kind === 'inSync';
  return (
    <div className={cn('bw-regia-dock shrink-0', className)} style={style} onClickCapture={noStray}>
      <RegiaMixNotice regia={regia} className="px-3 pb-2" />
      <StageV2Transport
        state={state}
        canPrev={canPrev}
        canNext={canNext}
        onPrev={onPrev}
        onNext={onNext}
        held={held}
        told={told}
        at={index}
        onPlay={state.kind === 'silent' || fileAlone ? () => void regia.toggle() : waits ? () => void regia.play(on) : send}
        onPause={at.synced && sync?.pause ? sync.pause : () => void regia.toggle()}
        onResume={() => sync?.paused?.resume()}
        place={sync?.paused?.place || undefined}
        byBand={sync?.byBand}
        onFollow={() => {}}
        onStayOwn={() => {}}
        play={{
          again,
          label: preparing ? t('Preparing…') : again ? t('From the top') : fileAlone || alone ? t('Play', { context: 'live' }) : t('Play in sync'),
          spoken: preparing ? t('Preparing…') : cued || on !== index ? [alone ? t('Play', { context: 'live' }) : t('Play in sync'), reach === 'all' ? t('Everyone jumps to {n} · {title}', { n: pad2(on + 1), title: songs[on].title }) : `${pad2(on + 1)} · ${songs[on].title} · ${cueSays(t, reach)}`].join(' · ') : fileAlone ? t('Play', { context: 'live' }) : alone ? `${again ? t('From the top') : t('Play', { context: 'live' })} · ${t('Only here')}` : t('Play in sync'),
        }}
        playRoom={t('Play in sync')}
        // One line; but for a song that isn't the one on screen (in Live, its track over): then which one.
        playHint={on !== index ? [alone && t('Only here'), t('Next: {title}', { title: songs[on].title })].filter(Boolean).join(' · ') : over && at.synced && !saysEnd && !alone ? t('End of the song') : sync?.bandPaused && !cued ? t('Paused') : alone ? t('Only here') : undefined}
        onTheOne={on === index && sync?.onTheOne && !fileAlone ? t('Press on the one') : undefined}
        beside={<RegiaStop regia={regia} sync={sync} cued={cued} main={state.kind === 'going'} over={over && at.synced} paused={at.paused} />}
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
              <Pause data-pause-sign className="w-6 h-6 shrink-0" aria-hidden />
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
