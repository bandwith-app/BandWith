import React from 'react';
import { ArrowUpRight } from '@/app/components/icons';
import { DotText } from '@/app/components/bw/DotText';
import { FitText } from '@/app/components/bw/FitText';
import { cn } from '@/app/components/ui/utils';
import { keyText } from '@/lib/ireal';
import { formatDuration } from '@/lib/songFields';
import { durationLabel } from '@/lib/gigDuration';
import { useT } from '@/lib/i18n';
import { canDraw, type SongShape } from '@/lib/songShape';
import { DISPLAY, MUSIC, SetLines, SongCount, type DisplaySong } from './MusicDisplay';
import { MusicDots } from './MusicDots';

/**
 * The song being learned, large, on the black display, with its parts in
 * order by the names the band gave them. `count`: how many are being learned.
 */
export const LearningCard: React.FC<{ title: string; line: React.ReactNode; seconds?: number | null; shape: SongShape | null; count: number; onOpen: () => void }> = ({ title, line, seconds, shape, count, onOpen }) => {
  const t = useT();
  return (
    <button type="button" data-testid="learning-card" onClick={onOpen} className={cn(DISPLAY, 'w-full rounded-[24px] px-4 pt-3.5 pb-3.5 flex flex-col gap-3 text-left cursor-pointer active:opacity-90')}>
      <span className="w-full flex items-center gap-2 bw-label-xs">
        <span className="flex-1 min-w-0 truncate text-muted-foreground">
          <span className="text-foreground">{t('Learning')}{count > 1 ? ` · ${count}` : ''}</span> · {line}
        </span>
        <ArrowUpRight className="w-[18px] h-[18px] shrink-0" aria-hidden />
      </span>
      <span className="w-full flex items-center gap-3">
        <FitText as="span" text={title} sizes={[34, 30, 26, 22, 19]} maxLines={2} wholeWords className="flex-1 min-w-0 bw-display !leading-[0.95]" />
        {!!seconds && <span className="shrink-0 bw-num !text-[18px]">{formatDuration(seconds)}</span>}
      </span>
      {shape && (
        <span className={cn('w-full', MUSIC)}>
          <MusicDots pieces={shape.map((s) => ({ size: s.size, label: s.name }))} cols={62} sweep />
          <span className="sr-only">{t('Sections: {list}', { list: shape.map((s) => s.name).filter(Boolean).join(', ') })}</span>
        </span>
      )}
    </button>
  );
};

/** Artist, key and tempo under a song: the key as it is written ("Dm", never "DM"). */
export const SongFacts: React.FC<{ artist?: string | null; songKey?: string | null; bpm?: number | null; row?: boolean }> = ({ artist, songKey, bpm, row }) => {
  const t = useT();
  const key = keyText(songKey ?? undefined);
  // In a list a long artist gives way; the key and the tempo stay whole.
  if (row) {
    return (
      <span className="min-w-0 flex gap-[1ch]">
        {(artist || !(key || bpm)) && <span className="min-w-0 truncate">{artist || t('Unknown artist')}</span>}
        {(key || !!bpm) && <span className="shrink-0 whitespace-nowrap">{artist ? '· ' : ''}{key && <span className="normal-case">{key}</span>}{key && bpm ? ' · ' : ''}{!!bpm && `${bpm} BPM`}</span>}
      </span>
    );
  }
  return (
    <>
      {artist || (key || bpm ? '' : t('Unknown artist'))}
      {key && <span className="normal-case">{artist ? ' · ' : ''}{key}</span>}
      {!!bpm && `${artist || key ? ' · ' : ''}${bpm} BPM`}
    </>
  );
};

/** A setlist, large: how long it is in dots and its sets as they will sound. */
export const SetlistDisplay: React.FC<{ songs: DisplaySong[]; className?: string }> = ({ songs, className }) => {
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
      <SetLines songs={songs} sweep />
    </section>
  );
};
