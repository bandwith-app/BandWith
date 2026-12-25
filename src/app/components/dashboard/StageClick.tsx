import React from 'react';
import { Capacitor } from '@capacitor/core';
import { clickBeatAt, clickForSong, type ClickFollow, type ClickState } from '@/lib/stageClick';
import { songMeter } from '@/lib/meter';
import { haptic } from '@/lib/haptics';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';

const nowMs = () => performance.timeOrigin + performance.now();

/** The roundest the screen's corners get, so the glow follows the device's edge: a phone's more than a tablet's. */
const screenRadius = () => {
  const platform = Capacitor.getPlatform();
  if (platform !== 'ios' && platform !== 'android') return 0;
  if (Math.min(window.screen.width, window.screen.height) >= 600) return 20;
  return platform === 'ios' ? 62 : 40;
};

const WIDTH = 'var(--bw-click-width, 14px)';
/**
 * The shape of the light: four strips, and four corners whose inside is a curve and whose outside
 * goes on to the glass. A square inside left no light at all where the screen curves, and a corner
 * less round than `radius` is only better filled, never cut.
 */
export function edgeMask(radius: number): string {
  const r = radius > 0 ? `${radius}px` : WIDTH;
  const corner = (inner: string, at: string) => `radial-gradient(circle at ${inner}, transparent calc(${r} - ${WIDTH}), #000 calc(${r} - ${WIDTH} + 0.5px)) ${at} / ${r} ${r} no-repeat`;
  const strip = (size: string, at: string) => `linear-gradient(#000 0 0) ${at} / ${size} no-repeat`;
  const long = `calc(100% - 2 * ${r} + 1px)`;
  return [
    corner('100% 100%', '0 0'),
    corner('0 100%', '100% 0'),
    corner('100% 0', '0 100%'),
    corner('0 0', '100% 100%'),
    strip(`${long} ${WIDTH}`, '50% 0'),
    strip(`${long} ${WIDTH}`, '50% 100%'),
    strip(`${WIDTH} ${long}`, '0 50%'),
    strip(`${WIDTH} ${long}`, '100% 50%'),
  ].join(', ');
}

const prefersReducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * The visual metronome: a glow around the screen's edge that flashes on each
 * beat, brighter on the first beat of the bar, fading in between (like the
 * edge light of a voice assistant). It never takes a tap: the stage stays
 * usable underneath. Drawn with requestAnimationFrame straight on the
 * element, so React doesn't re-render 60 times a second.
 */
