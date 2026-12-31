import React from 'react';
import { AccText } from '@/app/components/ui/Accidentals';
import { createPortal } from 'react-dom';
import { Pause, Play, Square, Timer, X } from '@/app/components/icons';
import { regiaCueOf, type CueSong } from '@/app/components/event/useRegiaCue';
import { countedIn, planPlay, planResume } from '@/lib/playSequence';
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { firstBarBpm } from '@/lib/tempoMap';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { holding } from '@/lib/heldWrites';
import { haptic } from '@/lib/haptics';
import { useSystemBack } from '@/lib/backStack';
import { songMeter } from '@/lib/meter';
import { clickForSong } from '@/lib/stageClick';
import { startPlayhead, stopPlayhead, type PlayheadState, type Timeline } from '@/lib/playhead';
import { countInAt, countInPlan, countInSounds, GO_MS, startCountIn, stopCountIn, type CountInState, tickHushed, type CountFile } from '@/lib/countIn';
import { countInAudible, setCountInPrefs, useCountInPrefs } from '@/lib/countInPrefs';
import { CLICK, clickIsRight, startAudioScheduler, unlockAudio, wallNow } from '@/lib/liveAudio';
import { sayTicks, type Said } from '@/lib/track/countRight';
import { drumsBeforeBar1 } from '@/lib/track/plan';
import { followStartOutput } from '@/lib/trackLead';
import { startsLate } from '@/lib/trackStart';
import { currentAudioOutput, onAudioOutputChange, type AudioOutput } from '@/lib/audioOutput';
import { getCountsIn, setCountsIn, type CountsIn } from '@/lib/services/countsIn';
import { useFlag } from '@/lib/appFlags';
import type { StageClickControls } from './StageClick';
import { barOnScreen, setCountBeat, type CountBeat } from './countBeat';
import { hideCut, setCountInStrip, showCut, stopOnScreen, useCountInStrip } from './countInRoom';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { watchSize } from '@/lib/watchSize';
import { stopMusicForGood } from '@/lib/musicPlace';
import { pressedAt, usePressMoment } from '@/lib/pressMoment';
import { useLockOk } from '@/lib/liveLockLayer';

/** useStageLive().countIn */
export interface StageCountInControls {
  state: CountInState | null;
  mine: boolean;
  offset: number;
  set: (next: CountInState) => void;
}

/**
 * useStageLive().playhead. The same shape as StageFollow's
 * StageFollowPlayhead (B2): either type fits StageLiveControls.playhead.
 */
export interface StagePlayheadControls {
  state: PlayheadState | null;
  mine: boolean;
  /** Their clock minus mine (0 for my own playhead). */
  offset: number;
  set: (next: PlayheadState) => void;
  clientId: string;
}

/** The song as the count-in reads it (StageSong / WedgeSong). */
export interface CountInSong {
  id?: string;
  title?: string;
  bpm?: number | null;
  timeSignature?: string | null;
  chart?: { time?: string; sections?: { label?: string | null; bars: { text?: string }[] }[] } | null;
  countInBars?: number | null;
  pickupBeats?: number | null;
  backingTrack?: boolean | null;
  /** songs.audio_url (live v2: the track / Regia file plays from bar 1 after the count-in). */
  audio?: string | null;
  /** Live v2: where bar 1 is in the audio file (ms). */
  firstDownbeatMs?: number | null;
  /** Live v2 (part T): the file's tempo map (raw): the count-in runs at bar 1's tempo. */
  tempoMap?: unknown;
  /** The order played (raw, resolved): the count-in runs at the first played section's tempo (case 68). */
  arrangement?: unknown;
  /** songs.track_plan (raw): whether the file's own drums play before bar 1. */
  trackPlan?: unknown;
}

