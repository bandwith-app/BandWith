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
import { Facts } from './Facts';
import { MusicDots } from './MusicDots';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';

/**
 * The song being learned, large, on the black display, with its parts in
 * order by the names the band gave them. `count`: how many are being learned.
 */
export const LearningCard: React.FC<{ title: string; line: React.ReactNode; seconds?: number | null; shape: SongShape | null; count: number; onOpen: () => void }> = ({ title, line, seconds, shape, count, onOpen }) => {
  const t = useT();
  return (
    <button type="button" data-testid="learning-card" onClick={onOpen} className={cn(DISPLAY, 'w-full rounded-[24px] px-4 pt-3.5 pb-3.5 flex flex-col gap-3 text-left cursor-pointer active:opacity-90')}>
      <span className="w-full flex items-start gap-2 bw-label-xs">
        <span className="flex-1 min-w-0 pt-1 line-clamp-2 text-muted-foreground">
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

const keyAndTempo = (songKey?: string | null, bpm?: number | null) => {
  const key = keyText(songKey ?? undefined);
  return key || bpm ? <span className="whitespace-nowrap">{key && <span className="normal-case">{key}</span>}{key && bpm ? ' · ' : ''}{!!bpm && `${bpm} BPM`}</span> : null;
};

/** A song's key at the end of its row: "E♭m", never "Ebm" or "EBM". */
export const SongKey: React.FC<{ songKey?: string | null }> = ({ songKey }) => {
  const key = keyText(songKey ?? undefined);
  return key ? <span className="bw-label-md normal-case shrink-0">{key}</span> : null;
};

/** Artist, key and tempo on one line: the key as it is written ("Dm", never "DM"). */
export const SongFacts: React.FC<{ artist?: string | null; songKey?: string | null; bpm?: number | null }> = ({ artist, songKey, bpm }) => {
  const t = useT();
  const rest = keyAndTempo(songKey, bpm);
  return <>{artist || (rest ? '' : t('Unknown artist'))}{artist && rest ? ' · ' : ''}{rest}</>;
};

/**
 * The same facts under a song in a list, whole: what doesn't fit goes to a second line, never cut.
 * `before`, its state or its band, breaks off first: the artist, the key and the tempo stay together,
 * and a key is never alone on its line.
 */
export const SongFactsRow: React.FC<{ artist?: string | null; songKey?: string | null; bpm?: number | null; before?: React.ReactNode; /** On the lit row of the song that is open. */ on?: boolean }> = ({ artist, songKey, bpm, before, on }) => {
  const t = useT();
  const rest = keyAndTempo(songKey, bpm);
  const name = artist || (rest ? '' : t('Unknown artist'));
  const cut = name.lastIndexOf(' ') + 1;
  return (
    <Facts className={cn('bw-label-xs', !on && 'text-muted-foreground')}>
      {before && <span className={cn(!on && 'text-foreground', 'inline-flex items-center gap-1.5 max-w-full')}>{before}</span>}
      {!name ? <span className="whitespace-nowrap">{rest}</span> : (
        <span className="max-w-full min-w-0">
          {rest && !bpm ? (
            <span className="[overflow-wrap:anywhere]">{name.slice(0, cut)}<span className="inline-block max-w-full">{name.slice(cut)} · {rest}</span></span>
          ) : (
            <Facts>
              <span className="max-w-full [overflow-wrap:anywhere]">{name}</span>
              {rest && <span className="whitespace-nowrap">{rest}</span>}
            </Facts>
          )}
        </span>
      )}
    </Facts>
  );
};

/** A row of a list of songs: flat between two lines; the one that is open beside the list is lit, a little past the text's edges. */
export const songRow = (open: boolean) => cn(
  'w-[calc(100%+1.5rem)] -mx-3 px-3 min-h-16 flex items-center gap-4 py-2.5 rounded-[16px] text-left transition-colors',
  open ? 'bg-surface-inverse text-surface-inverse-foreground' : 'active:bg-foreground/[0.06]',
);

/** A song's name in a list, the same everywhere: the app's row title, on two lines when it is long. */
export const SONG_TITLE = `${ROW_TITLE} line-clamp-2`;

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
    <section data-testid="setlist-display" aria-label={t('Setlist')} className={cn(DISPLAY, 'rounded-[24px] px-5 pt-5 pb-4 flex flex-col gap-3.5', className)}>
      <span className="flex items-end gap-2">
        <DotText text={long ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}` : String(minutes)} size={48} air={2} label={t('Total running time {duration}', { duration: long ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min` })} />
        <span aria-hidden className="bw-display !text-[20px]">{long ? 'h' : 'min'}</span>
        {/* One set has no line of its own to say how many songs it has. */}
        <span className="flex-1 text-right bw-label-sm">{sets > 1 ? t('{count} sets', { count: sets }) : songs.length === 1 ? t('1 song') : t('{count} songs', { count: songs.length })}</span>
      </span>
      <SetLines songs={songs} sweep />
    </section>
  );
};
