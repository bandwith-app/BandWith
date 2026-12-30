import { SongWords } from '@/app/components/strong/SongRows';
import { setLabel } from '@/lib/setMarks';
import React from 'react';
import { ArrowUpRight } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { setlistPreview } from '@/lib/setlistPreview';

/**
 * The setlist in the event overview (owner + partner 12-11): read-only, a
 * few songs, never the editor. EDIT in the section title opens the editor,
 * "+ N more songs" (or "See songs", when all are here) the whole setlist. With sets, each set by name with its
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
  /** Its set's name, and whether it is one of the Spares (366). */
  setName?: string;
  spare?: boolean;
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
}> = ({ songs, onMore, totalLabel }) => {
  const t = useT();
  const countOf = useCountOf();
  const preview = setlistPreview(songs);
  const moreLabel =
    preview.hidden === 1 ? t('+ {count} more song', { count: 1 }) : t('+ {count} more songs', { count: preview.hidden });

  return (
    <div role="region" aria-label={t('Setlist preview')} className="bg-card rounded-[16px] p-4 flex flex-col gap-3">
      {preview.sets.map((set, at) => {
        const rows = (
          <span className="flex flex-col gap-3 w-full">
            {set.shown.map(({ song, number }) => (
              <span key={number} className="flex items-center gap-3 w-full min-w-0">
                <span className="bw-label-md text-muted-foreground w-5 shrink-0 tabular-nums">{set.spare ? '+' : two(number)}</span>
                <SongWords title={song.title} artist={song.artist} songKey={song.key} own={song.ownKey} />
                {song.duration && <span className="bw-label-sm text-muted-foreground shrink-0 tabular-nums">{song.duration}</span>}
              </span>
            ))}
          </span>
        );
        if (!preview.many) return <React.Fragment key={set.setNumber}>{rows}</React.Fragment>;
        const name = setLabel(preview.sets, at, t);
        return (
          <div key={set.setNumber} role="group" aria-label={name} className="flex flex-col gap-2">
            <span className="flex items-baseline gap-2 pb-1 border-b border-border">
              <span className="bw-label-md min-w-0 line-clamp-2 [overflow-wrap:anywhere]">{name}</span>
              <span className="bw-label-xs text-muted-foreground shrink-0">{countOf(set.count)}{set.spare ? ` · ${t('Not in the total')}` : ''}</span>
            </span>
            {rows}
          </div>
        );
      })}
      {/* Always a way in: with every song in sight it still opens Play setlist and the PDF. */}
      <span className="flex items-center justify-between gap-3 w-full pt-1">
        <button
          type="button"
          onClick={onMore}
          className="-my-2 min-h-11 inline-flex items-center gap-1.5 bw-button-sm text-foreground cursor-pointer active:scale-[var(--press-scale,0.97)] transition-transform"
        >
          {preview.hidden > 0 ? moreLabel : t('See songs')}
          <ArrowUpRight className="w-4 h-4 text-muted-foreground" aria-hidden />
        </button>
        {totalLabel && <span className="bw-label-xs text-muted-foreground shrink-0">{totalLabel}</span>}
      </span>
    </div>
  );
};
