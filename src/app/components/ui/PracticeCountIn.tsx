import React from 'react';
import { Square } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { countInAt, countInPlan, countInSounds, type CountInState, tickHushed, type CountFile } from '@/lib/countIn';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { CLICK, clickIsRight, startAudioScheduler, unlockAudio, wallNow } from '@/lib/liveAudio';
import { useHoldSound } from '@/lib/liveMode';
import { setPracticeCountIn, usePracticeCountIn } from '@/lib/practiceCountIn';
import { sayTicks, type Said } from '@/lib/track/countRight';
import { startsLate } from '@/lib/trackStart';
import { cn } from './utils';

const Chip: React.FC<{ on: boolean; onPress: () => void; children: React.ReactNode }> = ({ on, onPress, children }) => (
  <button
    type="button"
    aria-pressed={on}
    onClick={() => {
      haptic.selection();
      onPress();
    }}
    className={cn('min-h-9 px-3 rounded-full bw-label-sm whitespace-nowrap border', on ? 'bg-foreground text-background border-transparent' : 'border-border text-foreground')}
  >
    {children}
  </button>
);

/**
 * The count heard, as chosen on this device (practiceCountIn.ts). By the page, not by the card that shows it: the card
 * changes place when the menus come and go, and the count goes on. `quiet`: heard some other way (on the right, with
 * the track's click), never on both sides.
 */
export function useCountSound(state: CountInState | null, quiet = false, file: CountFile = 'none') {
  const fileRef = React.useRef(file);
  fileRef.current = file;
  const madeWith = startsLate() && state?.quiet ? file : null;
  const prefs = usePracticeCountIn();
  const plan = React.useMemo(() => (state ? countInPlan(state) : null), [state]);
  // Android's count is a file: stopped with its count, not when it is only made again (the recording began).
  const countFile = React.useRef<Said | null>(null);
  React.useEffect(
    () => () => {
      countFile.current?.stop();
      countFile.current = null;
    },
    [plan, state, prefs.sound, quiet],
  );
  // The count out loud (on by default in Practice), on this device's speaker or headphones.
  React.useEffect(() => {
    if (!state?.on || !plan || !prefs.sound || quiet) return;
    const sounds = countInSounds(plan, state, 0, { voice: null });
    const onContext = () => startAudioScheduler((from, to) => sounds.filter((s) => !tickHushed(state, s.at - state.startAt, fileRef.current) && s.at >= from - 5 && s.at <= to));
    if (!startsLate()) return onContext();
    // Android: out of a player, as the recording after it is, so the two are heard together (as Live's count).
    let off: (() => void) | undefined;
    const now = wallNow();
    countFile.current = sayTicks(
      sounds.flatMap((s, i) => {
        if (plan.events[i].go) return []; // on the one the song plays
        const its = CLICK[s.sound.kind === 'bar' ? 'bar' : 'beat'];
        const level = tickHushed(state, s.at - state.startAt, fileRef.current) ? 0 : its.gain;
        return [{ inMs: s.at - now, hz: its.hz, level, wave: 'triangle' as const }];
      }),
      !clickIsRight(),
      () => (off = onContext()),
      countFile.current,
    );
    return () => off?.();
  }, [plan, state, prefs.sound, quiet, madeWith]);
}

