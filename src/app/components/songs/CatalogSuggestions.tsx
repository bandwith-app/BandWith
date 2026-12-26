import React, { useEffect, useState } from 'react';
import { LIST_TITLE } from '@/app/components/home/HomeLabel';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { loadCatalog, searchCatalog, catalogKey, type CatalogSong } from '@/lib/songCatalog';

/**
 * Songs from the built-in list that match what is typed (P5, 28 Nov): the
 * list loads on the first 2 letters; nothing while it is loading or offline.
 */
export function useCatalogSearch(query: string, enabled = true, limit = 5): CatalogSong[] {
  const [list, setList] = useState<CatalogSong[] | null>(null);
  const wanted = enabled && query.trim().length >= 2;
  useEffect(() => {
    if (!wanted || list) return;
    let alive = true;
    loadCatalog().then(
      (l) => alive && setList(l),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [wanted, list]);
  return wanted && list ? searchCatalog(list, query, limit) : [];
}

const duration = (s?: number) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '');

/** Tappable rows under a title/artist field: "Superstition · Stevie Wonder · 4:26". */
export const CatalogSuggestions: React.FC<{
  songs: CatalogSong[];
  onPick: (song: CatalogSong) => void;
  className?: string;
}> = ({ songs, onPick, className }) => {
  const t = useT();
  if (songs.length === 0) return null;
  return (
    <section aria-label={t('Songs you can pick')} data-testid="catalog-suggestions" className={cn('flex flex-col gap-1', className)}>
      <p className="bw-label-xs text-muted-foreground px-1">{t('Pick one to fill in the details')}</p>
      <ul className="flex flex-col rounded-[16px] bg-card overflow-hidden divide-y divide-border">
        {songs.map((s) => (
          <li key={catalogKey(s)}>
            <button
              type="button"
              // Keeps the field's focus (and the keyboard) until the tap lands.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onPick(s)}
              aria-label={t('{title} by {artist}', { title: s.title, artist: s.artist })}
              className="w-full min-h-12 flex items-center gap-3 px-4 py-2 text-left cursor-pointer active:bg-foreground/[0.06]"
            >
              <span className="flex-1 min-w-0 flex flex-col">
                <span className={LIST_TITLE}>{s.title}</span>
                <span className="bw-body-sm text-muted-foreground truncate">{s.artist}</span>
              </span>
              {s.duration_seconds ? <span className="bw-num text-muted-foreground shrink-0">{duration(s.duration_seconds)}</span> : null}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};