const KEPT = 'bw.countin.by';
const readKept = (): Record<string, CountsIn> => {
  try {
    const v = JSON.parse(localStorage.getItem(KEPT) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
};
/** On this device too: at a venue with no signal Play still does what the band chose. */
const keep = (bandId: string, by: CountsIn) => {
  try {
    localStorage.setItem(KEPT, JSON.stringify({ ...readKept(), [bandId]: by }));
  } catch {
    /* private mode */
  }
};
// The band's choice, read each time Stage opens (two screens share it): whoever leads may not be who changed it.
const chosen = new Map<string, CountsIn>();
// Bands whose last change couldn't be saved (shown until the next try).
const chosenErrors = new Set<string>();
const chosenListeners = new Set<() => void>();
/** Changed here since: what was asked before is out of date. */
let changes = 0;
const saving = new Set<string>();
onDeviceAccountLeaves(() => {
  chosen.clear();
  chosenErrors.clear();
  try {
    localStorage.removeItem(KEPT);
  } catch {
    /* private mode */
  }
});

/** Asks the band's choice and takes it; the returned function drops the answer. */
function readCountsIn(bandId: string): () => void {
  let live = true;
  const before = changes;
  void getCountsIn(bandId).then((by) => {
    // Chosen on this phone and still on its way: that is the newer one.
    if (!live || !by || before !== changes || saving.has(bandId) || chosen.get(bandId) === by) return;
    chosen.set(bandId, by);
    keep(bandId, by);
    chosenListeners.forEach((l) => l());
  });
  return () => {
    live = false;
  };
}

/**
 * In Live already: asked again when `when` changes (the sheet opens, the lead changes, the leader says it changed),
 * never in the middle of a count (after it).
 */
export function useCountsInAgain(bandId: string | undefined, when: string, counting: boolean): void {
  const seen = React.useRef(when);
  const due = React.useRef(false);
  React.useEffect(() => {
    if (seen.current !== when) due.current = true;
    seen.current = when;
    if (!bandId || counting || !due.current) return;
    due.current = false;
    const drop = readCountsIn(bandId);
    return () => {
      // A count started before the answer: asked again after it.
      drop();
      due.current = true;
    };
  }, [bandId, when, counting]);
}

/**
 * Who counts the band in (bands.count_in_by), (admins) a way to change it,
 * and whether the last change failed to save: then the old choice is back,
 * as every other phone still has it.
 */
export function useBandCountsIn(bandId: string | undefined, onSaved?: () => void): [CountsIn, (by: CountsIn) => void, boolean] {
  const [, bump] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    chosenListeners.add(bump);
    return () => void chosenListeners.delete(bump);
  }, []);
  React.useEffect(() => (bandId ? readCountsIn(bandId) : undefined), [bandId]);
  const now = (id: string): CountsIn => chosen.get(id) ?? (readKept()[id] === 'band' ? 'band' : 'app');
  const set = React.useCallback(
    (by: CountsIn) => {
      if (!bandId) return;
      const before = now(bandId);
      changes++;
      const put = (v: CountsIn) => {
        chosen.set(bandId, v);
        keep(bandId, v);
      };
      put(by);
      chosenErrors.delete(bandId);
      chosenListeners.forEach((l) => l());
      saving.add(bandId);
      void holding({ kind: 'tap', key: `countIn:${bandId}`, type: 'countIn', payload: { bandId, by } }, () => setCountsIn(bandId, by)).then(({ error }) => {
        changes++;
        saving.delete(bandId);
        if (!error) return onSaved?.();
        if (chosen.get(bandId) !== by) return;
        put(before);
        chosenErrors.add(bandId);
        chosenListeners.forEach((l) => l());
      });
    },
    [bandId, onSaved],
  );
  return [bandId ? now(bandId) : 'app', set, !!bandId && chosenErrors.has(bandId)];
}

/** Test hook. */
export const __resetCountsIn = () => {
  chosen.clear();
  chosenErrors.clear();
  saving.clear();
};

/**
 * The leader's count-in for the current song (plan §6): offered when the
 * song has a BPM, isn't played with a backing track and the stage manager
 * isn't playing it; forced from the count-in sheet otherwise. On the one the
 * playhead (Follow the tempo) starts on bar 1 and a running click carries on
 * in time.
 */
