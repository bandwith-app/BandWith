import React from 'react';
import type { MonoSound } from '@/lib/audioDecode';
import { unlockAudio } from '@/lib/liveAudio';
import { useHoldSound } from '@/lib/liveMode';
import { playSong, type Playing, type SoundPlan } from '@/lib/songSound';
import { openSound, whyNot, type NotHeard } from '@/lib/tempoFinder/listen';

export interface SongSound {
  sound: MonoSound | null;
  opening: boolean;
  /** Why it can't be heard. */
  why: NotHeard | null;
  /** ms */
  duration: number;
  /** Reads the recording, once for all that needs it. Null: it can't (`why`). */
  open: () => Promise<MonoSound | null>;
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
export function useSongSound(source: File | string | null): SongSound {
  const [state, setState] = React.useState<{ sound: MonoSound | null; opening: boolean; why: NotHeard | null }>({ sound: null, opening: false, why: null });
  const [playing, setPlaying] = React.useState<string | null>(null);
  useHoldSound(!!playing);
  const opened = React.useRef<Promise<MonoSound | null> | null>(null);
  const now = React.useRef<{ run: Playing | null; plan: SoundPlan } | null>(null);
  const turn = React.useRef(0);

  const stop = React.useCallback(() => {
    turn.current++;
    now.current?.run?.stop();
    now.current = null;
    setPlaying(null);
  }, []);
  // Another file: what was open is not it.
  const id = typeof source === 'string' ? source : source ? `${source.name}:${source.size}` : null;
  // On the way out, so what a part of the page opens for the next file as it appears stays open.
  React.useEffect(
    () => () => {
      opened.current = null;
      setState({ sound: null, opening: false, why: null });
      stop();
    },
    [id, stop],
  );

  const open = React.useCallback(() => {
    if (!source) return Promise.resolve(null);
    if (opened.current) return opened.current;
    setState({ sound: null, opening: true, why: null });
    const mine: Promise<MonoSound | null> = openSound(source).then(
      (sound) => {
        if (opened.current === mine) setState({ sound, opening: false, why: null });
        return sound;
      },
      (e: unknown) => {
        if (opened.current === mine) {
          opened.current = null; // Asked again, it tries again.
          setState({ sound: null, opening: false, why: whyNot(e) });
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
