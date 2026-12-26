import React from 'react';
import { Minus, Plus } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import { cn } from '@/app/components/ui/utils';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { waveformPeaks } from '@/lib/audioDecode';
import { moment } from '@/lib/songClock';
import { listenPlan, songBeats } from '@/lib/songSound';
import { Bar1ByEar } from './Bar1ByEar';
import { ListenButton, ROUND, Small } from './TempoCard';
import type { SongClock } from './useSongClock';
import type { SongSound } from './useSongSound';

const BARS = 150;
/** With no tempo to snap to, one step of the buttons. */
const STEP = 100;
const FINE = 10;

/** Bar 1 as it is heard: two beats before it, then the song with its click. With no beats known, only the recording. */
export const bar1Plan = ({ time, beats, bpm, lines, placed }: SongClock) => (duration: number) => {
  const at = time.bar1 ?? 0;
  const plan = listenPlan({ ...beats, bar1: time.bar1 ?? beats.segments[0]?.at ?? null }, Math.max(0, at - 2 * beatMs(lines[0]?.bpm ?? bpm)), duration);
  return placed ? plan : { ...plan, clicks: [] };
};
const beatMs = (bpm: number | null) => 60_000 / (bpm ?? 120);

/**
 * The recording around its bar 1, with the 1 to move on it: dragged, a beat at a time, or tapped as it plays.
 * Its beats are there to see, and the 1 falls on them.
 */
