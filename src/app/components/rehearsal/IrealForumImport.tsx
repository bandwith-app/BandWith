import React from 'react';
import { LIST_TITLE } from '@/app/components/home/HomeLabel';
import { Check, FileText, Globe, Search, X } from '@/app/components/icons';
import { PillButton, PillField } from '@/app/components/bw';
import { chartSummary } from '@/app/components/ui/ChordChart';
import { cn } from '@/app/components/ui/utils';
import { parseIrealLink, type SongChart } from '@/lib/ireal';
import { browseIrealForum, canBrowseForumInApp, closeForumWindow, irealLinkFrom } from '@/lib/irealForum';
import { useT } from '@/lib/i18n';

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/^the\s+/, '')
    .trim();

const LIST_MAX = 60;

/** The songs of a list named like the search (the title being added). */
export const matchesTitle = (song: SongChart, query: string) => {
  const q = norm(query);
  return !!q && norm(song.title).includes(q);
};

/**
 * The iReal Pro forum part of an import (Dec 20 feedback, cases 44 and 305):
 * - "Search the forum" opens the forum already on its search for the title
 *   (in the app inside it, on the web in a window beside it);
 * - a tapped song or playlist link comes back (in the app by itself, on the
 *   web dragged onto the box or pasted);
 * - a playlist opens whole (never pre-filtered on the title). With
 *   `onPickMany` its songs are ticked (those named like the search already
 *   are) and "Import 2 songs" brings them in together; without it a tap
 *   takes one song (a song's own chart).
 * Nothing is read from the forum: only the link the user brings.
 */