export const StageClickFrame: React.FC<{
  state: ClickState;
  offset: number;
  accent: string;
  onDone?: () => void;
  zIndex?: number;
  /** Live v2 (part T): the song and its playhead, so the click follows a track whose tempo changes (clickBeatAt). */
  follow?: ClickFollow | null;
  /** At its widest, px: a page whose words start near the edge keeps them clear of it. */
  width?: number;
}> = ({ state, offset, accent, onDone, zIndex = 60, follow, width = 20 }) => {
  const ring = React.useRef<HTMLDivElement>(null);
  const doneRef = React.useRef(onDone);
  doneRef.current = onDone;
  const followRef = React.useRef(follow);
  followRef.current = follow;

  React.useEffect(() => {
    const el = ring.current;
    if (!el) return;
    const still = prefersReducedMotion();
    let raf = 0;
    const draw = () => {
      const pos = clickBeatAt(state, nowMs(), offset, followRef.current);
      if (pos.done) {
        el.style.opacity = '0';
        doneRef.current?.();
        return;
      }
      if (pos.beat < 0) {
        el.style.opacity = '0';
      } else {
        // Flash, then fade over the beat; the downbeat flashes brighter,
        // the small ticks inside a 6/8 or 7/8 beat only faintly.
        const peak = pos.downbeat ? 1 : pos.onBeat ? 0.7 : 0.28;
        const level = Math.min(1, 0.12 + peak * Math.exp(-pos.phase * 5));
        el.style.opacity = level.toFixed(3);
        el.style.setProperty('--bw-click-width', `${((pos.downbeat ? 20 : pos.onBeat ? 14 : 8) * width) / 20}px`);
        if (!still) el.style.setProperty('--bw-click-turn', `${((pos.beat + pos.phase) * 45) % 360}deg`);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [state, offset, width]);

  const mask = React.useMemo(() => edgeMask(screenRadius()), []);
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0" style={{ zIndex }}>
      <div
        ref={ring}
        className="absolute inset-0 transition-none"
        style={
          {
            opacity: 0,
            background: `conic-gradient(from var(--bw-click-turn, 0deg), ${accent}, #7dd3fc, #f0abfc, ${accent})`,
            WebkitMask: mask,
            mask,
            filter: 'blur(5px) saturate(1.4)',
            willChange: 'opacity',
          } as React.CSSProperties
        }
      />
    </div>
  );
};

/** Stage mode's click controls (useStageLive().click). */
export interface StageClickControls {
  state: ClickState | null;
  mine: boolean;
  offset: number;
  setOn: (on: boolean, opts?: { bpm: number; beats: number; bars?: number | null; groups?: number[] | null; startAt?: number }) => void;
}

/**
 * What the click looks like on this phone for the current song: running,
 * hidden here, finished (a count-in), and what the button does. Shared by
 * Stage mode and the floor wedge (Laptop pose).
 */
export function useStageClickUi(
  click: StageClickControls | undefined,
  song: { id?: string; bpm?: number | null; timeSignature?: string | null; chart?: { time?: string; sections?: { bars: { text?: string }[] }[] } | null } | null | undefined,
) {
  const state = click?.state ?? null;
  const running = !!state?.on && !!song && (state.songId == null || state.songId === song.id);
  const [hidden, setHidden] = React.useState(false);
  const [done, setDone] = React.useState<number | null>(null);
  // A new click (or a new song) shows again.
  React.useEffect(() => setHidden(false), [state?.seq, state?.from]);
  const show = running && !hidden && done !== state?.seq;
  const press = () => {
    haptic.tap();
    if (!click) return;
    if (running && !click.mine) return setHidden((h) => !h);
    if (running) return click.setOn(false);
    if (song?.bpm) click.setOn(true, clickForSong(song.bpm, songMeter(song)));
  };
  const onDone = () => {
    if (state) setDone(state.seq);
  };
  return { state, running, hidden, show, press, onDone, following: running && !!click && !click.mine };
}

/**
 * Stage mode's click button, between Prev and Next: the song's BPM; tap to
 * start or stop. For the leader it runs on every phone in Stage mode; for
 * the others it hides or shows the leader's click on this phone, or runs one
 * of their own.
 */
export const StageClickButton: React.FC<{
  bpm?: number;
  running: boolean;
  /** The click is the leader's, shown on this phone. */
  following: boolean;
  hidden: boolean;
  onPress: () => void;
  accent: string;
}> = ({ bpm, running, following, hidden, onPress, accent }) => {
  const t = useT();
  const lit = running && !hidden;
  // "Beat light", not "Click" (audit 12-15 C-8): musicians read "Click" as
  // a sound, and this is a light around the screen's edge.
  const label = !bpm && !running ? t('No BPM for this song') : following ? (hidden ? t('Show the beat light') : t('Hide the beat light on this device')) : running ? t('Stop the beat light') : t('Start the beat light');
  return (
    <button
      type="button"
      disabled={!bpm && !running}
      onClick={onPress}
      aria-pressed={lit}
      aria-label={`${label}${bpm ? ` · ${bpm} BPM` : ''}`}
      className={cn('min-h-14 min-w-16 px-3 rounded-[20px] flex flex-col items-center justify-center leading-none disabled:opacity-40', lit ? 'text-black' : 'bg-white/10 text-white')}
      style={lit ? { backgroundColor: accent } : undefined}
    >
      {bpm ? <span className="bw-num text-[18px] font-semibold">{bpm}</span> : null}
      <span className={cn('bw-label-xs', bpm && 'mt-1')}>{!bpm && !running ? t('No BPM') : following && hidden ? t('Hidden') : t('Beat light')}</span>
    </button>
  );
};
