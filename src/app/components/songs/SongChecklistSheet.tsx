import React from 'react';
import { SongWords } from '@/app/components/strong/SongRows';
import { FormSheet, IconButton, SearchField } from '@/app/components/bw';
import { PillField } from '@/app/components/bw/Form';
import { KeyField } from './KeyField';
import { AlertCircle, AlertTriangle, Check, Pencil, RefreshCw } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { EmptyState, NoMatch } from '@/app/components/ui/EmptyState';
import { tickWords } from '@/lib/tickWords';

export interface ChecklistRow {
  id: string;
  title: string;
  artist?: string | null;
  songKey?: string | null;
  /** Not ticked when the sheet opens, whatever the others are (a line that may not be a song). */
  off?: boolean;
}

/**
 * A list of songs to tick, and one action for the ticked ones: the song list
 * import's preview ("Add 12 songs", nothing made before it) and "Delete
 * songs" in the Repertoire options (partner 12-02: a bad import made ~120
 * songs and they could only be deleted one by one). Portaled to <body>, so
 * it works over every hub, rail and Duo posture.
 */
export const SongChecklistSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  overline?: string;
  rows: ChecklistRow[];
  /** Ticked when the sheet opens (all, or none). */
  initiallyChecked: boolean;
  /** Lines above the list (counts, what was left out). */
  summary?: React.ReactNode;
  /** A warning above the list. */
  warning?: string | null;
  /** The primary button's label for n ticked songs. */
  actionLabel: (n: number) => string;
  danger?: boolean;
  busy?: boolean;
  /** A search box over the list (a whole library). */
  searchable?: boolean;
  /**
   * The action failed (case 65): said above the list, with Try again, and the
   * sheet stays with the songs as ticked.
   */
  error?: string | null;
  onConfirm: (ids: string[]) => void;
  /** Each line can be corrected before it is added (the song list's preview, walk 2-D3). */
  onEdit?: (id: string, to: { title: string; artist: string; songKey: string }) => void;
}> = ({ open, onClose, title, overline, rows, initiallyChecked, summary, warning, actionLabel, danger, busy, searchable, error, onConfirm, onEdit }) => {
  const t = useT();
  /** The line being corrected, as typed. */
  const [edit, setEdit] = React.useState<{ id: string; was: string; title: string; artist: string; songKey: string } | null>(null);
  /** Kept as typed: "Add" with the line still open takes it. A title emptied is the one the line had. */
  const type = (next: NonNullable<typeof edit>) => {
    setEdit(next);
    onEdit?.(next.id, { title: next.title.trim() || next.was, artist: next.artist.trim(), songKey: next.songKey });
  };
  const [checked, setChecked] = React.useState<Set<string>>(new Set());
  const [query, setQuery] = React.useState('');
  React.useEffect(() => {
    if (!open) return;
    setChecked(new Set(initiallyChecked ? rows.filter((r) => !r.off).map((r) => r.id) : []));
    setQuery('');
    setEdit(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
  }, [open]);

  // A failed import shows its error where the sheet is looked at (scrolled
  // to the list in landscape, it was above the fold).
  const errorRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (error) errorRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [error]);
  const q = query.trim().toLowerCase();
  const shown = q ? rows.filter((r) => r.title.toLowerCase().includes(q) || (r.artist || '').toLowerCase().includes(q)) : rows;
  const allShown = shown.length > 0 && shown.every((r) => checked.has(r.id));
  const toggle = (id: string) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleShown = () =>
    setChecked((prev) => {
      const next = new Set(prev);
      for (const r of shown) {
        if (allShown) next.delete(r.id);
        else next.add(r.id);
      }
      return next;
    });
  const n = rows.filter((r) => checked.has(r.id)).length;
  const confirm = () => onConfirm(rows.filter((r) => checked.has(r.id)).map((r) => r.id));

  return (
    <FormSheet
      open={open}
      onClose={onClose}
      title={title}
      overline={overline}
      zIndex={150}
      // A long list to read: on the Duo as a laptop it takes both halves (walk 4-W5).
      className="bw-sheet-tall"
      closesAnywhere
      primary={{
        label: actionLabel(n),
        onClick: confirm,
        disabled: n === 0 || busy,
        loading: busy,
      }}
      secondary={{ label: t('Cancel'), onClick: onClose, disabled: busy }}
    >
      <div className="flex flex-col gap-3">
        {/* What is above the list: on the Duo as a laptop it keeps the upright half, the songs the flat one. */}
        <div className="bw-checklist-top flex flex-col gap-3">
        {error && (
          <div ref={errorRef} role="alert" className="flex flex-col gap-3 p-3 rounded-[16px] border-2 border-destructive">
            <p className="flex gap-3 items-start bw-body-md font-medium">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-destructive" aria-hidden />
              <span className="min-w-0 [overflow-wrap:anywhere]">{error}</span>
            </p>
            <PillButton variant="dark" size="sm" fullWidth={false} className="self-start" icon={<RefreshCw className="w-4 h-4" />} onClick={confirm} loading={busy} disabled={n === 0}>
              {t('Try again')}
            </PillButton>
          </div>
        )}
        {summary && <div className="bw-body-md text-sheet-foreground/85 flex flex-col gap-1">{summary}</div>}
        {warning && (
          <p role="alert" className="flex gap-3 items-start p-3 rounded-[16px] bg-sheet-foreground/[0.08] bw-body-md">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
            <span className="min-w-0">{warning}</span>
          </p>
        )}
        {searchable && <SearchField value={query} onChange={setQuery} label={t('Search songs')} placeholder={t('Search songs, artists…')} />}
        <div className="flex items-center justify-between gap-3">
          <span className="bw-label-sm text-sheet-foreground/75" aria-live="polite">
            {t('{n} of {total} selected', { n, total: rows.length })}
          </span>
          <button type="button" onClick={toggleShown} disabled={shown.length === 0} className="bw-label-sm underline underline-offset-2 min-h-11 px-2">
            {allShown ? t('Select none') : t('Select all')}
          </button>
        </div>
        </div>
        <NoMatch read when={rows.length > 0 && shown.length === 0} query={query} onClear={() => setQuery('')} sheet />
        <ul className="flex flex-col gap-1" aria-label={title}>
          {shown.map((r) => {
            const on = checked.has(r.id);
            if (edit?.id === r.id) {
              return (
                <li key={r.id} data-line-edit className="flex flex-col gap-3 p-3 rounded-[16px] bg-sheet-foreground/[0.08]">
                  <PillField label={t('Title')} value={edit.title} onChange={(e) => type({ ...edit, title: e.target.value })} autoComplete="off" autoFocus />
                  <PillField label={t('Artist')} value={edit.artist} onChange={(e) => type({ ...edit, artist: e.target.value })} autoComplete="off" />
                  <KeyField label={t('Key')} value={edit.songKey} onChange={(songKey) => type({ ...edit, songKey })} />
                  <PillButton variant="dark" size="sm" fullWidth={false} className="self-start" onClick={() => setEdit(null)}>
                    {t('Done')}
                  </PillButton>
                </li>
              );
            }
            return (
              <li key={r.id} className="flex items-center gap-1">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => toggle(r.id)}
                  className="w-full min-h-12 flex items-center gap-3 px-3 py-2 rounded-[16px] text-left active:bg-sheet-foreground/[0.08]"
                >
                  <span
                    aria-hidden
                    className={cn(
                      'w-6 h-6 shrink-0 rounded-[8px] border-2 flex items-center justify-center',
                      on ? (danger ? 'bg-destructive border-transparent text-white' : 'bg-sheet-foreground border-sheet-foreground text-sheet') : 'border-sheet-foreground/50',
                    )}
                  >
                    {on && <Check className="w-4 h-4" />}
                  </span>
                  <SongWords on title={r.title} artist={r.artist} songKey={r.songKey} className={tickWords(on)} />
                </button>
                {onEdit && <IconButton size="sm" icon={<Pencil />} label={t('Edit {title}', { title: r.title })} onClick={() => setEdit({ id: r.id, was: r.title, title: r.title, artist: r.artist ?? '', songKey: r.songKey ?? '' })} />}
              </li>
            );
          })}
        </ul>
      </div>
    </FormSheet>
  );
};
