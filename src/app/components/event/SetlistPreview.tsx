import { SongWords } from '@/app/components/strong/SongRows';
import React from 'react';
import { ArrowUpRight } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { setlistPreview } from '@/lib/setlistPreview';

/**
 * The setlist in the event overview (owner + partner 12-11): read-only, a
 * few songs, never the editor. EDIT in the section title opens the editor,
 * "+ N more songs" the whole setlist. With sets, each set by name with its
 * count and its first songs.
 */
export interface PreviewSong {
  title: string;
  artist?: string;
  duration?: string;
  key?: string;
  /** The song's own key, when this setlist plays it in another (livePack.songFromRow). */
  ownKey?: string;
  setNumber?: number;
  songId?: string;
  /** The setlist's row. */
  id?: string;
  bpm?: number;
  chart?: unknown;
  score?: string;
  audio?: string;
  backingTrack?: boolean;
  /** What there is to read on stage: its words, or only a chart (a score file counts). */
  reads?: 'lyrics' | 'chart';
}

const two = (n: number) => String(n).padStart(2, '0');

function useCountOf() {
  const t = useT();
  return (n: number) => (n === 1 ? t('{count} song', { count: n }) : t('{count} songs', { count: n }));
}

export const SetlistPreviewCard: React.FC<{
  songs: PreviewSong[];
  /** Opens the whole setlist. */
  onMore: () => void;
  /** "1 h 20 min total", when the songs have durations. */
  totalLabel?: string;
  /** Set flow · energy, above the songs. */
  header?: React.ReactNode;
  /** The day of the gig: the songs first, the flow under them. */
  headerLast?: boolean;
}> = ({ songs, onMore, totalLabel, header, headerLast }) => {
  const t = useT();
  const countOf = useCountOf();
  const preview = setlistPreview(songs);
  const moreLabel =
    preview.hidden === 1 ? t('+ {count} more song', { count: 1 }) : t('+ {count} more songs', { count: preview.hidden });

  return (
    <div role="region" aria-label={t('Setlist preview')} className="bg-card rounded-[16px] p-4 flex flex-col gap-3">
      {!headerLast && header}
      {preview.sets.map((set) => {
        const rows = (
          <span className="flex flex-col gap-3 w-full">
            {set.shown.map(({ song, number }) => (
              <span key={number} className="flex items-center gap-3 w-full min-w-0">
                <span className="bw-label-md text-muted-foreground w-5 shrink-0 tabular-nums">{two(number)}</span>
                <SongWords title={song.title} artist={song.artist} songKey={song.key} own={song.ownKey} />
                {song.duration && <span className="bw-label-sm text-muted-foreground shrink-0 tabular-nums">{song.duration}</span>}
              </span>
            ))}
          </span>
        );
        if (!preview.many) return <React.Fragment key={set.setNumber}>{rows}</React.Fragment>;
        const name = t('Set {n}', { n: set.setNumber });
        return (
          <div key={set.setNumber} role="group" aria-label={name} className="flex flex-col gap-2">
            <span className="flex items-baseline gap-2 pb-1 border-b border-border">
              <span className="bw-label-md shrink-0">{name}</span>
              <span className="bw-label-xs text-muted-foreground truncate">{countOf(set.count)}</span>
            </span>
            {rows}
          </div>
        );
      })}
      {(preview.hidden > 0 || totalLabel) && (
        <span className="flex items-center justify-between gap-3 w-full pt-1">
          {preview.hidden > 0 ? (
            <button
              type="button"
              onClick={onMore}
              className="-my-2 min-h-11 inline-flex items-center gap-1.5 bw-button-sm text-foreground cursor-pointer active:scale-[var(--press-scale,0.97)] transition-transform"
            >
              {moreLabel}
              <ArrowUpRight className="w-4 h-4 text-muted-foreground" aria-hidden />
            </button>
          ) : (
            <span />
          )}
          {totalLabel && <span className="bw-label-xs text-muted-foreground shrink-0">{totalLabel}</span>}
        </span>
      )}
      {headerLast && header}
    </div>
  );
};