export const IrealForumImport: React.FC<{
  /** The search the forum opens on (the song's title). */
  query: string;
  onQuery?: (q: string) => void;
  /** Show the "Search the forum" field (adding songs; a song's own import searches its title). */
  editableQuery?: boolean;
  onPick?: (chart: SongChart) => void;
  onPickMany?: (charts: SongChart[]) => void;
  /** 'sheet': the dark import sheet; 'light': the Add song sheet. */
  tone?: 'sheet' | 'light';
  /** A playlist is on screen (the import sheet hides its tabs' footer note). */
  onListChange?: (shown: boolean) => void;
  busy?: boolean;
}> = ({ query, onQuery, editableQuery, onPick, onPickMany, tone = 'sheet', onListChange, busy }) => {
  const t = useT();
  const inApp = canBrowseForumInApp();
  const dark = tone === 'sheet';
  const fg = dark ? 'text-sheet-foreground' : 'text-foreground';
  const soft = dark ? 'text-sheet-foreground/75' : 'text-muted-foreground';
  const hover = dark ? 'hover:bg-sheet-foreground/[0.06] active:bg-sheet-foreground/[0.12]' : 'hover:bg-foreground/[0.04] active:bg-foreground/[0.08]';
  const many = !!onPickMany;

  const [text, setText] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [list, setList] = React.useState<{ name: string | null; songs: SongChart[] } | null>(null);
  const [checked, setChecked] = React.useState<Set<number>>(new Set());
  const [filter, setFilter] = React.useState('');
  const [dragging, setDragging] = React.useState(false);

  React.useEffect(() => onListChange?.(!!list), [list, onListChange]);

  const showList = (pl: { name: string | null; songs: SongChart[] }) => {
    setList(pl);
    // The whole list, never filtered on the title (case 305); adding songs,
    // the ones named like the search come ticked (case 44).
    setFilter('');
    setChecked(new Set(many ? pl.songs.map((s, i) => (matchesTitle(s, query) ? i : -1)).filter((i) => i >= 0) : []));
  };

  const readLink = (value: string) => {
    setText(value);
    setList(null);
    if (!value.trim()) return setError(null);
    try {
      const pl = parseIrealLink(value);
      setError(null);
      // Web: the forum window opened from here has done its job.
      if (!inApp) closeForumWindow();
      if (pl.songs.length === 1 && !many) onPick?.(pl.songs[0]);
      else showList(pl);
    } catch {
      setError(t('This is not an iReal Pro link.'));
    }
  };

  const browse = async () => {
    setError(null);
    try {
      const link = await browseIrealForum(t('iReal Pro forum'), { close: t('Close'), back: t('Back') }, query);
      if (link) readLink(link);
    } catch (e) {
      setError(
        !inApp && (e as Error)?.message === 'blocked'
          ? t('Your browser blocked the forum window. Allow pop-ups for BandWith and try again.')
          : t('Could not open the forum. Try again.'),
      );
    }
  };

  /** Web: the link copied in the forum window, read on the tap (browsers ask once). */
  const pasteLink = async () => {
    setError(null);
    try {
      const value = await navigator.clipboard.readText();
      const link = irealLinkFrom({ getData: () => value });
      if (link) readLink(link);
      else setError(t('The clipboard has no iReal Pro link: copy one in the forum first.'));
    } catch {
      setError(t('Could not read the clipboard: paste into the box below.'));
    }
  };

  /** Web: a link dragged from the forum window onto the box. */
  const dropProps = inApp
    ? {}
    : {
        onDragOver: (e: React.DragEvent) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          if (!dragging) setDragging(true);
        },
        onDragLeave: (e: React.DragEvent) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
        },
        onDrop: (e: React.DragEvent) => {
          e.preventDefault();
          setDragging(false);
          const link = irealLinkFrom(e.dataTransfer);
          if (link) readLink(link);
          else setError(t('This is not an iReal Pro link.'));
        },
      };

  const matches = React.useMemo(() => {
    if (!list) return [];
    const q = norm(filter);
    const all = list.songs.map((s, i) => ({ s, i }));
    return q ? all.filter(({ s }) => norm(s.title).includes(q) || norm(s.composer || '').includes(q)) : all;
  }, [list, filter]);

  const toggle = (i: number) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  const n = checked.size;

  const errorLine = error && (
    <p role="alert" className="bw-body-sm text-destructive">
      {error}
    </p>
  );

  if (list) {
    return (
      <div className={cn('flex flex-col gap-3', fg)} data-ireal-list>
        <div className="flex items-center gap-2">
          <span className={cn('flex-1 min-w-0 bw-label-sm truncate', soft)}>
            {list.songs.length === 1 ? t('{name} · 1 song', { name: list.name || t('Playlist') }) : t('{name} · {count} songs', { name: list.name || t('Playlist'), count: list.songs.length })}
          </span>
          <button
            type="button"
            onClick={() => {
              setList(null);
              setText('');
            }}
            className={cn('shrink-0 min-h-9 px-2 bw-label-sm underline underline-offset-2', soft)}
          >
            {t('Change')}
          </button>
        </div>
        {list.songs.length > 1 && (
          <PillField
            tone={dark ? 'sheet' : 'default'}
            label={t('Find a song')}
            hideLabel
            icon={<Search className="w-5 h-5" />}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t('Find a song')}
            trailing={
              filter ? (
                <button type="button" onClick={() => setFilter('')} aria-label={t('Clear search')} className={cn('-m-2 p-2 shrink-0', soft)}>
                  <X className="w-4 h-4" />
                </button>
              ) : undefined
            }
          />
        )}
        {matches.length === 0 ? (
          <p className={cn('bw-body-sm', soft)}>{t('No songs match.')}</p>
        ) : (
          <ul className="grid grid-cols-1 gap-1 -mx-2" aria-label={list.name || t('Playlist')}>
            {matches.slice(0, LIST_MAX).map(({ s, i }) => {
              const on = checked.has(i);
              const detail = [s.composer, chartSummary(s)].filter(Boolean).join(' · ');
              return (
                <li key={`${s.title}-${i}`}>
                  <button
                    type="button"
                    {...(many ? { role: 'checkbox', 'aria-checked': on } : {})}
                    onClick={() => (many ? toggle(i) : onPick?.(s))}
                    disabled={busy}
                    className={cn('w-full min-h-12 px-3 py-2 rounded-2xl text-left flex items-center gap-3 disabled:opacity-60', hover)}
                  >
                    {many && (
                      <span
                        aria-hidden
                        className={cn(
                          'w-6 h-6 shrink-0 rounded-[8px] border-2 flex items-center justify-center',
                          on
                            ? dark
                              ? 'bg-sheet-foreground border-sheet-foreground text-sheet'
                              : 'bg-foreground border-foreground text-background'
                            : dark
                              ? 'border-sheet-foreground/50'
                              : 'border-foreground/40',
                        )}
                      >
                        {on && <Check className="w-4 h-4" />}
                      </span>
                    )}
                    <span className="flex-1 min-w-0 flex flex-col">
                      <span className={LIST_TITLE}>{s.title}</span>{' '}
                      {detail && <span className={cn('bw-body-sm truncate', soft)}>{detail}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {matches.length > LIST_MAX && (
          <p className={cn('bw-body-sm', soft)}>{t('Showing {shown} of {count}: type to narrow the list.', { shown: LIST_MAX, count: matches.length })}</p>
        )}
        {errorLine}
        {many &&
          (n > 0 ? (
            <PillButton
              variant={dark ? 'white' : 'primary'}
              size="md"
              loading={busy}
              onClick={() => onPickMany?.(list.songs.filter((_, i) => checked.has(i)))}
            >
              {n === 1 ? t('Import 1 song') : t('Import {count} songs', { count: n })}
            </PillButton>
          ) : (
            <p className={cn('bw-body-sm', soft)} aria-live="polite">
              {t('Tick the songs to import.')}
            </p>
          ))}
      </div>
    );
  }

  return (
    <div
      {...dropProps}
      className={cn(
        'flex flex-col gap-4',
        fg,
        !inApp && '-m-2 p-2 rounded-[20px] outline-2 outline-dashed outline-transparent transition-[outline-color]',
        dragging && (dark ? 'outline-sheet-foreground/60 bg-sheet-foreground/[0.06]' : 'outline-foreground/50 bg-foreground/[0.04]'),
      )}
    >
      {editableQuery && (
        <PillField
          tone={dark ? 'sheet' : 'default'}
          label={t('Search the forum')}
          icon={<Search className="w-5 h-5" />}
          value={query}
          onChange={(e) => onQuery?.(e.target.value)}
          placeholder={t('e.g. Autumn Leaves')}
          enterKeyHint="search"
          autoComplete="off"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void browse();
            }
          }}
        />
      )}
      <p className={cn('bw-body-md', dark ? 'text-sheet-foreground/85' : 'text-muted-foreground')}>
        {inApp
          ? query.trim()
            ? t('The iReal Pro forum opens on your search. Tap a song or a playlist: its chords come straight here.')
            : t('Browse the iReal Pro forum and tap a song or a playlist: its chords come straight here.')
          : t('The iReal Pro forum opens beside the app, on your search. Drag a song or a playlist from it onto this box, or paste its link below.')}
      </p>
      <div className="flex flex-wrap gap-2">
        <PillButton variant={dark ? 'white' : 'primary'} size="md" fullWidth={false} icon={<Globe className="w-4 h-4" />} onClick={() => void browse()}>
          {query.trim() ? t('Search the iReal Pro forum') : inApp ? t('Browse the iReal Pro forum') : t('Open the iReal Pro forum')}
        </PillButton>
        {!inApp && (
          <PillButton variant="ghost" size="md" fullWidth={false} className={fg} icon={<FileText className="w-4 h-4" />} onClick={() => void pasteLink()}>
            {t('Paste link')}
          </PillButton>
        )}
      </div>
      {dragging && (
        <p className="bw-label-sm" aria-live="polite">
          {t('Drop the link here')}
        </p>
      )}
      <div role="separator" className={cn('flex items-center gap-3', dark ? 'text-sheet-foreground/60' : 'text-muted-foreground')}>
        <span className={cn('flex-1 h-px', dark ? 'bg-sheet-foreground/20' : 'bg-border')} />
        <span className="bw-label-sm">{t('or paste a link')}</span>
        <span className={cn('flex-1 h-px', dark ? 'bg-sheet-foreground/20' : 'bg-border')} />
      </div>
      <PillField
        tone={dark ? 'sheet' : 'default'}
        label={t('iReal Pro link')}
        value={text.length > 200 ? `${text.slice(0, 200)}…` : text}
        // A long pasted link shows shortened: editing it starts over.
        onChange={(e) => readLink(text.length > 200 ? '' : e.target.value)}
        onPaste={(e) => {
          const v = e.clipboardData.getData('text');
          if (v) {
            e.preventDefault();
            readLink(v);
          }
        }}
        placeholder="irealb://…"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
      />
      {errorLine}
    </div>
  );
};