export const Bar1Wave: React.FC<{ clock: SongClock; sound: SongSound }> = ({ clock, sound }) => {
  const t = useT();
  const { time, beats, bpm, placed } = clock;
  const { duration } = sound;
  const box = React.useRef<HTMLDivElement>(null);
  const cursor = React.useRef<HTMLSpanElement>(null);
  const at = time.bar1 ?? 0;
  const beat = beatMs(clock.lines[0]?.bpm ?? bpm);
  const span = Math.min(12_000, Math.max(6_000, beat * 14));
  const set = time.bar1 != null;
  /** With no 1 yet, the recording from its start. */
  const home = set ? at - span * 0.3 : -span * 0.03;
  /** The part of the recording in view: it stays put while the 1 is moved in it. */
  const [from, setFrom] = React.useState(home);
  const [drag, setDrag] = React.useState<number | null>(null);
  const shown = drag ?? at;
  const playing = sound.playing === 'bar1' || sound.playing === 'song';

  React.useEffect(() => {
    if (drag == null && !playing && set && (at < from + span * 0.12 || at > from + span * 0.85)) setFrom(home);
  }, [at, set, home, drag, playing, from, span]);

  // Read as it comes into view: a long recording is not fetched for someone who only fixes a title.
  const { open } = sound;
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') return void open(true);
    const eye = new IntersectionObserver((seen) => {
      if (!seen.some((x) => x.isIntersecting)) return;
      eye.disconnect();
      void open(true);
    });
    eye.observe(el);
    return () => eye.disconnect();
  }, [open]);

  // Where it is playing: the line moves, and the view goes on with it.
  const read = React.useRef(sound.at);
  read.current = sound.at;
  React.useEffect(() => {
    if (!playing) return;
    let id = 0;
    const step = () => {
      const now = read.current();
      const el = cursor.current;
      if (el) {
        el.style.opacity = now == null ? '0' : '1';
        if (now != null) {
          if (now > from + span * 0.96 || now < from) setFrom(now - span * 0.06);
          el.style.left = `${((now - from) / span) * 100}%`;
        }
      }
      id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(id);
      if (cursor.current) cursor.current.style.opacity = '0';
    };
  }, [playing, from, span]);

  const peaks = React.useMemo(() => {
    const s = sound.sound;
    if (!s) return null;
    const per = span / BARS;
    const a = Math.max(0, Math.ceil(-from / per));
    const b = Math.min(BARS, Math.floor((duration - from) / per));
    if (b <= a) return null;
    const cut = s.samples.subarray(Math.floor(((from + a * per) * s.sampleRate) / 1000), Math.floor(((from + b * per) * s.sampleRate) / 1000));
    return { first: a, bars: waveformPeaks(cut, b - a) };
  }, [sound.sound, from, span, duration]);

  /** Where the beats fall: counted from the 1 there is, or from the first one heard. */
  const grid = React.useMemo(() => (placed ? songBeats({ ...beats, bar1: time.bar1 ?? beats.segments[0]?.at ?? 0 }, Math.max(duration, at + span)) : []), [beats, placed, time.bar1, duration, at, span]);
  const near = (ms: number, within: number) => {
    const b = grid.reduce<number | null>((best, x) => (best == null || Math.abs(x.at - ms) < Math.abs(best - ms) ? x.at : best), null);
    return b != null && Math.abs(b - ms) <= within ? b : ms;
  };
  const move = (ms: number) => clock.setTime({ ...time, bar1: Math.round(Math.min(600_000, duration || 600_000, Math.max(0, ms))) });
  const byBeat = (d: -1 | 1) => {
    haptic.tap();
    const next = grid.length ? (d > 0 ? grid.find((b) => b.at > at + 20) : [...grid].reverse().find((b) => b.at < at - 20))?.at : at + d * STEP;
    if (next != null) move(next);
  };

  const hear = bar1Plan(clock);
  // Moved while it plays: heard again from there.
  const heard = React.useRef(time.bar1);
  React.useEffect(() => {
    if (heard.current === time.bar1) return;
    heard.current = time.bar1;
    if (sound.playing === 'bar1') sound.play('bar1', hear);
  });

  const msOf = (e: React.MouseEvent) => {
    const r = box.current!.getBoundingClientRect();
    return from + ((e.clientX - r.left) / r.width) * span;
  };
  const held = React.useRef(0);
  const down = (e: React.PointerEvent) => {
    sound.stop();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    held.current = msOf(e) - at;
    setDrag(at);
  };
  const go = (e: React.PointerEvent) => {
    if (drag == null) return;
    setDrag(Math.max(0, near(msOf(e) - held.current, 90)));
  };
  const up = () => {
    if (drag == null) return;
    if (drag !== at) move(drag);
    setDrag(null);
  };
  const onKey = (e: React.KeyboardEvent) => {
    const by = { ArrowLeft: -FINE, ArrowDown: -FINE, ArrowRight: FINE, ArrowUp: FINE }[e.key];
    if (by) move(at + by);
    else if (e.key === 'PageUp') byBeat(1);
    else if (e.key === 'PageDown') byBeat(-1);
    else return;
    e.preventDefault();
  };

  const pct = (ms: number) => `${((ms - from) / span) * 100}%`;
  const inView = grid.filter((b) => b.at >= from && b.at <= from + span);

  // Too long to be drawn: by ear, whatever the app can hear of it.
  if (sound.long && !sound.sound && !sound.opening) return <Bar1ByEar clock={clock} sound={sound} />;
  // It can't be opened: the tempo card says why, once.
  if (sound.why) return time.bar1 != null ? <p className="bw-body-md">{t('Bar 1 at {time}', { time: moment(at) })}</p> : null;

  return (
    <div data-bar1 className="flex flex-col gap-3">
      {/* With no 1 yet, a touch puts it there; "This is the 1" does the same by ear, and from a keyboard. */}
      <div
        ref={box}
        className={cn('relative h-28 rounded-[16px] bg-card text-card-foreground overflow-hidden select-none', !set && peaks && 'cursor-pointer')}
        onClick={(e) => {
          if (set || !peaks) return;
          haptic.medium();
          move(near(msOf(e), 90));
        }}
      >
        {peaks ? (
          <svg viewBox={`0 0 ${BARS} 100`} preserveAspectRatio="none" className="absolute inset-x-0 bottom-3 top-9 w-full h-[calc(100%-48px)]" aria-hidden>
            {Array.from(peaks.bars, (p, i) => (
              <rect key={i} x={peaks.first + i + 0.2} width={0.6} y={50 - Math.max(1.5, p * 50)} height={Math.max(3, p * 100)} fill="currentColor" opacity={from + ((peaks.first + i) / BARS) * span < shown - 5 ? 0.28 : 0.8} />
            ))}
          </svg>
        ) : (
          <p role="status" className="absolute inset-0 flex items-center justify-center px-4 text-center bw-body-sm text-muted-foreground">
            {sound.opening && t('Opening the recording…')}
          </p>
        )}
        {inView.map((b, i) => (
          <span key={i} aria-hidden className={cn('absolute w-px bg-current', b.bar && time.bar1 != null ? 'top-7 bottom-0 opacity-60' : 'top-8 h-2 opacity-40')} style={{ left: pct(b.at) }} />
        ))}
        <span ref={cursor} aria-hidden className="absolute top-0 bottom-0 w-0.5 -ml-px bg-foreground opacity-0" />
        {peaks && set && (
          <span
            role="slider"
            tabIndex={0}
            aria-label={t('Bar 1 in the recording')}
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(shown)}
            aria-valuetext={moment(shown)}
            onPointerDown={down}
            onPointerMove={go}
            onPointerUp={up}
            onPointerCancel={() => setDrag(null)}
            onKeyDown={onKey}
            className="absolute top-0 bottom-0 w-11 -ml-[22px] cursor-grab active:cursor-grabbing touch-none outline-offset-[-2px]"
            style={{ left: pct(shown) }}
          >
            <span aria-hidden className="absolute left-1/2 -ml-px top-0 bottom-0 w-0.5 bg-foreground" />
            <span aria-hidden className="absolute left-1/2 top-0 h-7 min-w-7 -ml-3.5 rounded-b-[10px] bw-label-sm flex items-center justify-center bg-foreground text-background">
              1
            </span>
          </span>
        )}
      </div>
      {sound.sound && (
        <>
          {set ? (
            <div className="flex items-center gap-3">
              <button type="button" className={ROUND} aria-label={t('One beat earlier')} disabled={at <= 0} onClick={() => byBeat(-1)}>
                <Minus className="w-5 h-5" />
              </button>
              <output className="flex-1 min-w-0 text-center bw-body-lg" aria-live="polite">
                {t('Bar 1 at {time}', { time: moment(shown) })}
              </output>
              <button type="button" className={ROUND} aria-label={t('One beat later')} onClick={() => byBeat(1)}>
                <Plus className="w-5 h-5" />
              </button>
            </div>
          ) : (
            <p className="bw-body-lg">{t('Bar 1 isn’t set')}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <ListenButton sound={sound} name="bar1" label={set ? t('Hear bar 1') : t('Hear the recording')} plan={hear} />
            {playing && (
              <PillButton
                size="md"
                variant="dark"
                fullWidth={false}
                className="touch-manipulation"
                onClick={() => {
                  const now = sound.at();
                  if (now == null) return;
                  haptic.medium();
                  move(near(now, beat / 2));
                }}
              >
                {t('This is the 1')}
              </PillButton>
            )}
          </div>
          <Small>{set ? t('Bar 1 is where the count ends. Drag the 1 if it falls elsewhere.') : t('Play it and tap on the 1, or touch the recording where the 1 is.')}</Small>
          {sound.long && <Small>{t('This recording is longer than 15 minutes: the app listened to its first 10 minutes.')}</Small>}
        </>
      )}
    </div>
  );
};
