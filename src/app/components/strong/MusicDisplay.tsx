import React from 'react';
import { ArrowUpRight, Pencil } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { timeTileParts } from '@/app/components/event/format';
import { durationLabel } from '@/lib/gigDuration';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { canDraw, type SongShape } from '@/lib/songShape';
import { DotText } from '@/app/components/bw/DotText';
import type { BandLook } from '@/lib/strongLook';
import { MusicDots } from './MusicDots';

export interface DisplaySong {
  title: string;
  seconds: number;
  shape: SongShape | null;
  setNumber?: number;
}

/** Black in both themes: where the app shows music (the live screen, the player), and only there. */
export const DISPLAY = 'dark bg-sheet text-sheet-foreground';

/** Each set as long as its music, all on one scale. */
export const SetLines: React.FC<{ songs: DisplaySong[]; look: BandLook; cols?: number; sweep?: boolean }> = ({ songs, look, cols, sweep }) => {
  const t = useT();
  const sets = new Map<number, DisplaySong[]>();
  for (const s of songs) sets.set(s.setNumber ?? 1, [...(sets.get(s.setNumber ?? 1) ?? []), s]);
  const rows = [...sets.entries()].sort(([a], [b]) => a - b);
  const lengthOf = (list: DisplaySong[]) => list.reduce((n, s) => n + s.seconds, 0);
  const longest = Math.max(...rows.map(([, list]) => lengthOf(list)));
  return (
    <span className="flex flex-col gap-2 w-full" style={{ '--dot-off': 'rgba(255,255,255,0.16)' } as React.CSSProperties}>
      {rows.map(([n, list]) => (
        <span key={n} className="flex items-center gap-3 w-full">
          {rows.length > 1 && (
            <span className="w-[46px] shrink-0 flex flex-col gap-1">
              <span className="bw-label-xs">{t('Set {n}', { n })}</span>
              {lengthOf(list) > 0 && <span className="bw-label-xs text-muted-foreground normal-case">{durationLabel(Math.round(lengthOf(list) / 60), t)}</span>}
            </span>
          )}
          <span className="flex-1 min-w-0" style={{ color: look.ink?.onDark ?? '#FFFFFF' }}>
            <MusicDots songs={list} seconds={longest} cols={cols ?? (rows.length > 1 ? 56 : 66)} grid sweep={sweep} />
          </span>
        </span>
      ))}
    </span>
  );
};

/**
 * Too few lengths for a time line: how many songs, large, and what is known
 * for sure, where each set starts or the first and the last. Never a drawing.
 */
