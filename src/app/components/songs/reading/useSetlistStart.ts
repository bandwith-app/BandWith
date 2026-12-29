import React from 'react';
import { showAppToast } from '@/lib/appToast';
import { t } from '@/lib/i18n';
import { playerState } from '@/lib/audioPlayer';
import { playPracticeSong } from '@/lib/practiceSession';
import { isFile } from '@/lib/songPage/sources';
import type { SongInSetlist } from '@/lib/songPage/inSetlist';
import { AWAY_MS, type SongPlay } from './useSongPlay';

/** Between a song's end and the next one's count: time to turn to it, and to stop it. */
export const BETWEEN_MS = 3000;
/** A song with nothing to play and nothing to read stays this long, then the setlist goes on. */
export const NOTHING_MS = 10_000;

export interface SetlistStart {
  /** `soon`: it starts in a moment. `nothing`: there is nothing to start, the next one comes in a moment. `tap`: opened from an event, it waits for `go`. */
  state: 'soon' | 'nothing' | 'tap' | null;
  /** When (Date.now), so the wait can be counted down. */
  until: number;
  /** Everything stays where it is until Play is pressed. */
  stop: () => void;
  /** Start it now. */
  go: () => void;
}

/**
 * A setlist goes from its first song to its last with no hand on the screen: each song starts by
 * itself a moment after the one before has ended. Where its own sound can't be had (no internet, a
 * link this device refuses, a player that waits for a tap) it is played without sound: nobody is there to choose.
 */
export function useSetlistStart(set: SongInSetlist | null | undefined, play: SongPlay, canPlay: boolean): SetlistStart {
  const start = set?.start ?? null;
  const n = start?.n ?? 0;
  const nothing = !!start && !canPlay && !!set?.next && !!set.goesOn;
  const [stopped, setStopped] = React.useState(0);
  const [begun, setBegun] = React.useState(0);
  const [until, setUntil] = React.useState(0);
  const due = !!start && stopped !== n && begun !== n;
  const state = !due ? null : start.tap && (canPlay || nothing) ? 'tap' : canPlay ? (start.wait ? 'soon' : null) : nothing ? 'nothing' : null;
  /** Nobody chose this song's Play: nobody is asked about it either. */
  const alone = React.useRef(false);
  const live = React.useRef({ play, set });
  live.current = { play, set };

  const go = () => {
    setBegun(n);
    const now = live.current;
    if (!canPlay) return now.set?.go(1, true);
    alone.current = !!start?.wait || !!now.set?.goesOn;
    now.play.playBar(0);
  };
  React.useEffect(() => {
    if (!due || start?.tap || (!canPlay && !nothing)) return;
    if (canPlay && !start?.wait) {
      go();
      return;
    }
    let id = 0;
    let away = 0;
    const wait = () => {
      window.clearTimeout(id);
      if (document.visibilityState !== 'hidden') {
        if (away && Date.now() - away > AWAY_MS) setStopped(n);
        else {
          const ms = canPlay ? BETWEEN_MS : NOTHING_MS;
          setUntil(Date.now() + ms);
          id = window.setTimeout(go, ms);
        }
        away = 0;
      } else if (!canPlay) go();
      else if (isFile(live.current.play.source)) {
        // The phone is locked: a count nobody sees is not given, the recording starts at once (a
        // phone may stop the page's own clock as soon as nothing is heard).
        setBegun(n);
        alone.current = true;
        playPracticeSong();
      } else away = Date.now(); // Nothing to hear: it waits for somebody to read it.
    };
    wait();
    document.addEventListener('visibilitychange', wait);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('visibilitychange', wait);
    };
  }, [n, due, canPlay, nothing]); // eslint-disable-line react-hooks/exhaustive-deps

  // Play pressed (or the song heard from elsewhere) before its time: it has started.
  const { phase } = play;
  React.useEffect(() => {
    if (due && phase !== 'stopped') setBegun(n);
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  const cannot = phase === 'error' || play.outside.tapIt;
  React.useEffect(() => {
    if (!cannot || !alone.current) return;
    alone.current = false;
    const signal = phase === 'error' && !!playerState().noSignal;
    // No signal and no song after it: nothing goes on by itself, and the page says why and what to do.
    if (signal && !live.current.set?.next) return;
    showAppToast(signal ? t('No internet, and this song isn’t saved on this device: the setlist goes on without its sound.') : t('This song’s sound can’t play here: the setlist goes on without it.'), 'info');
    live.current.play.playWith('none');
  }, [cannot]);

  return { state, until, stop: () => setStopped(n), go };
}
