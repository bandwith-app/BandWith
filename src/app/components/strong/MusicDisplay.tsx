import React from 'react';
import { DAY_GRID, dayColumn } from '@/lib/dayColumns';
import { ArrowUpRight, Pencil } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { timeTileParts } from '@/app/components/event/format';
import { durationLabel } from '@/lib/gigDuration';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { canDraw } from '@/lib/songShape';
import { DotText } from '@/app/components/bw/DotText';
import { MusicDots } from './MusicDots';

export interface DisplaySong {
  title: string;
  seconds: number;
  setNumber?: number;
  /** Its set's own name (366). */
  setName?: string;
}

/** Black in both themes: where the app shows music (the live screen, the player), and only there. */
export const DISPLAY = 'dark bg-sheet text-sheet-foreground';
/** The music on it: the page's off-white, a step quieter than the words. */
export const MUSIC = 'text-[#BDBAB4]';

/** Each set on its line, as long as its music, its songs by number: all on one scale. */
export const SetLines: React.FC<{ songs: DisplaySong[]; sweep?: boolean }> = ({ songs, sweep }) => {
  const t = useT();
  const sets = new Map<number, { size: number; label: string }[]>();
  songs.forEach((s, i) => sets.set(s.setNumber ?? 1, [...(sets.get(s.setNumber ?? 1) ?? []), { size: s.seconds, label: String(i + 1) }]));
  const rows = [...sets.entries()].sort(([a], [b]) => a - b);
  const nameOf = (n: number) => songs.find((s) => (s.setNumber ?? 1) === n)?.setName || t('Set {n}', { n });
  const lengthOf = (list: { size: number }[]) => list.reduce((n, s) => n + s.size, 0);
  const longest = Math.max(...rows.map(([, list]) => lengthOf(list)));
  return (
    // With sets, their names are one column, as wide as the longest of them ("1 Std. 7 Min."): never over the numbers.
    <span className={cn('w-full gap-y-1.5', rows.length > 1 ? 'grid grid-cols-[auto_minmax(0,1fr)] gap-x-3' : 'flex flex-col')}>
      {rows.map(([n, list]) => (
        <span key={n} className={rows.length > 1 ? 'contents' : 'flex items-start w-full'}>
          {rows.length > 1 && (
            <span className="min-w-[46px] flex flex-col gap-1 whitespace-nowrap">
              <span className="bw-label-xs max-w-[9rem] truncate">{nameOf(n)}</span>
              {lengthOf(list) > 0 && <span className="bw-label-xs text-muted-foreground normal-case">{durationLabel(Math.round(lengthOf(list) / 60), t)}</span>}
            </span>
          )}
          <span className={cn('flex-1 min-w-0', MUSIC)}>
            <MusicDots pieces={list} total={longest} cols={rows.length > 1 ? 52 : 62} sweep={sweep} />
          </span>
        </span>
      ))}
    </span>
  );
};

const songsWord = (n: number, t: (key: string, vars?: Record<string, string | number>) => string) => (n === 1 ? t('1 song') : t('{count} songs', { count: n }));

/** Where each set starts and how many songs it has; one set: its first song and its last. */
const SetStarts: React.FC<{ songs: DisplaySong[] }> = ({ songs }) => {
  const t = useT();
  const n = songs.length;
  const sets = [...new Set(songs.map((s) => s.setNumber ?? 1))].sort((a, b) => a - b);
  const rows =
    sets.length > 1
      ? sets.map((k) => {
          const list = songs.filter((s) => (s.setNumber ?? 1) === k);
          return { key: String(k), label: list[0].setName || t('Set {n}', { n: k }), title: list[0].title, end: songsWord(list.length, t) };
        })
      : n > 1
        ? [{ key: 'first', label: t('First song'), title: songs[0].title, end: '' }, { key: 'last', label: t('Last song'), title: songs[n - 1].title, end: '' }]
        : [{ key: 'only', label: t('First song'), title: songs[0].title, end: '' }];
  return (
    <span className="w-full flex flex-col gap-1.5 pt-2.5 border-t border-border">
      {rows.map((r) => (
        <span key={r.key} className="w-full flex items-baseline gap-3">
          <span className="shrink-0 min-w-[46px] max-w-[9rem] truncate bw-label-xs text-muted-foreground">{r.label}</span>
          <span className="flex-1 min-w-0 truncate pb-[0.12em] -mb-[0.12em] [font-family:var(--font-display)] font-bold text-[16px] leading-[1.15] tracking-[-0.02em]">{r.title}</span>
          {r.end && <span className="shrink-0 bw-label-xs text-muted-foreground">{r.end}</span>}
        </span>
      ))}
    </span>
  );
};

/**
 * Too few lengths for a time line: how many songs, large, and what is known
 * for sure, where each set starts or the first and the last. Never a drawing.
 */
export const SongCount: React.FC<{ songs: DisplaySong[]; detail?: string; size?: number }> = ({ songs, detail, size = 46 }) => {
  const t = useT();
  const n = songs.length;
  const unit = (n === 1 ? t('{count} song', { count: '' }) : t('{count} songs', { count: '' })).trim();
  return (
    <span className="w-full flex flex-col gap-2.5">
      <span className="w-full flex items-center gap-2.5">
        <DotText text={n} size={size} air={2} label={`${n} ${unit}`} />
        <span className="flex-1 min-w-0 flex flex-col gap-1">
          <span aria-hidden className="bw-display !text-[24px] !leading-none">{unit}</span>
          {detail && <span className="bw-label-xs text-muted-foreground">{detail}</span>}
        </span>
      </span>
      <SetStarts songs={songs} />
    </span>
  );
};

