import { SONG_TITLE, SongKey } from '@/app/components/strong/SongRows';
import { Facts } from '@/app/components/strong/Facts';
import React from 'react';
import { ArrowUpRight } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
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
  /** "1h 20m total", when the songs have durations. */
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
                <span className={cn(SONG_TITLE, 'flex-1 min-w-0')}>{song.title}</span>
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

/** The whole setlist, read-only (the sheet behind "+ N more songs", and members). */
export const SetlistReadOnly: React.FC<{
  songs: PreviewSong[];
  /** Opens one song's own page. */
  onOpenSong?: (songId: string) => void;
}> = ({ songs, onOpenSong }) => {
  const t = useT();
  const countOf = useCountOf();
  const preview = setlistPreview(songs, Number.POSITIVE_INFINITY);
  return (
    <div className="flex flex-col gap-4">
      {preview.sets.map((set) => (
        <section key={set.setNumber} aria-label={preview.many ? t('Set {n}', { n: set.setNumber }) : undefined} className="flex flex-col gap-2">
          {preview.many && (
            <span className="flex items-baseline gap-2 pl-1 pb-1 border-b border-foreground/80">
              <span className="bw-label-md shrink-0">{t('Set {n}', { n: set.setNumber })}</span>
              <span className="bw-label-xs text-muted-foreground truncate">{countOf(set.count)}</span>
            </span>
          )}
          {set.shown.map(({ song, number }) => {
            const songId = onOpenSong ? song.songId : undefined;
            const Row = songId ? 'button' : 'div';
            return (
            <Row
              key={number}
              data-setlist-song={song.songId}
              {...(songId ? { type: 'button' as const, onClick: () => onOpenSong?.(songId) } : {})}
              className={cn('w-full min-h-14 text-left flex items-center justify-between gap-3 rounded-[16px] bg-foreground/[0.08] px-4 py-3', songId && 'cursor-pointer active:opacity-70')}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="bw-label-sm text-muted-foreground w-5 shrink-0 tabular-nums">{two(number)}</span>
                <div className="flex flex-col min-w-0">
                  <span className={SONG_TITLE}>{song.title}</span>
                  {(song.artist || song.reads) && (
                    <Facts className="bw-label-xs text-muted-foreground mt-1">
                      {song.artist && <span className="min-w-0 max-w-full [overflow-wrap:anywhere]">{song.artist}</span>}
                      {song.reads && <span className="whitespace-nowrap">{song.reads === 'lyrics' ? t('Lyrics') : t('Chart')}</span>}
                    </Facts>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <SongKey songKey={song.key} own={song.ownKey} />
                {song.duration && <span className="bw-label-sm text-muted-foreground tabular-nums">{song.duration}</span>}
                {songId && <ArrowUpRight className="w-4 h-4 text-muted-foreground" aria-hidden />}
              </div>
            </Row>
            );
          })}
        </section>
      ))}
    </div>
  );
};