export const SongCount: React.FC<{ songs: DisplaySong[]; detail?: string; size?: number; aside?: React.ReactNode }> = ({ songs, detail, size = 46, aside }) => {
  const t = useT();
  const n = songs.length;
  const unit = (n === 1 ? t('{count} song', { count: '' }) : t('{count} songs', { count: '' })).trim();
  const sets = [...new Set(songs.map((s) => s.setNumber ?? 1))].sort((a, b) => a - b);
  const rows =
    sets.length > 1
      ? sets.map((k) => {
          const list = songs.filter((s) => (s.setNumber ?? 1) === k);
          return { key: String(k), label: t('Set {n}', { n: k }), title: list[0].title, end: String(list.length) };
        })
      : n > 1
        ? [{ key: 'first', label: t('First song'), title: songs[0].title, end: '' }, { key: 'last', label: t('Last song'), title: songs[n - 1].title, end: '' }]
        : [{ key: 'only', label: t('First song'), title: songs[0].title, end: '' }];
  return (
    <span className="w-full flex flex-col gap-2.5">
      <span className="w-full flex items-center gap-2.5">
        <DotText text={n} size={size} label={`${n} ${unit}`} />
        <span className="flex-1 min-w-0 flex flex-col gap-1">
          <span className="w-full flex items-start gap-2">
            <span aria-hidden className="flex-1 min-w-0 bw-display !text-[24px] !leading-none">{unit}</span>
            {aside}
          </span>
          {detail && <span className="bw-label-xs text-muted-foreground">{detail}</span>}
        </span>
      </span>
      <span className="w-full flex flex-col gap-1.5 pt-2.5 border-t border-border">
        {rows.map((r) => (
          <span key={r.key} className="w-full flex items-baseline gap-3">
            <span className="shrink-0 min-w-[46px] bw-label-xs text-muted-foreground">{r.label}</span>
            <span className="flex-1 min-w-0 truncate [font-family:var(--font-display)] font-bold text-[16px] leading-[1.15] tracking-[-0.02em]">{r.title}</span>
            {r.end && <span className="shrink-0 bw-label-xs text-muted-foreground">{t('{count} songs', { count: r.end })}</span>}
          </span>
        ))}
      </span>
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

/**
 * The night and its music, on one black display: the times in their order,
 * then the setlist as it will sound. It holds what were three time tiles and
 * the setlist's, with the same two ways in.
 */
export const MusicDisplay: React.FC<{
  times?: DisplayTime[];
  onEditTimes?: () => void;
  songs: DisplaySong[];
  look: BandLook;
  /** "11 songs · 38 min"; null: still being read. */
  fact: string | null;
  /** What stands beside the number of songs when they can't be drawn: "11 min · 9 with no length". */
  detail?: string;
  onOpenSetlist: () => void;
}> = ({ times = [], onEditTimes, songs, look, fact, detail, onOpenSetlist }) => {
  const t = useT();
  const drawn = canDraw(songs);
  const counted = !drawn && songs.length > 0;
  const way = (
    <span aria-hidden className="flex items-center gap-2 bw-label-xs text-muted-foreground">
      {t('Setlist')}
      <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
    </span>
  );
  const Times = onEditTimes ? 'button' : 'div';
  return (
    <section data-testid="music-display" className={cn(DISPLAY, 'rounded-[24px] overflow-hidden')}>
      {times.length > 0 && (
        <Times
          {...(onEditTimes ? { type: 'button' as const, onClick: onEditTimes, 'aria-label': `${times.map((x) => `${x.label} ${x.value}`).join(', ')} · ${t('Edit date & times')}` } : {})}
          className={cn('relative w-full px-4 pt-3.5 pb-2.5 grid gap-2 text-left', onEditTimes && 'cursor-pointer active:opacity-80')}
          style={{ gridTemplateColumns: `repeat(${times.length}, minmax(0, auto))`, justifyContent: 'space-between' }}
        >
          {times.map((x) => {
            const [main, suffix] = timeTileParts(x.value);
            return (
              <span key={x.key} {...x.spot} className="flex flex-col gap-1.5 min-w-0">
                <span className="bw-label-xs text-muted-foreground truncate">{x.label}</span>
                <span className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="bw-num !text-[20px]">{main}</span>
                  {suffix && <span className="bw-label-xs">{suffix}</span>}
                </span>
              </span>
            );
          })}
          {onEditTimes && <Pencil className="absolute right-3.5 top-3.5 w-3 h-3 text-muted-foreground" aria-hidden />}
        </Times>
      )}
      <button
        type="button"
        data-testid="tile-setlist"
        onClick={() => {
          haptic.tap();
          onOpenSetlist();
        }}
        className={cn('w-full min-h-[58px] px-4 pb-3.5 pt-2.5 flex flex-col gap-2.5 text-left cursor-pointer active:opacity-80', times.length > 0 && 'border-t border-border')}
      >
        <span className="sr-only">{t('Setlist')}</span>
        {counted ? (
          <SongCount songs={songs} detail={detail} aside={way} />
        ) : (
          <span className="w-full flex items-baseline gap-2">
            <span className="flex-1 min-w-0 [font-family:var(--font-display)] font-bold text-[19px] leading-[1.1] tracking-[-0.02em]">{fact ?? '…'}</span>
            {way}
          </span>
        )}
        {drawn && <SetLines songs={songs} look={look} sweep />}
      </button>
    </section>
  );
};
