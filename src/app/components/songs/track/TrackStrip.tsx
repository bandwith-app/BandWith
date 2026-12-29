/** While the backing track plays: the section, what comes next and when, and the fade. A loop in rehearsal only. */
import React from 'react';
import { Repeat, Square } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import type { SongPlay } from '@/app/components/songs/reading/useSongPlay';
import { cn } from '@/app/components/ui/utils';
import { fadePlayer, seekTo } from '@/lib/audioPlayer';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import type { Song } from '@/lib/services/songs';
import { sectionLabel } from '@/lib/songFormat';
import type { SongInSetlist } from '@/lib/songPage/inSetlist';
import { msOfTicks, ticksOfMs } from '@/lib/syncLines';
import { clockOf, meterFor, planOf, startsOf } from '@/lib/track/plan';

/** Kept pressed this long, it fades: a tap by mistake never does. */
const HOLD_MS = 600;
const FADE_MS = 4000;
const ROUND = 'border-background/40 bg-transparent text-background';

/** The strip is up: it says which part is playing, so nothing else does. Its way to pause is the page's own button. */
export const trackStripOn = (song: Song, play: SongPlay) => !!planOf(song)?.file && play.source === 'track' && (play.phase === 'playing' || play.phase === 'paused');

export const TrackStrip: React.FC<{ song: Song; play: SongPlay; set?: SongInSetlist | null }> = ({ song, play, set }) => {
  const t = useT();
  const plan = planOf(song);
  const on = trackStripOn(song, play);
  const [, draw] = React.useReducer((n: number) => n + 1, 0);
  const [loop, setLoop] = React.useState<number | null>(null);
  const [held, setHeld] = React.useState(false);
  const [fading, setFading] = React.useState(false);
  const [tip, setTip] = React.useState(false);
  const timer = React.useRef(0);
  React.useEffect(() => {
    if (!on) {
      setLoop(null);
      return;
    }
    const id = window.setInterval(draw, 120);
    return () => window.clearInterval(id);
  }, [on]);
  React.useEffect(() => {
    if (play.phase !== 'playing') setFading(false);
  }, [play.phase]);
  React.useEffect(() => () => window.clearTimeout(timer.current), []);
  React.useEffect(() => {
    if (!tip) return;
    const id = window.setTimeout(() => setTip(false), 1800);
    return () => window.clearTimeout(id);
  }, [tip]);

  const meter = meterFor({ timeSignature: song.time_signature, chart: song.chord_chart });
  const clock = plan && clockOf(plan, meter);
  const ms = play.clock().at * 1000;
  const sections = plan?.sections ?? [];
  const starts = startsOf(sections);
  /** Bars played, from bar 1. */
  const bars = clock ? ticksOfMs(ms, clock) / meter.num : 0;
  const k = sections.findIndex((s, i) => bars < starts[i] + s.bars);
  const now = k < 0 ? null : sections[k];
  const next = k < 0 ? null : sections[k + 1];
  const msAt = (bar: number) => (clock ? msOfTicks(bar * meter.num, clock) : 0);
  React.useEffect(() => {
    if (loop == null || play.phase !== 'playing' || !sections[loop]) return;
    if (ms >= msAt(starts[loop] + sections[loop].bars) - 60) seekTo(Math.max(0, msAt(starts[loop])) / 1000);
  });
  if (!on) return null;

  const left = now ? Math.max(1, Math.ceil(starts[k] + now.bars - Math.max(bars, starts[k]))) : 0;
  const name = now ? sectionLabel(now.name, t) : t('End');
  const then = (() => {
    if (loop != null) return t('In a loop');
    // Before bar 1 (a count in the file, a pickup): what comes is the first section.
    if (bars < 0 && now) {
      const wait = Math.ceil(-bars);
      return wait === 1 ? t('Next: {section} in 1 bar', { section: name }) : t('Next: {section} in {n} bars', { section: name, n: wait });
    }
    if (next) return left === 1 ? t('Next: {section} in 1 bar', { section: sectionLabel(next.name, t) }) : t('Next: {section} in {n} bars', { section: sectionLabel(next.name, t), n: left });
    if (!now) return '';
    const ends = left === 1 ? t('Song ends in 1 bar') : t('Song ends in {n} bars', { n: left });
    if (!set?.next) return ends;
    return `${ends}. ${set.goesOn ? t('Then {song} starts', { song: set.next.title }) : t('{song} waits for Play', { song: set.next.title })}`;
  })();
  const fade = () => {
    haptic.confirm();
    setHeld(false);
    setFading(true);
    fadePlayer(FADE_MS);
  };
  const press = (e: React.PointerEvent) => {
    if (e.button) return;
    setHeld(true);
    timer.current = window.setTimeout(fade, HOLD_MS);
  };
  const release = () => {
    window.clearTimeout(timer.current);
    if (held) setTip(true);
    setHeld(false);
  };
  return (
    <div data-track-strip className="shrink-0 mx-4 mt-2 mb-1 rounded-[20px] bg-foreground text-background pl-4 pr-2 min-h-16 py-2 flex items-center gap-2">
      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className="bw-h3 truncate">{fading ? t('Fading out') : bars < 0 ? t('Get ready') : name}</span>
        <span data-next className="bw-body-sm opacity-75 line-clamp-2">{then}</span>
      </div>
      {!set && now && (
        <IconButton
          label={loop != null ? t('Leave the loop') : t('Loop {section}', { section: name })}
          aria-pressed={loop != null}
          size="md"
          icon={<Repeat />}
          className={loop != null ? 'border-background/40 bg-background text-foreground' : ROUND}
          onClick={() => setLoop(loop != null ? null : k)}
        />
      )}
      {play.phase === 'playing' && (
        <button
          type="button"
          data-fade
          disabled={fading}
          aria-label={t('Fade out, hold')}
          onPointerDown={press}
          onPointerUp={release}
          onPointerLeave={release}
          onPointerCancel={release}
          onContextMenu={(e) => e.preventDefault()}
          onClick={(e) => {
            // From a keyboard or a screen reader: nothing to hold.
            if (e.detail === 0) fade();
          }}
          className="relative overflow-hidden shrink-0 h-11 px-4 rounded-full border border-background/40 bw-label-sm select-none touch-none disabled:opacity-50"
        >
          <span aria-hidden className={cn('absolute inset-0 origin-left bg-background/35 transition-transform ease-linear', held ? 'scale-x-100 duration-[600ms]' : 'scale-x-0 duration-100')} />
          {tip && !fading ? t('Keep it pressed') : t('Fade')}
        </button>
      )}
    </div>
  );
};
