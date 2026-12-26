import React from 'react';
import { onOutsideStop } from '@/lib/outsideSound';
import type { MonoSound } from '@/lib/audioDecode';
import { unlockAudio } from '@/lib/liveAudio';
import { useHoldSound } from '@/lib/liveMode';
import { playSong, type Playing, type SoundPlan } from '@/lib/songSound';
import { openSound, SoundError, whyNot, type NotHeard } from '@/lib/tempoFinder/listen';

export interface SongSound {
  sound: MonoSound | null;
  opening: boolean;
  /** Why it can't be heard. */
  why: NotHeard | null;
  /** Over 15 minutes: not opened by itself, and asked for, only its start (`sound.startOnly`), or not even that (`why`). */
  long: boolean;
  /** ms */
  duration: number;
  /** Reads the recording, once for all that needs it. Null: it can't (`why`). `look`: nobody asked, it is only to draw it. */
  open: (look?: boolean) => Promise<MonoSound | null>;
  /** What is playing now, by the name it was started with. */
  playing: string | null;
  /** Called in the tap: `plan` is asked for once the recording is there, with how long it is (`alone`: it doesn't need it). */
  play: (name: string, plan: (duration: number) => SoundPlan | null | Promise<SoundPlan | null>, alone?: boolean) => void;
  stop: () => void;
  /** Where the recording is, ms (null: it isn't playing). */
  at: () => number | null;
}

const lengthOf = (s: MonoSound) => (s.samples.length / s.sampleRate) * 1000;

/** The song's recording in the editor: opened once, one thing playing at a time. */
const CLOSED = { sound: null, opening: false, why: null, long: false };

export function useSongSound(source: File | string | null): SongSound {
  const [state, setState] = React.useState<{ sound: MonoSound | null; opening: boolean; why: NotHeard | null; long: boolean }>(CLOSED);
  const [playing, setPlaying] = React.useState<string | null>(null);
  useHoldSound(!!playing);
  const opened = React.useRef<Promise<MonoSound | null> | null>(null);
  const now = React.useRef<{ run: Playing | null; plan: SoundPlan } | null>(null);
  const turn = React.useRef(0);
  /** It was looked at, and it is long: asked for now, its start is opened. */
  const looked = React.useRef(false);

  const stop = React.useCallback(() => {
    turn.current++;
    now.current?.run?.stop();
    now.current = null;
    setPlaying(null);
  }, []);
  // Live opens beside it, or counts a song in.
  React.useEffect(() => onOutsideStop(stop), [stop]);
  // Another file: what was open is not it.
  const id = typeof source === 'string' ? source : source ? `${source.name}:${source.size}` : null;
  // On the way out, so what a part of the page opens for the next file as it appears stays open.
  React.useEffect(
    () => () => {
      opened.current = null;
      looked.current = false;
      setState(CLOSED);
      stop();
    },
    [id, stop],
  );

  const open = React.useCallback((look = false): Promise<MonoSound | null> => {
    if (!source) return Promise.resolve(null);
    // Asked for while it was only being looked at: then its start, if it is long.
    if (opened.current) return look ? opened.current : opened.current.then((sound) => sound ?? (looked.current ? open() : null));
    if (look && looked.current) return Promise.resolve(null);
    setState((was) => ({ ...CLOSED, opening: true, long: was.long }));
    const mine: Promise<MonoSound | null> = openSound(source, { whole: look }).then(
      (sound) => {
        if (opened.current === mine) setState({ sound, opening: false, why: null, long: !!sound.startOnly });
        return sound;
      },
      (e: unknown) => {
        if (opened.current === mine) {
          opened.current = null; // Asked again, it tries again.
          const why = whyNot(e);
          looked.current = e instanceof SoundError && e.startOnly;
          setState({ sound: null, opening: false, why: looked.current ? null : why, long: why === 'long' });
        }
        return null;
      },
    );
    opened.current = mine;
    return mine;
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const play = (name: string, plan: Parameters<SongSound['play']>[1], alone = false) => {
    stop();
    unlockAudio(); // in the tap itself: iOS gives sound to nothing else
    const mine = turn.current;
    setPlaying(name);
    void (async () => {
      const sound = alone ? null : await open();
      const what = sound || alone ? await plan(sound ? lengthOf(sound) : 0) : null;
      if (turn.current !== mine) return;
      const run = what && playSong(what, sound?.buffer ?? null, stop);
      if (!what || !run) return stop();
      now.current = { run, plan: what };
    })();
  };

  return {
    ...state,
    duration: state.sound ? lengthOf(state.sound) : 0,
    open,
    playing,
    play,
    stop,
    at: () => {
      const p = now.current;
      if (!p?.run || p.plan.fileAt == null) return null;
      const ms = p.run.now() - p.plan.fileAt;
      return ms >= 0 ? ms : null;
    },
  };
}