export function useCountInUi(opts: {
  countIn?: StageCountInControls;
  click?: StageClickControls;
  playhead?: StagePlayheadControls;
  song: CountInSong | null | undefined;
  isLeader: boolean;
  regiaPlaying?: boolean;
  /** Some phone is the Regia: the song's file is played by the app, so its part before bar 1 is heard whole. */
  regiaOn?: boolean;
  /** Somebody in the band counts (live v2): Play is pressed on the one, the song starts there. */
  byBand?: boolean;
  /**
   * Live v2 (plan L4): one Play. Counted in, also with a backing track
   * or the Regia's audio; the playhead starts on bar 1 and the Regia's file
   * follows it (useRegiaCue).
   */
  v2?: boolean;
}) {
  const { countIn, click, playhead, song, isLeader, regiaPlaying, regiaOn = false, byBand = false, v2 = false } = opts;
  usePressMoment(byBand && isLeader);
  // Android: a start is learned for the output in use.
  React.useEffect(followStartOutput, []);
  // The kill switch (app_flags count_in, docs/flags.md): off, no Count in and nothing counting.
  const flagOn = useFlag('count_in');
  const state = (flagOn && countIn?.state) || null;
  const offset = countIn?.offset ?? 0;
  // Counting until bar 1 (re-rendered then, so the button goes back to Count in).
  const endsAt = state?.on ? state.startAt + countInPlan(state).endAt - offset : 0;
  const [, bump] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    if (!endsAt) return;
    const id = window.setTimeout(bump, Math.max(0, endsAt - wallNow()) + 50);
    return () => window.clearTimeout(id);
  }, [endsAt]);
  const counting = !!state?.on && !!song && (state.songId == null || state.songId === song.id) && wallNow() < endsAt;
  const forceable = flagOn && !!countIn && isLeader && !!song?.bpm;
  const available = forceable && (v2 || (!song?.backingTrack && !regiaPlaying));
  /** Whether this device can count `s` in (it leads, the song has a tempo, the switch is on). */
  const canStartFor = (s: CountInSong | null | undefined) => flagOn && !!countIn && isLeader && !!s?.bpm;
  /**
   * Count `target` in (default: the current song). The stage manager's full
   * screen plays a cued song with it: the same Play as Live, so the playhead
   * starts and everyone's line and chords follow (release gate 12-03, D3).
   */
  const startFor = (target: CountInSong | null | undefined) => {
    const song = target;
    if (!flagOn || !countIn || !song?.bpm || !isLeader) return;
    unlockAudio();
    haptic.medium();
    const meter = songMeter(song);
    if (v2) {
      const args: Parameters<typeof planPlay>[0] = {
        from: playhead?.clientId ?? 'me',
        song: {
          id: song.id ?? null,
          bpm: song.bpm,
          meter,
          countInBars: song.countInBars,
          pickupBeats: song.pickupBeats,
          audio: !!song.audio || !!song.backingTrack,
          backingTrack: song.backingTrack,
          firstDownbeatMs: song.firstDownbeatMs,
          countInBpm: firstBarBpm(song, { marks: true }),
        },
        byBand,
        now: byBand ? pressedAt() : wallNow(),
        prev: { countIn: state, playhead: playhead?.state },
      };
      let plan = planPlay(args);
      // Sections in another order than the recording: the Regia plays no file, nothing to wait for.
      const filed = regiaOn && !!song.id && !!song.firstDownbeatMs && !!regiaCueOf(plan.playhead, 0, [song as CueSong]);
      if (filed) plan = planPlay({ ...args, song: { ...args.song, fileFromTop: true } });
      // Some phone plays the file, and its own drums are heard before bar 1: ours would only fight them.
      if (filed && plan.countIn.on && drumsBeforeBar1(song.trackPlan, song.audio, song)) {
        // The file is heard from its own start: a count longer than what comes before bar 1 clicks until then.
        const quietFrom = Math.max(0, Math.round(countInPlan(plan.countIn).endAt - song.firstDownbeatMs!));
        plan = { ...plan, countIn: { ...plan.countIn, quiet: true, quietFrom } };
      }
      countIn.set(plan.countIn);
      playhead?.set(plan.playhead);
      const clickRunning = !!click?.state?.on && click.mine && (click.state.songId == null || click.state.songId === song.id);
      // At bar 1's tempo, as the count (part T); from bar 1 on the click follows the playhead (clickBeatAt).
      if (clickRunning) click!.setOn(true, { ...clickForSong(firstBarBpm(song, { marks: true }) ?? song.bpm, meter), startAt: plan.countIn.on ? plan.countIn.startAt : plan.bar1At });
      return;
    }
    const next = startCountIn({
      from: playhead?.clientId ?? 'me',
      songId: song.id ?? null,
      bpm: song.bpm,
      meter,
      bars: song.countInBars,
      pickup: song.pickupBeats,
      now: wallNow(),
      prev: state,
    });
    countIn.set(next);
    const plan = countInPlan(next);
    // Follow the tempo: bar 1 of the song where the count-in ends.
    playhead?.set(startPlayhead({ from: playhead.clientId, songId: song.id ?? null, bpm: song.bpm, startAt: next.startAt + plan.endAt, prev: playhead.state }));
    // A running click keeps going, in time with the count.
    const clickOn = !!click?.state?.on && click.mine && (click.state.songId == null || click.state.songId === song.id);
    if (clickOn) click!.setOn(true, { ...clickForSong(song.bpm, meter), startAt: next.startAt });
  };
  const start = () => startFor(song);
  /** When the count-in that is a Resume starts (its seq may change as it is sent): from bar 1 too it goes back to paused. */
  const resumed = React.useRef<number | null>(null);
  /** Rehearsals: a paused song, counted in, from the start of the bar it was paused in (planResume). */
  const resume = (timeline: Timeline) => {
    const head = playhead?.state;
    if (!available || !countIn || !playhead || !head || !song || head.songId !== (song.id ?? null)) return;
    const plan = planResume({ from: playhead.clientId, state: head, timeline, countInBars: song.countInBars, byBand, now: byBand ? pressedAt() : wallNow(), prev: { countIn: state } });
    if (!plan) return;
    resumed.current = plan.countIn.startAt;
    unlockAudio();
    haptic.medium();
    countIn.set(plan.countIn);
    playhead.set(plan.playhead);
    // A running click keeps going, in time with the count.
    const clickOn = !!click?.state?.on && click.mine && (click.state.songId == null || click.state.songId === song.id);
    if (clickOn) click!.setOn(true, { ...clickForSong(plan.countIn.bpm, timeline.bars[plan.playhead.bar].meter), startAt: plan.countIn.on ? plan.countIn.startAt : plan.startAt });
  };
  const stop = () => {
    if (!countIn || !state) return;
    haptic.tap();
    countIn.set(stopCountIn(state));
    const head = playhead?.state;
    if (!head?.on) return;
    // Counting a Resume in: back to paused, in the same place.
    playhead!.set((head.bar > 0 || resumed.current === state.startAt) && countedIn(head, state) ? { ...stopPlayhead(head), hold: head.hold, paused: true } : stopPlayhead(head));
  };
  return { state, counting, available, forceable, start, resume, startFor, canStartFor, stop, mine: !!countIn?.mine };
}

