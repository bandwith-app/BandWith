import React from 'react';
import { Check, Play } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import type { SongTab } from '@/lib/songPage/opening';
import '@/styles/song-reading.css';

/** A menu of the song page. Away it is off the page for everyone: no touch, no focus, no screen reader. */
export const SongMenuBar = React.forwardRef<HTMLDivElement, { side: 'top' | 'bottom'; away: boolean; over: boolean; onTouch?: () => void; children: React.ReactNode }>(
  ({ side, away, over, onTouch, children }, ref) => (
    <div
      ref={ref}
      data-menu={side}
      data-away={away || undefined}
      data-over={over || undefined}
      // `inert` as an attribute: React 18 doesn't know it as a prop.
      {...((away ? { inert: '' } : {}) as object)}
      aria-hidden={away || undefined}
      onPointerDown={onTouch}
      onKeyDown={onTouch}
      className={cn('bg-background', over ? cn('absolute inset-x-0 z-30 border-border', side === 'top' ? 'top-0 border-b' : 'bottom-0 border-t') : cn('shrink-0', side === 'bottom' && 'border-t border-border'))}
    >
      {children}
    </div>
  ),
);
SongMenuBar.displayName = 'SongMenuBar';

export interface QuickItem {
  id: string;
  label: string;
  value: React.ReactNode;
  control: React.ReactNode;
}

/** What changes most often, one tap away; the rest is in My setup. A tap puts the item's own control in the row. */
export const QuickRow: React.FC<{ items: QuickItem[] }> = ({ items }) => {
  const t = useT();
  const [open, setOpen] = React.useState<string | null>(null);
  const item = items.find((x) => x.id === open);
  const row = React.useRef<HTMLDivElement | null>(null);
  const back = React.useRef<string | null>(null);
  React.useEffect(() => {
    // The keyboard stays where it was: on the pill that opened the control.
    if (open || !back.current) return;
    row.current?.querySelector<HTMLElement>(`[data-q="${back.current}"]`)?.focus({ preventScroll: true });
    back.current = null;
  }, [open]);
  if (!items.length) return null;
  return item ? (
    <div data-quick-open={item.id} className="flex items-center gap-2 min-h-11">
      <span className="flex-1 min-w-0 bw-label-sm truncate">{item.label}</span>
      {item.control}
      <IconButton
        label={t('Done')}
        size="sm"
        variant="ghost"
        icon={<Check />}
        onClick={() => {
          back.current = item.id;
          setOpen(null);
        }}
      />
    </div>
  ) : (
    <div ref={row} data-quick role="group" aria-label={t('Quick settings')} className="flex gap-1.5 overflow-x-auto scrollbar-hide -mx-4 px-4">
      {items.map((x) => (
        <button key={x.id} type="button" data-q={x.id} onClick={() => setOpen(x.id)} className="h-11 px-3.5 rounded-full border border-border shrink-0 inline-flex items-center gap-2 bw-label-sm">
          <span className="text-muted-foreground">{x.label}</span>
          <span className="normal-case">{x.value}</span>
        </button>
      ))}
    </div>
  );
};

/** A tab's name on this page, short: the row holds three, Am and Play. */
export const useTabLabel = () => {
  const t = useT();
  return React.useCallback((v: SongTab) => (v === 'lyrics' ? t('Lyrics') : v === 'structure' ? t('Chart', { context: 'song' }) : t('Score', { context: 'song' })), [t]);
};

/**
 * The last row: the views, the chords' button and Play. It is laid out by the room there is, not
 * by the width of the screen: where a language or the phone's text size is too long, Play keeps only its icon,
 * then the views get closer, then they scroll. Am and Play are always whole.
 */