export interface DisplayTime {
  key: string;
  label: string;
  /** "5:00 PM" as everywhere on the page, or "TBD". */
  value: string;
  spot?: Record<string, unknown>;
}

/** The night's times in their order. One pencil for all of them: a tap on any time opens the same sheet, date included. */
export const TimesRow: React.FC<{ times: DisplayTime[]; onEdit?: () => void; className?: string; /** Beside the music on a wide window: two by two. */ beside?: boolean }> = ({ times, onEdit, className, beside }) => {
  const t = useT();
  const Times = onEdit ? 'button' : 'div';
  return (
    <Times {...(onEdit ? { type: 'button' as const, onClick: onEdit, title: t('Edit date & times') } : {})} data-testid="display-times" data-times-row className={cn('w-full px-4 pt-3 pb-2.5 flex items-end gap-3 text-left', onEdit && 'cursor-pointer active:opacity-80', className)}>
      <span className={cn('flex-1 min-w-0 flex justify-between gap-2 @max-[380px]:grid @max-[380px]:grid-cols-2 @max-[380px]:gap-y-3', times.length > 4 && cn(DAY_GRID, 'gap-y-3 @max-[380px]:grid-cols-[repeat(auto-fill,minmax(min(100%,max(30%,calc(var(--day-col)*var(--bw-text-scale,1)))),1fr))]'), beside && '@min-[760px]:grid @min-[760px]:grid-cols-2 @min-[760px]:gap-y-4')} style={times.length > 4 ? ({ '--day-col': `${dayColumn(times.flatMap((x) => [x.label, x.value]))}px` } as React.CSSProperties) : undefined}>
        {times.map((x) => {
          const [main, suffix] = timeTileParts(x.value);
          return (
            <span key={x.key} {...x.spot} className="flex flex-col gap-1.5 min-w-0">
              <span data-time-label className="bw-label-xs text-muted-foreground break-words max-[359px]:!tracking-[-0.02em]">{x.label}</span>{' '}
              <span className="flex items-baseline gap-0.5 whitespace-nowrap">
                <span className="bw-num !text-[18px]">{main}</span>{' '}
                {suffix && <span className="bw-label-xs">{suffix}</span>}
              </span>{' '}
            </span>
          );
        })}
      </span>
      {onEdit && (
        <span className="shrink-0 h-[18px] inline-flex items-center">
          <Pencil className="w-4 h-4" aria-hidden />
          <span className="sr-only">{`, ${t('Edit date & times')}`}</span>
        </span>
      )}
    </Times>
  );
};

/**
 * The night and its music, on one black display: the times in their order
 * (one button with one pencil: it changes them and the date), then the setlist, which opens
 * whole from its arrow. It holds what were three time tiles and the setlist's.
 */
export const MusicDisplay: React.FC<{
  times?: DisplayTime[];
  onEditTimes?: () => void;
  songs: DisplaySong[];
  /** "11 songs · 38 min"; null: still being read. */
  fact: string | null;
  /** What stands beside the number of songs when they can't be drawn: "11 min · 9 with no length". */
  detail?: string;
  /** None where the setlist is open already (a tablet's Setlist tab): then it is only to read. */
  onOpenSetlist?: () => void;
}> = ({ times = [], onEditTimes, songs, fact, detail, onOpenSetlist }) => {
  const t = useT();
  const drawn = canDraw(songs);
  const counted = !drawn && songs.length > 0;
  const way = (
    <span aria-hidden className="flex items-center gap-2 bw-label-xs text-muted-foreground">
      {t('Setlist')}
      <ArrowUpRight className="w-[18px] h-[18px] shrink-0 text-foreground" />
    </span>
  );
  const Music = onOpenSetlist ? 'button' : 'div';
  return (
    // Wide enough, the times and the music stand side by side.
    <section data-testid="music-display" className={cn(DISPLAY, 'rounded-[24px] overflow-hidden flex flex-col', times.length > 0 && '@min-[760px]:flex-row')}>
      {times.length > 0 && (
        <TimesRow times={times} onEdit={onEditTimes} beside className="@min-[760px]:w-[32%] @min-[760px]:shrink-0 @min-[760px]:items-start" />
      )}
      <Music
        {...(onOpenSetlist ? {
          type: 'button' as const,
          onClick: () => {
            haptic.tap();
            onOpenSetlist();
          },
        } : {})}
        data-testid="tile-setlist"
        className={cn('w-full min-h-[58px] px-4 pb-2.5 pt-2.5 flex flex-col gap-2 text-left', onOpenSetlist && 'cursor-pointer active:opacity-80', times.length > 0 && 'border-t border-border @min-[760px]:border-t-0 @min-[760px]:border-l')}
      >
        <span className="sr-only">{`${t('Setlist')}, `}</span>
        <span className="w-full flex items-baseline gap-2">
          <span className="flex-1 min-w-0 [font-family:var(--font-display)] font-bold text-[19px] leading-[1.1] tracking-[-0.02em]">{counted ? songsWord(songs.length, t) : fact ?? '…'}</span>
          {onOpenSetlist && way}
        </span>
        {drawn && <SetLines songs={songs} sweep />}
        {counted && (
          <>
            {detail && <span className="bw-label-xs text-muted-foreground">{detail}</span>}
            <SetStarts songs={songs} />
          </>
        )}
      </Music>
    </section>
  );
};