/** Where the sound comes out now (native apps; null in a browser). */
function useAudioOutput(): AudioOutput | null {
  const [out, setOut] = React.useState<AudioOutput | null>(null);
  React.useEffect(() => {
    let live = true;
    void currentAudioOutput().then((o) => live && setOut(o));
    const off = onAudioOutputChange((o) => setOut(o));
    return () => {
      live = false;
      off();
    };
  }, []);
  return out;
}

/**
 * The count, on every phone: 1, 2, 3, 4 in the bar at the bottom of Live, in
 * the main button's place (StageV2, CountCell), as quiet as it can be. It
 * covers nothing, nothing moves and nothing is shown on the one. The song's
 * first line is lit meanwhile (countInRoom). Where the bar isn't on screen (a
 * sheet over it, the Duo's floor wedge) it is a low strip on top, with a Stop
 * for the leader; anyone can hide it on their own phone. Vibration and the
 * headphone sound follow this phone's choices, and so do the numbers.
 */
export const StageCountInOverlay: React.FC<React.ComponentProps<typeof CountInOverlay>> = (props) =>
  // Switched off (app_flags count_in): no countdown, whatever state is still around.
  useFlag('count_in') ? <CountInOverlay {...props} /> : null;

const CountInOverlay: React.FC<{
  state: CountInState;
  offset: number;
  /** What this phone knows of the recording (a quiet count). */
  file?: CountFile;
  title?: string;
  accent: string;
  /** Leader: Stop for everyone; others: hide here. */
  canStop: boolean;
  onStop: () => void;
  /** The column to lie over, when it isn't Live's own pane (Song only picks the wider side of the fold). */
  over?: string;
  /** `over` is beside the song (a phone on its side: the title's column), so the words keep their place. */
  aside?: boolean;
  /** Live v2: the song's first chord, under the numbers. */
  firstChord?: string | null;
}> = ({ file = 'none', state, offset, title, accent, canStop, onStop, over, aside = false, firstChord }) => {
  const lockOk = useLockOk();
  const t = useT();
  const plan = React.useMemo(() => countInPlan(state), [state]);
  const prefs = useCountInPrefs();
  const output = useAudioOutput();
  const audible = countInAudible(prefs, output);
  // Read as each tick is laid: the file may not start, or its phone be silenced, in the middle of the count.
  const fileRef = React.useRef(file);
  fileRef.current = file;
  const [phase, setPhase] = React.useState<'before' | 'count' | 'go' | 'done'>(() => countInAt(plan, state, wallNow(), offset).stage);
  const [beat, setBeat] = React.useState<CountBeat | null>(null);
  const [hiddenSeq, setHiddenSeq] = React.useState<number | null>(null);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const offsetRef = React.useRef(offset);
  offsetRef.current = offset;
  const vibrateRef = React.useRef(prefs.vibrate);
  vibrateRef.current = prefs.vibrate;
  // The count last shown (kept when the timers restart, so a count isn't buzzed twice).
  const lastRef = React.useRef(-2);

  // One timer on each beat: the number goes up and the phone buzzes. They are set again when the clock offset
  // changes: a phone whose clock runs ahead can think the count is over until the first clock reply comes in.
  React.useEffect(() => {
    if (!state.on) return;
    const sync = () => {
      const pos = countInAt(plan, state, wallNow(), offsetRef.current);
      setPhase(pos.stage);
      if (pos.stage === 'done') {
        // Gone from the screen: if it comes back, everything is said again.
        lastRef.current = -2;
        return pos;
      }
      const e = pos.event >= 0 ? plan.events[pos.event] : null;
      if (e && pos.event !== lastRef.current) {
        lastRef.current = pos.event;
        const bars = Math.round(plan.endAt / plan.barMs);
        // When this beat falls on this phone's clock: what the count means, however late the timer.
        setBeat({ label: e.label, note: bars > 1 ? t('Bar {n} of {total}', { n: e.bar + 1, total: bars }) : '', last: e.bar === bars - 1, at: Math.round(state.startAt + e.at - offsetRef.current) });
        if (vibrateRef.current) (e.downbeat || e.go ? haptic.medium : haptic.tap)();
      }
      return pos;
    };
    sync();
    const wait = (at: number) => state.startAt + at - offsetRef.current - wallNow();
    const timers = plan.events.map((ev, i) => {
      const arm = (ms: number): number =>
        window.setTimeout(() => {
          const pos = sync();
          // A hair before its beat (timer rounding): once more, right after.
          if (pos.stage === 'before' || (pos.stage !== 'done' && pos.event < i)) timers[i] = arm(1);
        }, ms);
      const ms = wait(ev.at);
      return ms > 0 ? arm(Math.ceil(ms)) : 0;
    });
    const over = wait(Math.max(plan.goAt + GO_MS, plan.endAt));
    if (over > 0) timers.push(window.setTimeout(sync, Math.ceil(over) + 1));
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [plan, state, t, offset]);

  // On two columns a song may be playing beside Live: a count is the only thing heard.
  React.useEffect(() => {
    if (state.on) stopMusicForGood();
  }, [state.on, state.seq]);

  // The count in headphones, on the shared clock. Not for a count that is over (Live opened again): the sound is
  // taken from other apps only when one is to come. Looked at on every draw: a late clock reply can bring it back.
  const toCome = !!state.on && countInSounds(plan, state, offset, { voice: null }).some((s) => s.at > wallNow() - 500);
  // On Android it is a file, which can't be moved once it plays: made again only when the leader's clock is found to be this different.
  const fileOffset = React.useRef(offset);
  if (Math.abs(offset - fileOffset.current) > 20) fileOffset.current = offset;
  const madeFor = startsLate() ? fileOffset.current : 0;
  const countFile = React.useRef<Said | null>(null);
  // Android's count is a file made ahead: made again as what is known of the recording changes.
  const madeWith = startsLate() && state.quiet ? file : null;
  // Stopped with its count (not when it is only made again).
  React.useEffect(
    () => () => {
      countFile.current?.stop();
      countFile.current = null;
    },
    [plan, state, audible, toCome],
  );
  React.useEffect(() => {
    if (!state.on || !audible || !toCome) return;
    const sounds = countInSounds(plan, state, 0, { voice: null });
    const onContext = () =>
      startAudioScheduler((from, to) =>
        sounds
          .filter((s) => !tickHushed(state, s.at - state.startAt, fileRef.current))
          .map((s) => ({ ...s, at: s.at - offsetRef.current }))
          .filter((s) => s.at >= from - 5 && s.at <= to),
      );
    if (!startsLate()) return onContext();
    let off: (() => void) | undefined;
    const now = wallNow();
    countFile.current = sayTicks(
      sounds.map((s) => {
        const its = CLICK[s.sound.kind === 'bar' ? 'bar' : 'beat'];
        // (Left unsaid as silence, so every tick keeps its place in the list.)
        const level = tickHushed(state, s.at - state.startAt, fileRef.current) ? 0 : its.gain;
        return { inMs: s.at - madeFor - now, hz: its.hz, level, wave: 'triangle' };
      }),
      // Both sides, unless the track is beside it on this phone.
      !clickIsRight(),
      () => (off = onContext()),
      countFile.current,
    );
    return () => off?.();
  }, [plan, state, audible, toCome, madeFor, madeWith]);

  // On the one the band plays: nothing left to read.
  const counts = state.on && (phase === 'before' || phase === 'count') && typeof document !== 'undefined';
  const songId = state.songId;
  // The song gets ready (its first line lit, back at its top) from the first moment, whatever shows the count;
  // a strip says where its foot is, and the song under it makes room and keeps it: nothing jumps.
  const reachedOne = React.useRef(false);
  // ("done" too: a phone in the background as the band came in never draws it.)
  reachedOne.current = phase === 'go' || phase === 'done';
  React.useLayoutEffect(() => {
    if (!counts) return;
    setCountInStrip({ songId, bottom: 0 });
    return () => setCountInStrip(null, !reachedOne.current);
  }, [counts, songId]);

  // The bar says the number, where it is on screen; looked at again as the screen changes (a sheet over it, a turn).
  // The leader's Stop is in the strip only where the transport's isn't on screen (hub 12-22: two Stops).
  const [inBar, setInBar] = React.useState(false);
  const [ownStop, setOwnStop] = React.useState(true);
  React.useLayoutEffect(() => {
    if (!counts) return;
    setCountBeat({ label: '', note: '', first: null, at: 0 });
    return () => setCountBeat(null);
  }, [counts]);
  React.useLayoutEffect(() => {
    if (!counts) return;
    const on = inBar && phase === 'count' && beat && prefs.show;
    setCountBeat(on ? { label: beat.label, note: beat.last ? '' : beat.note, first: beat.last ? firstChord ?? null : null, at: beat.at } : { label: '', note: '', first: null, at: 0 });
  }, [counts, inBar, phase, beat, prefs.show, firstChord]);
  // Not to be read here: the strip has only the leader's Stop to give, where no other is in reach.
  const strip = counts && !inBar && hiddenSeq !== state.seq && (prefs.show || (canStop && ownStop));
  const pane = usePane(strip ? over : undefined);
  const beside = aside && !!pane;
  useCountInStrip();
  const lookRef = React.useRef(() => {});
  lookRef.current = () => {
    if (!counts) return;
    const said = barOnScreen();
    setInBar(said);
    if (canStop) setOwnStop(!stopOnScreen());
    if (strip && !said && rootRef.current) hideCut(rootRef.current.getBoundingClientRect());
  };
  React.useLayoutEffect(() => lookRef.current());
  React.useEffect(() => {
    if (!counts) return;
    let frame = 0;
    const look = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        lookRef.current();
      });
    };
    const id = window.setInterval(look, 200);
    document.addEventListener('scroll', look, true);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(id);
      document.removeEventListener('scroll', look, true);
    };
  }, [counts]);
  React.useLayoutEffect(() => {
    const el = rootRef.current;
    // The bar says it: nothing over the song.
    if (counts && !strip) setCountInStrip({ songId, bottom: 0 });
    // (The bar says it: this strip goes before it is painted, and the song makes no room for it.)
    if (!strip || !el || barOnScreen()) return;
    const stop = watchSize(el, () => {
      const r = el.getBoundingClientRect();
      setCountInStrip({ songId, bottom: Math.round(r.bottom), ...(beside ? { left: Math.round(r.left), right: Math.round(r.right) } : null) });
    });
    return () => {
      stop();
      showCut();
    };
  }, [counts, strip, songId, beside]);

  if (!strip) return null;
  // (One bar: from the start, there is nothing else to say.)
  const lastBar = beat ? beat.last : plan.endAt <= plan.barMs + 1;
  const said = phase === 'before' ? t('Get ready') : beat?.last ? '' : beat?.note;
  return createPortal(
    <div {...lockOk}
      ref={rootRef}
      // Over every Live screen and its sheets (options 140, notes 165: the count is seen whatever is
      // open), under the urgent alerts (182). Its size doesn't change with the count: the song under it stays still.
      className="bw-countin fixed inset-x-0 top-0 z-[170] overflow-hidden text-white select-none"
      // Song only's column is clear of the clock and the rail already: no insets inside it.
      style={pane ? ({ left: pane.left, right: 'auto', width: pane.width, '--countin-l': '0px', '--countin-r': '0px' } as React.CSSProperties) : undefined}
      role="dialog"
      aria-modal={false}
      aria-label={title ? t('Count-in · {title}', { title }) : t('Count-in')}
      data-stage={phase}
      data-beside={beside ? '' : undefined}
    >
      <div className="bw-countin-row">
        {prefs.show && (
          <span data-testid="countin-number" data-at={beat?.at} className="bw-countin-number bw-num font-semibold leading-none tabular-nums">
            {phase === 'count' ? beat?.label : ''}
          </span>
        )}
        <div className="bw-countin-words">
          {title && <p className="bw-body font-medium truncate max-w-full">{title}</p>}
          {prefs.show && (firstChord && lastBar ? (
            <span data-countin-first className="bw-label-sm text-white/70 truncate max-w-full normal-case">
              {t('First chord')} <AccText text={firstChord} />
            </span>
          ) : (
            <span className="bw-label-sm text-white/70 truncate max-w-full" aria-hidden>{said || '\u00a0'}</span>
          ))}
        </div>
        {canStop && !ownStop ? null : (
          <button
            type="button"
            onClick={() => {
              if (canStop) onStop();
              else {
                haptic.tap();
                setHiddenSeq(state.seq);
              }
            }}
            aria-label={canStop ? t('Stop the count-in') : t('Hide on this device')}
            className={cn('bw-countin-button', canStop ? 'bg-white text-black' : 'bg-white/15 text-white')}
          >
            {canStop ? <Square className="w-5 h-5 shrink-0" aria-hidden /> : <X className="w-5 h-5 shrink-0" aria-hidden />}
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
};

/** Where the column `over` stands (left, width), while given. */
function usePane(over: string | undefined): { left: number; width: number } | null {
  const [pane, setPane] = React.useState<{ left: number; width: number } | null>(null);
  React.useLayoutEffect(() => {
    if (!over) return setPane(null);
    const measure = () => {
      const r = document.querySelector(over)?.getBoundingClientRect();
      const next = r && r.width > 0 ? { left: Math.round(r.left), width: Math.round(r.width) } : null;
      setPane((prev) => (prev?.left === next?.left && prev?.width === next?.width ? prev : next));
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('bwlayout', measure);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('bwlayout', measure);
    };
  }, [over]);
  return pane;
}

/** The leader's Count in, next to the click: starts it for the band, or stops it. Live v2: "Play" (count-in, then the song). */
export const CountInButton: React.FC<{
  counting: boolean;
  onPress: () => void;
  className?: string;
  play?: boolean;
  /** A rehearsal: the band plays this song (Pause) or is paused in it (Resume, from `place`). */
  band?: 'pause' | 'resume';
  place?: string;
  /** Somebody in the band counts: Play starts the song at once. */
  byBand?: boolean;
}> = ({ counting, onPress, className, play, band, place, byBand }) => {
  const t = useT();
  if (band)
    return (
      <button
        type="button"
        onClick={onPress}
        aria-label={band === 'pause' ? t('Pause the song for everyone') : place ? (byBand ? t('Resume from {place}', { place }) : t('Resume from {place}, counted in', { place })) : t('Resume')}
        className={cn('min-h-14 min-w-16 px-3 rounded-[20px] flex flex-col items-center justify-center leading-none bg-white/10 text-white', className)}
      >
        {band === 'pause' ? <Pause className="w-5 h-5" aria-hidden /> : <Play className="w-5 h-5" aria-hidden />}
        <span className="bw-label-xs mt-1">{band === 'pause' ? t('Pause') : t('Resume')}</span>
      </button>
    );
  const Icon = play && !counting ? Play : Timer;
  return (
    <button
      type="button"
      onClick={onPress}
      data-count-stop={counting ? '' : undefined}
      aria-label={counting ? t('Stop the count-in') : play ? (byBand ? t('Play: the song starts at once') : t('Play: count in the band, then the song starts')) : t('Count in the band')}
      className={cn('min-h-14 min-w-16 px-3 rounded-[20px] flex flex-col items-center justify-center leading-none bg-white/10 text-white', className)}
    >
      <Icon className="w-5 h-5" aria-hidden />
      <span className="bw-label-xs mt-1">{counting ? t('Stop') : play ? t('Play', { context: 'live' }) : t('Count in')}</span>
    </button>
  );
};

/** The header button that opens the count-in sheet (everyone: this phone's sound and vibration). */
export const CountInSheetButton: React.FC<{ onPress: () => void }> = ({ onPress }) => {
  const t = useT();
  const flagOn = useFlag('count_in');
  if (!flagOn) return null;
  return (
    <button
      type="button"
      onClick={() => {
        haptic.tap();
        onPress();
      }}
      aria-label={t('Count-in options')}
      title={t('Count-in options')}
      // The icon alone: only the Duo's laptop deck shows it (elsewhere it is in Options, 2.0), in one
      // row with who leads. The deck's Count in says the word.
      className="w-11 h-11 flex items-center justify-center rounded-full border border-white/30 shrink-0 text-white"
    >
      <Timer className="w-4 h-4" aria-hidden />
    </button>
  );
};

const Chip: React.FC<{ on: boolean; onPress: () => void; children: React.ReactNode; label?: string }> = ({ on, onPress, children, label }) => (
  <button
    type="button"
    aria-pressed={on}
    aria-label={label}
    onClick={() => {
      haptic.selection();
      onPress();
    }}
    className={cn('min-h-11 px-4 rounded-full bw-button-sm', on ? 'bg-white text-black' : 'border border-white/30 text-white')}
  >
    {children}
  </button>
);

const Row: React.FC<{ label: string; hint?: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void }> = ({ label, hint, checked, disabled, onChange }) => {
  const id = React.useId();
  return (
    <div className="flex items-start gap-3 py-2">
      <label htmlFor={id} className={cn('flex-1 min-w-0', disabled && 'opacity-50')}>
        <span className="block bw-body text-white">{label}</span>
        {hint && <span className="block bw-body-sm text-white/60 mt-0.5">{hint}</span>}
      </label>
      {/* Stage is always black: a switch drawn for it (the app's follows the light theme). */}
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => {
          haptic.selection();
          onChange(!checked);
        }}
        className={cn('inline-flex h-8 w-[52px] shrink-0 items-center rounded-full p-1 transition-colors disabled:opacity-40', checked ? 'bg-white' : 'bg-white/25')}
      >
        <span className={cn('block size-6 rounded-full transition-transform', checked ? 'translate-x-5 bg-black' : 'translate-x-0 bg-white')} />
      </button>
    </div>
  );
};

/**
 * The count-in sheet (the song's menu in Stage): this phone's numbers, vibration
 * and sound, who counts the band in (an admin who leads changes it), and for the leader "Count in
 * anyway" on a song played with a backing track or by the stage manager.
 */
export const CountInSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  /** Leader, when the button is hidden: why, and the forced start. */
  force?: { reason: string; start: () => void } | null;
  /** Live v2: who counts the band in, for everyone to read; `set`: an admin, while leading (`failed`: the last change wasn't saved). */
  who?: { value: CountsIn; set?: (by: CountsIn) => void; failed?: boolean } | null;
}> = ({ open, onClose, force, who }) => {
  const lockOk = useLockOk();
  const t = useT();
  const output = useAudioOutput();
  const prefs = useCountInPrefs();
  const laptop = useLaptopPose();
  // Switched off (app_flags count_in) while open: the sheet goes with its button.
  const shown = useFlag('count_in') && open;
  useSystemBack(shown, onClose);
  if (!shown || typeof document === 'undefined') return null;
  return createPortal(
    <div {...lockOk}
      className="bw-countin-sheet fixed inset-0 z-[140] flex flex-col bg-black text-white"
      role="dialog"
      aria-modal="true"
      aria-label={t('Count-in')}
    >
      {/* Laptop pose (bw-fold-form): the title and the count as the band sees it on the Display, the options on the Deck, none on the fold. */}
      <div className="bw-fold-form flex flex-col flex-1 min-h-0 w-full max-w-[560px] mx-auto px-4 gap-4 overflow-y-auto overscroll-contain">
        <div className={cn('shrink-0 bg-black', laptop && 'flex flex-col')}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="bw-h2 normal-case text-white">{t('Count-in')}</h2>
            <button type="button" onClick={onClose} aria-label={t('Close')} className="w-11 h-11 flex items-center justify-center rounded-full border border-white shrink-0">
              <X className="w-5 h-5" />
            </button>
          </div>
          {laptop && (
            <div data-countin-preview className="flex-1 min-h-0 flex flex-col items-center justify-center gap-4" style={{ paddingBottom: 'calc(var(--bw-deck-top) - var(--bw-display-h))' }}>
              <p className="bw-num font-semibold leading-none whitespace-nowrap" style={{ fontSize: 'calc(var(--bw-display-h) * 0.3)', wordSpacing: '-0.3em' }}>
                1 2 3 4
              </p>
              <p className="bw-label text-white/60">{t('How the band counts')}</p>
            </div>
          )}
        </div>
        {force && (
          <section className="flex flex-col gap-2">
            <p className="bw-body-sm text-white/70">{force.reason}</p>
            <button
              type="button"
              onClick={() => {
                onClose();
                force.start();
              }}
              className="min-h-14 rounded-[20px] bg-white text-black bw-button-sm"
            >
              {t('Count in anyway')}
            </button>
          </section>
        )}
        <section className="flex flex-col" aria-label={t('On this device')}>
          <h3 className="bw-label text-white/60 pb-1">{t('On this device')}</h3>
          <Row label={t('Show the count')} hint={t('Off: listen to it, or watch the drummer.')} checked={prefs.show} onChange={(on) => setCountInPrefs({ show: on })} />
          <Row label={t('Vibrate on every beat')} hint={t('Stronger on the first beat of the bar.')} checked={prefs.vibrate} onChange={(on) => setCountInPrefs({ vibrate: on })} />
          <div className="flex flex-col gap-2 py-2">
            <span className="bw-body text-white">{t('Sound in headphones')}</span>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('Sound in headphones')}>
              <Chip on={prefs.sound === 'off'} onPress={() => setCountInPrefs({ sound: 'off' })}>
                {t('Off', { context: 'choice' })}
              </Chip>
              <Chip
                on={prefs.sound === 'click'}
                onPress={() => {
                  unlockAudio();
                  setCountInPrefs({ sound: 'click' });
                }}
              >
                {t('Click')}
              </Chip>
            </div>
          </div>
          <Row
            label={t('Also through the phone’s speaker')}
            hint={output ? t('Off: only in headphones or in-ear monitors, never out loud.') : t('In a browser, turn this on to hear the count, also in headphones.')}
            checked={prefs.speaker}
            disabled={prefs.sound === 'off'}
            onChange={(on) => setCountInPrefs({ speaker: on })}
          />
        </section>
        {who && (
          <section className="flex flex-col gap-2" aria-label={t('For the whole band')}>
            <h3 className="bw-label text-white/60">{t('For the whole band')}</h3>
            <span className="bw-body text-white">{t('Who counts in')}</span>
            {who.set ? (
              <>
                <div className="flex flex-wrap gap-2" role="group" aria-label={t('Who counts in')}>
                  <Chip on={who.value === 'app'} onPress={() => who.set?.('app')}>
                    {t('The app')}
                  </Chip>
                  <Chip on={who.value === 'band'} onPress={() => who.set?.('band')}>
                    {t('Someone in the band')}
                  </Chip>
                </div>
                <p className="bw-body-sm text-white/60">
                  {who.value === 'band' ? t('Press Play on the one: the song starts right away.') : t('Press Play: one bar is counted, then the song starts.')}
                </p>
              </>
            ) : (
              <>
                <span className="bw-body font-semibold text-white">{who.value === 'band' ? t('Someone in the band') : t('The app')}</span>
                <p className="bw-body-sm text-white/60">{t('An admin can change it while leading.')}</p>
              </>
            )}
            {who.failed && (
              <p role="alert" className="bw-body-sm text-white">
                {t('Not saved: the band still counts in as before.')} {t('Check your connection and try again.')}
              </p>
            )}
          </section>
        )}
      </div>
    </div>,
    document.body,
  );
};
