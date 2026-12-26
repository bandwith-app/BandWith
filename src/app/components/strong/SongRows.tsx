import React from 'react';
import { DotText } from '@/app/components/bw/DotText';
import { FitText } from '@/app/components/bw/FitText';
import { cn } from '@/app/components/ui/utils';
import { formatDuration } from '@/lib/songFields';
import { durationLabel } from '@/lib/gigDuration';
import { useT } from '@/lib/i18n';
import type { BandLook } from '@/lib/strongLook';
import { canDraw, type SongShape } from '@/lib/songShape';
import { DISPLAY, SetLines, SongCount, type DisplaySong } from './MusicDisplay';
import { MusicDots, ShapeWords } from './MusicDots';

/** The color a band's music is drawn in: on the page and on the black display (black or white with nothing to tell apart). */
const inkVars = (look: BandLook) => ({ '--ink-l': look.ink?.onLight ?? 'currentColor', '--ink-d': look.ink?.onDark ?? 'currentColor' }) as React.CSSProperties;

/** One song as a line of dots, as wide as it lasts beside the longest of its list. No length or no named sections saved: no line, there is nothing to show. */
export const SongLine: React.FC<{ seconds?: number | null; shape: SongShape | null; longest: number; look: BandLook; cols?: number; className?: string }> = ({ seconds, shape, longest, look, cols = 72, className }) =>
  !seconds || !longest || !shape ? null : (
    <span className={cn('block text-[color:var(--ink-l)] dark:text-[color:var(--ink-d)]', className)} style={inkVars(look)}>
      <MusicDots compact songs={[{ seconds, shape }]} seconds={longest} cols={cols} />
      <ShapeWords shape={shape} />
    </span>
  );

/**
 * The song being learned, large, on the black display: its sections in order,
 * each with the name the band gave it. It also says what the small lines of
 * the list under it are. `count`: how many are being learned.
 */
export const LearningCard: React.FC<{ title: string; line: string; seconds?: number | null; shape: SongShape | null; count: number; look: BandLook; onOpen: () => void }> = ({ title, line, seconds, shape, count, look, onOpen }) => {
  const t = useT();
  const drawn = !!seconds && !!shape;
  const total = (shape ?? []).reduce((n, s) => n + s.size, 0);
  return (
    <button type="button" data-testid="learning-card" onClick={onOpen} className={cn(DISPLAY, 'w-full rounded-[24px] px-4 pt-3.5 pb-4 flex flex-col gap-3 text-left cursor-pointer active:opacity-90')}>
      <span className="w-full flex items-center gap-3">
        <FitText as="span" text={title} sizes={[30, 26, 22, 19]} maxLines={2} wholeWords className="flex-1 min-w-0 bw-display !leading-[0.95]" />
        {!!seconds && <span className="shrink-0"><DotText text={formatDuration(seconds)} size={26} label={formatDuration(seconds)} /></span>}
      </span>
      <span className="w-full -mt-1 flex items-center gap-2 bw-label-xs">
        <span className="shrink-0">{t('Learning')}{count > 1 ? ` · ${count}` : ''}</span>
        <span className="flex-1 min-w-0 truncate text-muted-foreground">{line}</span>
      </span>
      {drawn && (
        <span className="w-full flex flex-col gap-1.5" style={{ '--dot-off': 'rgba(255,255,255,0.16)' } as React.CSSProperties}>
          <span style={{ color: look.ink?.onDark ?? '#FFFFFF' }}><MusicDots songs={[{ seconds: seconds!, shape }]} seconds={seconds!} cols={80} parts grid sweep /></span>
          <ShapeWords shape={shape} />
          {/* The names stand under their part; one with no room for its name goes without. */}
          <span aria-hidden className="w-full flex">
            {shape!.map((s, i) => (
              <span key={i} className="min-w-0 overflow-hidden whitespace-nowrap bw-label-xs !text-[9px] text-muted-foreground pr-1" style={{ width: `${(s.size / total) * 100}%` }}>
                {(s.size / total) * 300 >= s.name.length * 6 + 4 ? s.name : ''}
              </span>
            ))}
          </span>
        </span>
      )}
    </button>
  );
};

/** A setlist, large: how long it is in dots and its sets as they will sound. */
export const SetlistDisplay: React.FC<{ songs: DisplaySong[]; look: BandLook; className?: string }> = ({ songs, look, className }) => {
  const t = useT();
  const minutes = Math.round(songs.reduce((n, s) => n + s.seconds, 0) / 60);
  if (!songs.length) return null;
  const missing = songs.filter((s) => !(s.seconds > 0)).length;
  if (!canDraw(songs)) {
    return (
      <section data-testid="setlist-display" aria-label={t('Setlist')} className={cn(DISPLAY, 'rounded-[24px] p-4', className)}>
        <SongCount songs={songs} detail={[minutes > 0 ? durationLabel(minutes, t) : '', missing === 1 ? t('1 with no length') : t('{count} with no length', { count: missing })].filter(Boolean).join(' · ')} />
      </section>
    );
  }
  const long = minutes >= 60;
  const sets = new Set(songs.map((s) => s.setNumber ?? 1)).size;
  return (
    <section data-testid="setlist-display" aria-label={t('Setlist')} className={cn(DISPLAY, 'rounded-[24px] p-4 flex flex-col gap-3.5', className)}>
      <span className="flex items-end gap-2">
        <DotText text={long ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}` : String(minutes)} size={48} label={t('Total running time {duration}', { duration: long ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min` })} />
        <span aria-hidden className="bw-display !text-[20px]">{long ? 'h' : 'min'}</span>
        {sets > 1 && <span aria-hidden className="flex-1 text-right bw-label-sm">{t('{count} sets', { count: sets })}</span>}
      </span>
      <SetLines songs={songs} look={look} sweep />
    </section>
  );
};