/** The count on screen now; felt too, as chosen on this device. */
export function useCountNow(state: CountInState | null) {
  const t = useT();
  const prefs = usePracticeCountIn();
  const plan = React.useMemo(() => (state ? countInPlan(state) : null), [state]);
  const [pos, setPos] = React.useState(() => (state && plan ? countInAt(plan, state, wallNow()) : { stage: 'done' as const, event: -1 }));
  const last = React.useRef(-2);
  const vibrate = React.useRef(prefs.vibrate);
  vibrate.current = prefs.vibrate;
  React.useEffect(() => {
    if (!state?.on || !plan) return;
    last.current = -2;
    const tick = () => {
      const p = countInAt(plan, state, wallNow());
      setPos((prev) => (prev.stage === p.stage && prev.event === p.event ? prev : p));
      if (p.event !== last.current && p.event >= 0 && p.stage !== 'done') {
        last.current = p.event;
        const e = plan.events[p.event];
        if (vibrate.current) (e.downbeat || e.go ? haptic.medium : haptic.tap)();
      }
    };
    tick();
    const id = window.setInterval(tick, 25);
    return () => window.clearInterval(id);
  }, [plan, state]);
  useHoldSound(!!state?.on); // no notification over a count

  const e = state?.on && plan && pos.event >= 0 ? plan.events[pos.event] : null;
  const total = state?.on && plan ? Math.round(plan.endAt / plan.barMs) : 0;
  return {
    done: pos.stage === 'done',
    /** 1, 2, 3, 4; nothing on the one: the song is playing. */
    number: e?.label ?? '',
    /** "Bar 1 of 2", or "Get ready" before the first count. */
    note: total > 1 ? t('Bar {n} of {total}', { n: Math.min(total, (e?.bar ?? 0) + 1), total }) : e ? '' : t('Get ready'),
  };
}

/**
 * Practice's count-in (case 48, 12-20): a strip at the top of the reader,
 * not a black full screen over the song. The count, the tempo it counts at
 * (case 68), Stop, and right there how many bars (off, 1, 2) and whether it
 * sounds or vibrates on this device. The song stays readable under it with
 * its first line already lit (LyricsViewer).
 */
export const PracticeCountInStrip: React.FC<{
  /** null: no count running (count-in off: only the choices, so it can be switched back on). */
  state: CountInState | null;
  /** The tempo it counts at (bar 1's: case 68). */
  bpm: number;
  bars: 0 | 1 | 2;
  onBars: (bars: 0 | 1 | 2) => void;
  onStop: () => void;
  accent: string;
}> = ({ state, bpm, bars, onBars, onStop, accent }) => {
  const t = useT();
  const prefs = usePracticeCountIn();
  const idle = !state?.on;
  useCountSound(state);
  const now = useCountNow(state);
  if (!idle && now.done) return null;
  return (
    <div
      data-testid="practice-countin"
      role="group"
      aria-label={t('Count-in · {bpm} BPM', { bpm: Math.round(bpm) })}
      className="shrink-0 mx-4 mb-2 rounded-[20px] bg-card text-card-foreground px-3 py-2 flex flex-col gap-2"
      style={{ boxShadow: `inset 4px 0 0 0 ${accent}` }}
    >
      {idle ? (
        <span className="bw-label-sm">{t('Count-in · {bpm} BPM', { bpm: Math.round(bpm) })}</span>
      ) : (
        <div className="flex items-center gap-3">
          <span
            data-testid="practice-countin-number"
            aria-live="off"
            className="bw-num font-semibold leading-none tabular-nums text-[32px] min-w-[2ch] text-center"
          >
            {now.number}
          </span>
          <span className="flex-1 min-w-0 flex flex-col">
            <span className="bw-label-sm truncate">{t('Count-in · {bpm} BPM', { bpm: Math.round(bpm) })}</span>
            <span className="bw-label-xs text-muted-foreground truncate">
              {now.note}
            </span>
          </span>
          <IconButton label={t('Stop the count-in')} size="sm" icon={<Square />} onClick={onStop} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t('Count-in')} className="flex flex-wrap items-center gap-1">
          <Chip on={bars === 0} onPress={() => onBars(0)}>
            {t('Count-in off')}
          </Chip>
          <Chip on={bars === 1} onPress={() => onBars(1)}>
            {t('1 bar')}
          </Chip>
          <Chip on={bars === 2} onPress={() => onBars(2)}>
            {t('2 bars')}
          </Chip>
        </div>
        <div role="group" aria-label={t('On this device')} className="flex flex-wrap items-center gap-1">
          <Chip
            on={prefs.sound}
            onPress={() => {
              unlockAudio();
              setPracticeCountIn({ sound: !prefs.sound });
            }}
          >
            {t('Sound')}
          </Chip>
          <Chip on={prefs.vibrate} onPress={() => setPracticeCountIn({ vibrate: !prefs.vibrate })}>
            {t('Vibration')}
          </Chip>
        </div>
      </div>
    </div>
  );
};
