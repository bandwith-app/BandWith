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
import { countInAt, countInPlan, countInSounds, GO_MS, startCountIn, stopCountIn, type CountInState, type CountInStyle } from '@/lib/countIn';
import { countInAudible, setCountInPrefs, useCountInPrefs } from '@/lib/countInPrefs';
import { startAudioScheduler, unlockAudio, wallNow } from '@/lib/liveAudio';
import { currentAudioOutput, onAudioOutputChange, type AudioOutput } from '@/lib/audioOutput';
import { getCountInStyle, setCountInStyle } from '@/lib/services/countInStyle';
import { useFlag } from '@/lib/appFlags';
import type { StageClickControls } from './StageClick';
import { hideCut, setCountInAhead, setCountInStrip, showCut, stopOnScreen, useCountInStrip } from './countInRoom';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { watchSize } from '@/lib/watchSize';
import { stopMusicForGood } from '@/lib/musicPlace';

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
}

// The band's direction, read once per band while Stage is open (two screens share it).
const styles = new Map<string, CountInStyle>();
// Bands whose last change couldn't be saved (shown until the next try).
const styleErrors = new Set<string>();
const styleListeners = new Set<() => void>();
onDeviceAccountLeaves(() => {
  styles.clear();
  styleErrors.clear();
});

/**
 * The band's count-in direction (bands.count_in_style), (admins) a way to
 * change it, and whether the last change failed to save: then the old
 * direction is back, as every other phone still has it.
 */
export function useBandCountInStyle(bandId: string | undefined): [CountInStyle, (s: CountInStyle) => void, boolean] {
  const [, bump] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    styleListeners.add(bump);
    return () => void styleListeners.delete(bump);
  }, []);
  React.useEffect(() => {
    if (!bandId || styles.has(bandId)) return;
    let live = true;
    void getCountInStyle(bandId).then((s) => {
      if (!live) return;
      if (!styles.has(bandId)) styles.set(bandId, s);
      styleListeners.forEach((l) => l());
    });
    return () => {
      live = false;
    };
  }, [bandId]);
  const set = React.useCallback(
    (s: CountInStyle) => {
      if (!bandId) return;
      const before = styles.get(bandId) ?? 'down';
      styles.set(bandId, s);
      styleErrors.delete(bandId);
      styleListeners.forEach((l) => l());
      void holding({ kind: 'tap', key: `countIn:${bandId}`, type: 'countIn', payload: { bandId, style: s } }, () => setCountInStyle(bandId, s)).then(({ error }) => {
        if (!error || styles.get(bandId) !== s) return;
        styles.set(bandId, before);
        styleErrors.add(bandId);
        styleListeners.forEach((l) => l());
      });
    },
    [bandId],
  );
  return [(bandId && styles.get(bandId)) || 'down', set, !!bandId && styleErrors.has(bandId)];
}

/** Test hook. */
export const __resetCountInStyles = () => {
  styles.clear();
  styleErrors.clear();
};

/**
 * The leader's count-in for the current song (plan §6): offered when the
 * song has a BPM, isn't played with a backing track and the stage manager
 * isn't playing it; forced from the count-in sheet otherwise. At GO the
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
  style: CountInStyle;
  /**
   * Live v2 (plan L4): one Play. Always counted in, also with a backing track
   * or the Regia's audio; the playhead starts on bar 1 and the Regia's file
   * follows it (useRegiaCue).
   */
  v2?: boolean;
}) {
  const { countIn, click, playhead, song, isLeader, regiaPlaying, regiaOn = false, style, v2 = false } = opts;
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
        style,
        now: wallNow(),
        prev: { countIn: state, playhead: playhead?.state },
      };
      let plan = planPlay(args);
      // Sections in another order than the recording: the Regia plays no file, nothing to wait for.
      if (regiaOn && song.id && song.firstDownbeatMs && regiaCueOf(plan.playhead, 0, [song as CueSong])) plan = planPlay({ ...args, song: { ...args.song, fileFromTop: true } });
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
      style,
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
    const plan = planResume({ from: playhead.clientId, state: head, timeline, countInBars: song.countInBars, style, now: wallNow(), prev: { countIn: state } });
    if (!plan) return;
    resumed.current = plan.countIn.startAt;
    unlockAudio();
    haptic.medium();
    countIn.set(plan.countIn);
    playhead.set(plan.playhead);
    // A running click keeps going, in time with the count.
    const clickOn = !!click?.state?.on && click.mine && (click.state.songId == null || click.state.songId === song.id);
    if (clickOn) click!.setOn(true, { ...clickForSong(plan.countIn.bpm, timeline.bars[plan.playhead.bar].meter), startAt: plan.countIn.startAt });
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

const prefersReducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * The count, a strip on top of Live on every phone (portalled to <body>;
 * owner 12-22: "not only in Practice, in rehearsals and gigs too"): a big
 * number per beat with a line that fills bar by bar, small dots for the
 * eighths of 6/8 or 7/8, then GO. The song stays readable under it, its first
 * line already lit (countInRoom). Drawn with requestAnimationFrame straight
 * on the elements. The leader can Stop it for everyone; anyone can hide it
 * on their own phone. Vibration and the headphone sound follow this
 * phone's choices.
 */
export const StageCountInOverlay: React.FC<React.ComponentProps<typeof CountInOverlay>> = (props) =>
  // Switched off (app_flags count_in): no countdown, whatever state is still around.
  useFlag('count_in') ? <CountInOverlay {...props} /> : null;

const CountInOverlay: React.FC<{
  state: CountInState;
  offset: number;
  title?: string;
  accent: string;
  /** Leader: Stop for everyone; others: hide here. */
  canStop: boolean;
  onStop: () => void;
  /** Nothing to read under it (no lyrics or chart, the floor wedge): the count takes the room. */
  roomy?: boolean;
  /** The column to lie over, when it isn't Live's own pane (Song only picks the wider side of the fold). */
  over?: string;
  /** `over` is beside the song (a phone on its side: the title's column), so the words keep their place. */
  aside?: boolean;
  /** Live v2: the song's first chord, shown big on the last beat ("First chord B♭7"). */
  firstChord?: string | null;
}> = ({ state, offset, title, accent, canStop, onStop, roomy = false, over, aside = false, firstChord }) => {
  const t = useT();
  const plan = React.useMemo(() => countInPlan(state), [state]);
  const prefs = useCountInPrefs();
  const output = useAudioOutput();
  const audible = countInAudible(prefs, output);
  const [phase, setPhase] = React.useState<'before' | 'count' | 'go' | 'done'>(() => countInAt(plan, state, wallNow(), offset).stage);
  const [hiddenSeq, setHiddenSeq] = React.useState<number | null>(null);
  const numRef = React.useRef<HTMLSpanElement>(null);
  const barRef = React.useRef<HTMLDivElement>(null);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const dotsRef = React.useRef<HTMLDivElement>(null);
  const subRef = React.useRef<HTMLSpanElement>(null);
  const flashRef = React.useRef<HTMLDivElement>(null);
  const firstRef = React.useRef<HTMLDivElement>(null);
  const offsetRef = React.useRef(offset);
  offsetRef.current = offset;
  const vibrateRef = React.useRef(prefs.vibrate);
  vibrateRef.current = prefs.vibrate;
  // The count last shown (kept when the loop restarts, so a count isn't buzzed twice).
  const lastRef = React.useRef(-2);

  // Draw every frame; buzz on each new count. It stops once the count is over
  // on this phone's clock, and starts again when the clock offset changes: a
  // phone whose clock runs ahead can think the count is over until the first
  // clock reply comes in.
  React.useEffect(() => {
    if (!state.on) return;
    const still = prefersReducedMotion();
    // GO is gone within a beat (a fast song's beat is shorter than GO_MS): the lyrics are back at once.
    const goIdx = plan.events.findIndex((e) => e.go);
    const beatMs = goIdx > 0 ? plan.events[goIdx].at - plan.events[goIdx - 1].at : GO_MS;
    const goFade = GO_MS / Math.max(1, Math.min(GO_MS, beatMs));
    let raf = 0;
    let lastStage = '';
    // Where the count is now: its stage, and on a new count its number, bar
    // line, dots and buzz. Run by every frame and by a timer on each beat (see
    // below), whichever comes first; the other one finds the count already up.
    const sync = () => {
      const last = lastRef.current;
      const pos = countInAt(plan, state, wallNow(), offsetRef.current);
      if (pos.stage !== lastStage) {
        lastStage = pos.stage;
        setPhase(pos.stage);
      }
      if (pos.stage === 'done') {
        // Gone from the screen: if it comes back, everything is drawn again.
        lastRef.current = -2;
        return pos;
      }
      // (Right after coming back, the elements show up on the next frame.)
      if (pos.stage === 'before' && last !== -1 && subRef.current) {
        lastRef.current = -1;
        subRef.current.textContent = t('Get ready');
      }
      const e = pos.event >= 0 ? plan.events[pos.event] : null;
      if (e && pos.event !== last && numRef.current) {
        lastRef.current = pos.event;
        if (numRef.current) {
          numRef.current.textContent = e.go ? t('GO') : e.label;
          // When this beat falls on this phone's clock: what the count means, whatever the frame rate.
          numRef.current.dataset.at = String(Math.round(state.startAt + e.at - offsetRef.current));
        }
        if (subRef.current) subRef.current.textContent = e.half ? t('Half time') : plan.endAt > plan.barMs + 1 ? t('Bar {n} of {total}', { n: e.bar + 1, total: Math.round(plan.endAt / plan.barMs) }) : '';
        if (dotsRef.current) {
          const n = e.dots > 1 ? e.dots : 0;
          dotsRef.current.replaceChildren(...Array.from({ length: n }, () => Object.assign(document.createElement('span'), { className: 'bw-countin-dot' })));
        }
        // The last beat before GO: what to play on 1.
        if (firstRef.current) firstRef.current.hidden = !(firstChord && !e.go && pos.event === goIdx - 1);
        if (subRef.current) subRef.current.hidden = !!firstRef.current && !firstRef.current.hidden;
        if (vibrateRef.current) (e.downbeat || e.go ? haptic.medium : haptic.tap)();
      }
      return pos;
    };
    const draw = () => {
      const pos = sync();
      if (pos.stage === 'done') return;
      const e = pos.event >= 0 ? plan.events[pos.event] : null;
      if (e && numRef.current && !still) {
        const s = 1 + 0.12 * Math.exp(-pos.phase * 6);
        numRef.current.style.transform = `scale(${s.toFixed(3)})`;
      }
      // The beat, out of the corner of the eye: the strip pulses on each count
      // (harder on the bar's first), then fades well before the next. The song doesn't.
      if (flashRef.current) {
        const on = e && pos.stage === 'count' && !still;
        flashRef.current.style.opacity = on ? ((e.downbeat ? 0.3 : 0.18) * Math.exp(-pos.phase * 9)).toFixed(3) : '0';
      }
      // GO: the song has started; the word only fades away.
      if (numRef.current) numRef.current.style.opacity = pos.stage === 'go' ? Math.max(0, 1 - pos.phase * goFade).toFixed(3) : '1';
      if (e && dotsRef.current && e.dots > 1) {
        const lit = Math.min(e.dots - 1, Math.floor(pos.phase * e.dots));
        Array.from(dotsRef.current.children).forEach((d, i) => ((d as HTMLElement).dataset.on = i <= lit ? '1' : '0'));
      }
      if (barRef.current) barRef.current.style.transform = `scaleX(${pos.stage === 'go' ? 1 : pos.barProgress.toFixed(3)})`;
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    // The count is the beat, not the frame rate: each number (and its buzz)
    // also goes up by a timer on its beat. A phone that draws only a frame or
    // two a second (a heavy chart behind, an old phone) used to skip a number
    // or buzz it late, with the next frame.
    const timers = plan.events.map((_, i) => {
      const arm = (ms: number): number =>
        window.setTimeout(() => {
          const pos = sync();
          // A hair before its beat (timer rounding): once more, right after.
          if (pos.stage === 'before' || (pos.stage !== 'done' && pos.event < i)) timers[i] = arm(1);
        }, ms);
      const wait = state.startAt + plan.events[i].at - offsetRef.current - wallNow();
      return wait > 0 ? arm(Math.ceil(wait)) : 0;
    });
    return () => {
      cancelAnimationFrame(raf);
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [plan, state, t, offset]);

  // On two columns a song may be playing beside Live: a count is the only thing heard.
  React.useEffect(() => {
    if (state.on) stopMusicForGood();
  }, [state.on, state.seq]);

  // The count in headphones, on the shared clock.
  React.useEffect(() => {
    if (!state.on || !audible) return;
    const sounds = countInSounds(plan, state, 0, { voice: null });
    return startAudioScheduler((from, to) =>
      sounds.map((s) => ({ ...s, at: s.at - offsetRef.current })).filter((s) => s.at >= from - 5 && s.at <= to),
    );
  }, [plan, state, audible]);

  const shown = state.on && phase !== 'done' && hiddenSeq !== state.seq && typeof document !== 'undefined';
  const pane = usePane(shown ? over : undefined);
  const beside = aside && !!pane;
  // The song under it makes room (countInRoom), and keeps it at GO: nothing jumps.
  const reachedGo = React.useRef(false);
  // ("done" too: a phone in the background across GO never draws it.)
  reachedGo.current = phase === 'go' || phase === 'done';
  const songId = state.songId;
  React.useLayoutEffect(() => {
    const el = rootRef.current;
    if (!shown || !el) return;
    const say = () => {
      const r = el.getBoundingClientRect();
      setCountInStrip({ songId, bottom: Math.round(r.bottom), ...(beside ? { left: Math.round(r.left), right: Math.round(r.right) } : null) });
    };
    const stop = watchSize(el, say);
    return () => {
      stop();
      setCountInStrip(null, !reachedGo.current);
    };
  }, [shown, songId, beside]);

  // Rows of the screen the strip would cut in half are hidden while it is up, and the leader's Stop
  // is here only where the transport's isn't on screen (hub 12-22: two Stops, half a row showing).
  // Looked at again as the screen changes under it: a sheet over the transport, a scroll, a turn.
  useCountInStrip();
  const [ownStop, setOwnStop] = React.useState(true);
  const lookRef = React.useRef(() => {});
  lookRef.current = () => {
    if (!shown || !rootRef.current) return;
    hideCut(rootRef.current.getBoundingClientRect());
    if (canStop) setOwnStop(!stopOnScreen());
  };
  React.useLayoutEffect(() => lookRef.current());
  React.useEffect(() => {
    if (!shown) return;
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
  }, [shown]);
  React.useLayoutEffect(() => (shown ? showCut : undefined), [shown]);

  if (!shown) return null;
  const go = phase === 'go';
  return createPortal(
    <div
      ref={rootRef}
      // Over every Live screen and its sheets (options 140, notes 165: the count is seen whatever is
      // open), under the urgent alerts (182). Its size doesn't change with the count: the song under it stays still. At GO
      // the band is playing: it lets every touch through and only fades.
      className={cn('bw-countin fixed inset-x-0 top-0 z-[170] overflow-hidden text-white select-none', go && 'pointer-events-none')}
      // Song only's column is clear of the clock and the rail already: no insets inside it.
      style={pane ? ({ left: pane.left, right: 'auto', width: pane.width, '--countin-l': '0px', '--countin-r': '0px' } as React.CSSProperties) : undefined}
      role="dialog"
      aria-modal={false}
      aria-label={title ? t('Count-in · {title}', { title }) : t('Count-in')}
      data-stage={phase}
      data-roomy={roomy ? '' : undefined}
      data-beside={beside ? '' : undefined}
    >
      <div ref={flashRef} data-testid="countin-flash" className="absolute inset-0 pointer-events-none" style={{ background: accent, opacity: 0 }} aria-hidden />
      <div className="bw-countin-row relative">
        <div className="bw-countin-count">
          <span
            ref={numRef}
            data-testid="countin-number"
            className="bw-countin-number bw-num font-semibold leading-none tabular-nums"
            style={{ color: go ? accent : undefined, willChange: 'transform, opacity' }}
          />
          <div ref={dotsRef} className="bw-countin-dots" aria-hidden />
        </div>
        <div className="bw-countin-words">
          {title && <p className="bw-h3 normal-case truncate max-w-full">{title}</p>}
          <span ref={subRef} className={cn('bw-label-sm text-white/70 truncate max-w-full', go && 'invisible')} aria-hidden />
          {firstChord && (
            <div ref={firstRef} data-countin-first hidden className="bw-countin-first min-w-0 leading-none">
              <span className="bw-label-xs text-white/70">{t('First chord')}</span>
              <span className="font-semibold normal-case whitespace-nowrap" style={{ color: accent, '--countin-chars': firstChord.length } as React.CSSProperties}>
                <AccText text={firstChord} />
              </span>
            </div>
          )}
        </div>
        {/* Gone at GO, its place kept: the band is playing, nothing left to stop or hide. */}
        {canStop && !ownStop ? null : go ? (
          <span aria-hidden className="bw-countin-button" />
        ) : (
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
            <span className="bw-label-xs">{canStop ? t('Stop') : t('Hide')}</span>
          </button>
        )}
      </div>
      <div className="bw-countin-bar" aria-hidden>
        <div ref={barRef} style={{ backgroundColor: accent, transform: 'scaleX(0)' }} />
      </div>
    </div>,
    document.body,
  );
};

/**
 * Live, before Play: an unseen copy of the strip says where its foot will be, and the song starts under it
 * from the first moment (countInRoom). Nothing that starts moves what is being read (2.0).
 */
export const CountInAhead: React.FC = () => (useFlag('count_in') ? <Ahead /> : null);
const Ahead: React.FC = () => {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const stop = watchSize(el, () => {
      const r = el.getBoundingClientRect();
      setCountInAhead(r.height ? Math.round(r.bottom) : null);
    });
    return () => {
      stop();
      setCountInAhead(null);
    };
  }, []);
  return createPortal(
    <div ref={ref} aria-hidden data-countin-ahead className="bw-countin-ahead fixed inset-x-0 top-0 -z-10 invisible pointer-events-none overflow-hidden">
      <div className="bw-countin-row">
        <div className="bw-countin-count">
          <span className="bw-countin-number leading-none" />
          <div className="bw-countin-dots" />
        </div>
        <div className="bw-countin-words" />
      </div>
      <div className="bw-countin-bar" />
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
  /** The band plays this song (Stop; in rehearsals Pause) or is paused in it (Resume, from `place`). */
  band?: 'stop' | 'pause' | 'resume';
  place?: string;
}> = ({ counting, onPress, className, play, band, place }) => {
  const t = useT();
  if (band)
    return (
      <button
        type="button"
        onClick={onPress}
        aria-label={band === 'stop' ? t('Stop the song for everyone') : band === 'pause' ? t('Pause the song for everyone') : place ? t('Resume from {place}, counted in', { place }) : t('Resume')}
        className={cn('min-h-14 min-w-16 px-3 rounded-[20px] flex flex-col items-center justify-center leading-none bg-white/10 text-white', className)}
      >
        {band === 'stop' ? <Square className="w-5 h-5" aria-hidden /> : band === 'pause' ? <Pause className="w-5 h-5" aria-hidden /> : <Play className="w-5 h-5" aria-hidden />}
        <span className="bw-label-xs mt-1">{band === 'stop' ? t('Stop') : band === 'pause' ? t('Pause') : t('Resume')}</span>
      </button>
    );
  const Icon = play && !counting ? Play : Timer;
  return (
    <button
      type="button"
      onClick={onPress}
      data-count-stop={counting ? '' : undefined}
      aria-label={counting ? t('Stop the count-in') : play ? t('Play: count in the band, then the song starts') : t('Count in the band')}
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
 * The count-in sheet (the song's menu in Stage): this phone's vibration and
 * sound, the band's direction (admins), and for the leader "Count in
 * anyway" on a song played with a backing track or by the stage manager.
 */
export const CountInSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  /** Leader, when the button is hidden: why, and the forced start. */
  force?: { reason: string; start: () => void } | null;
  /** Admins: the band's direction (`failed`: the last change wasn't saved). */
  style?: { value: CountInStyle; set: (s: CountInStyle) => void; failed?: boolean } | null;
  /** How the band counts, for whoever can't change it. */
  counts?: CountInStyle;
}> = ({ open, onClose, force, style, counts = style?.value ?? 'down' }) => {
  const t = useT();
  const output = useAudioOutput();
  const prefs = useCountInPrefs();
  const laptop = useLaptopPose();
  // Switched off (app_flags count_in) while open: the sheet goes with its button.
  const shown = useFlag('count_in') && open;
  useSystemBack(shown, onClose);
  if (!shown || typeof document === 'undefined') return null;
  return createPortal(
    <div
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
                {counts === 'up' ? '1 2 3 4' : '4 3 2 1'}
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
        {style && (
          <section className="flex flex-col gap-2" aria-label={t('For the whole band')}>
            <h3 className="bw-label text-white/60">{t('For the whole band')}</h3>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('How the band counts')}>
              <Chip on={style.value === 'down'} onPress={() => style.set('down')} label={t('Count down: 4 3 2 1')}>
                4 3 2 1
              </Chip>
              <Chip on={style.value === 'up'} onPress={() => style.set('up')} label={t('Count up: 1 2 3 4')}>
                1 2 3 4
              </Chip>
            </div>
            <p className="bw-body-sm text-white/60">{t('Every phone in the band counts this way.')}</p>
            {style.failed && (
              <p role="alert" className="bw-body-sm text-white">
                {t('Not saved: the band still counts the old way.')} {t('Check your connection and try again.')}
              </p>
            )}
          </section>
        )}
      </div>
    </div>,
    document.body,
  );
};