export const SongMainRow: React.FC<{
  tabs: SongTab[];
  tab: SongTab | null;
  onPick: (tab: SongTab) => void;
  /** Undefined: no chords over these words. */
  chords?: boolean;
  onChords: (on: boolean) => void;
  onPlay?: () => void;
  panelId: string;
}> = ({ tabs, tab, onPick, chords, onChords, onPlay, panelId }) => {
  const t = useT();
  const label = useTabLabel();
  const row = React.useRef<HTMLDivElement | null>(null);
  const list = React.useRef<HTMLDivElement | null>(null);
  const ruler = React.useRef<HTMLSpanElement | null>(null);
  const words = tabs.map(label).join('  ') + (chords === undefined ? '' : ' Am');
  const [room, setRoom] = React.useState('');
  const [fit, setFit] = React.useState({ room: '', level: 0 });
  const level = fit.room === room ? fit.level : 0;
  React.useLayoutEffect(() => {
    const r = row.current;
    const u = ruler.current;
    if (!r || !u || typeof ResizeObserver === 'undefined') return;
    // The ruler is the names as written: it grows with the font and the phone's text size.
    const see = () => setRoom(`${r.clientWidth}:${u.offsetWidth}:${words}`);
    see();
    const ro = new ResizeObserver(see);
    ro.observe(r);
    ro.observe(u);
    return () => ro.disconnect();
  }, [words]);
  React.useLayoutEffect(() => {
    const l = list.current;
    if (l && level < 2 && l.scrollWidth > l.clientWidth + 1) setFit({ room, level: level + 1 });
  }, [room, level, words]);
  // The view being read is in sight when the names scroll.
  React.useLayoutEffect(() => {
    const l = list.current;
    const on = l?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (l && on && l.scrollWidth > l.clientWidth + 1) l.scrollLeft = on.offsetLeft - (l.clientWidth - on.offsetWidth) / 2;
  }, [tab, level, room]);
  const move = (from: number, d: number) => {
    const to = (from + d + tabs.length) % tabs.length;
    onPick(tabs[to]);
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus();
  };
  return (
    <div ref={row} data-main-row data-level={level} className="relative flex items-center gap-2 min-h-11">
      <span ref={ruler} aria-hidden className="absolute invisible whitespace-pre bw-label-sm pointer-events-none">
        {words}
      </span>
      <div className="flex-1 min-w-0 flex items-center gap-1">
        {tabs.length > 0 && (
          <div ref={list} role="tablist" aria-label={t('Song view')} className="relative min-w-0 flex items-center gap-0.5 overflow-x-auto scrollbar-hide">
            {tabs.map((v, i) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={tab === v}
                aria-controls={panelId}
                tabIndex={tab === v ? 0 : -1}
                onClick={() => onPick(v)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight') move(i, 1);
                  else if (e.key === 'ArrowLeft') move(i, -1);
                  else return;
                  e.preventDefault();
                }}
                className="group h-11 shrink-0 flex items-center outline-none"
              >
                <span
                  className={cn(
                    'h-9 rounded-full inline-flex items-center bw-label-sm whitespace-nowrap group-focus-visible:outline-2 group-focus-visible:-outline-offset-2 group-focus-visible:outline-ring',
                    level >= 2 ? 'px-2' : 'px-3',
                    tab === v ? 'bg-surface-inverse text-surface-inverse-foreground' : 'text-muted-foreground',
                  )}
                >
                  {label(v)}
                </span>
              </button>
            ))}
          </div>
        )}
        {chords !== undefined && (
          <button type="button" aria-label={t('Chords')} aria-pressed={chords} title={t('Chords')} onClick={() => onChords(!chords)} className="w-11 h-11 shrink-0 flex items-center justify-center">
            <span
              aria-hidden
              className={cn('w-9 h-9 rounded-full border-[1.5px] flex items-center justify-center bw-label-sm normal-case', chords ? 'border-foreground bg-card text-card-foreground' : 'border-border text-muted-foreground')}
            >
              Am
            </span>
          </button>
        )}
      </div>
      {onPlay && (
        <PillButton data-play size="md" fullWidth={false} aria-label={t('Play', { context: 'song' })} className={cn('shrink-0', level >= 1 && 'w-11 px-0')} icon={<Play className="w-[18px] h-[18px] shrink-0" />} onClick={onPlay}>
          {level >= 1 ? null : t('Play', { context: 'song' })}
        </PillButton>
      )}
    </div>
  );
};
