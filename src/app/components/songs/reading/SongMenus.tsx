import React from 'react';
import { Check } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { watchSize } from '@/lib/watchSize';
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
  /** The label on the pill, where the full one doesn't fit three to a row; opened, the setting has its full name. */
  short?: string;
  /** The value says what it is without a label ("A +2"): on the smallest phones it stands alone. */
  plain?: boolean;
  value: React.ReactNode;
  /** Opens in the row. Without it a tap is the change itself (`onTap`). */
  control?: React.ReactNode;
  onTap?: () => void;
}

/** What changes most often, one tap away; the rest is in My setup. A tap puts the item's own control in the row. */
export const QuickRow: React.FC<{ items: QuickItem[]; inline?: boolean; onOpen?: (open: boolean) => void }> = ({ items, inline, onOpen }) => {
  const t = useT();
  const [open, setOpened] = React.useState<string | null>(null);
  const setOpen = (id: string | null) => {
    setOpened(id);
    onOpen?.(id !== null);
  };
  const said = React.useRef(onOpen);
  React.useEffect(() => void (said.current = onOpen));
  // Gone with a setting open (the song starts): what stepped aside for it comes back.
  React.useEffect(() => () => said.current?.(false), []);
  const item = items.find((x) => x.id === open && x.control);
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
    <div data-quick-open={item.id} className={cn('flex items-center gap-2 min-h-11', inline && 'flex-1 min-w-0')}>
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
    <div ref={row} data-quick role="group" aria-label={t('Quick settings')} className={cn('flex gap-1.5', inline ? 'shrink-0 ml-auto' : 'overflow-x-auto scrollbar-hide -mx-4 px-4')}>
      {items.map((x) => (
        <button key={x.id} type="button" data-q={x.id} onClick={() => (x.onTap ? x.onTap() : setOpen(x.id))} className="h-11 px-3.5 rounded-full border border-border shrink-0 inline-flex items-center gap-2 bw-label-sm">
          <span className={cn('text-muted-foreground', x.plain && !inline && 'max-[359px]:sr-only')}>{x.short ?? x.label}</span>
          <span className="normal-case">{x.value}</span>
        </button>
      ))}
    </div>
  );
};

/** A tab's name on this page, short: the row holds three, Chords and Play. */
export const useTabLabel = () => {
  const t = useT();
  return React.useCallback((v: SongTab) => (v === 'lyrics' ? t('Lyrics') : v === 'structure' ? t('Chart', { context: 'song' }) : t('Score', { context: 'song' })), [t]);
};

/** What stands between the views and Play when the last row is the only one (a phone on its side). */
export interface RowMiddle {
  /** Changes when its width may. */
  key: string;
  /** `alone(true)`: the views step aside (a quick setting opened). */
  node?: (alone: (on: boolean) => void) => React.ReactNode;
  /** Its own row over this one, where it doesn't fit in it. */
  above?: React.ReactNode;
}

/**
 * The last row: the views, the chords' button and Play. It is laid out by the room there is, not
 * by the width of the screen: where a language or the phone's text size is too long, Play keeps only its icon,
 * then the views get closer, then they have a line of their own over Chords and Play. No name is ever cut.
 */
export const SongMainRow: React.FC<{
  tabs: SongTab[];
  tab: SongTab | null;
  onPick: (tab: SongTab) => void;
  /** Undefined: no chords over these words. */
  chords?: boolean;
  onChords: (on: boolean) => void;
  /** Undefined: nothing to play. */
  play?: { is: string; label: string; short: string; icon: React.ReactNode; onPress: () => void };
  panelId: string;
  /** The first that fits is there; the last is taken as it is. */
  middle?: RowMiddle[];
}> = ({ tabs, tab, onPick, chords, onChords, play, panelId, middle }) => {
  const t = useT();
  const label = useTabLabel();
  const row = React.useRef<HTMLDivElement | null>(null);
  const list = React.useRef<HTMLDivElement | null>(null);
  const ruler = React.useRef<HTMLSpanElement | null>(null);
  const words = tabs.map(label).join('  ') + (chords === undefined ? '' : `  ${t('Chords')}`);
  const [room, setRoom] = React.useState('');
  const [fit, setFit] = React.useState({ room: '', level: 0 });
  const midRoom = `${room}|${middle?.map((m) => m.key).join('|') ?? ''}|${play?.is ?? ''}`;
  const [mid, setMid] = React.useState({ room: '', at: 0 });
  const last = Math.max(0, (middle?.length ?? 0) - 1);
  const at = Math.min(mid.room === midRoom ? mid.at : 0, last);
  const chosen = middle?.[at];
  // Something else to try first: on one line, or a value that changes (Size: 24) would bring the quick settings back on two.
  const level = at === last && fit.room === room ? fit.level : 0;
  const [alone, setAlone] = React.useState(false);
  const only = alone && !!chosen?.node;
  React.useLayoutEffect(() => {
    const r = row.current;
    const u = ruler.current;
    if (!r || !u) return;
    // The ruler is the names as written: it grows with the font and the phone's text size.
    return watchSize([r, u], () => setRoom(`${r.clientWidth}:${u.offsetWidth}:${words}`));
  }, [words]);
  React.useLayoutEffect(() => {
    const r = row.current;
    if (r && !only && at < last && r.scrollWidth > r.clientWidth + 1) setMid({ room: midRoom, at: at + 1 });
  }, [midRoom, at, last, only]);
  React.useLayoutEffect(() => {
    const l = list.current;
    if (l && at === last && level < 3 && l.scrollWidth > l.clientWidth + 1) setFit({ room, level: level + 1 });
  }, [room, level, words, at, last]);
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
    <>
      {chosen?.above && <div className="pb-1.5">{chosen.above}</div>}
      {/* It fits itself (level): a word given its own line pushed the rest off the screen, on its side with the largest text. */}
      <div ref={row} data-main-row data-one-row data-measured data-level={level} data-middle={middle ? at : undefined} className={cn('relative flex items-center gap-2 min-h-11', level >= 3 && 'flex-wrap gap-y-1')}>
        <span ref={ruler} aria-hidden className="absolute invisible whitespace-pre bw-label-sm pointer-events-none">
          {words}
        </span>
        <div className={cn('items-center gap-1', only ? 'hidden' : level >= 3 ? 'contents' : 'flex', at < last ? 'shrink-0' : 'flex-1 min-w-0')}>
          {tabs.length > 0 && (
            <div ref={list} role="tablist" aria-label={t('Song view')} className={cn('relative min-w-0 flex items-center gap-0.5 overflow-x-auto scrollbar-hide', level >= 3 && 'basis-full')}>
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
            // A switch, not a view: outlined, with the app's check while the chords are over the words.
            <button type="button" data-chords aria-pressed={chords} title={chords ? t('Hide the chords') : t('Show the chords')} onClick={() => onChords(!chords)} className="h-11 shrink-0 flex items-center">
              <span
                className={cn('h-9 rounded-full border-[1.5px] inline-flex items-center gap-1.5 bw-label-sm whitespace-nowrap', // As wide on as off (the check and its gap, 20 px): nothing beside it moves.
                  chords ? (level >= 2 ? 'px-2' : 'px-3') : level >= 2 ? 'px-[18px]' : 'px-[22px]', chords ? 'border-foreground bg-card text-card-foreground' : 'border-border text-muted-foreground')}
              >
                {chords && <Check aria-hidden className="w-3.5 h-3.5 shrink-0" />}
                {t('Chords')}
              </span>
            </button>
          )}
        </div>
        {chosen?.node?.(setAlone)}
        {play && (
          // Playing, its icon says it all, and the views keep their room.
          <PillButton data-play={play.is} size="md" fullWidth={false} aria-label={play.label} title={play.label} className={cn('shrink-0', level >= 3 && 'ml-auto', (level >= 1 || play.is === 'playing' || play.is === 'loading') && 'w-11 px-0')} icon={play.icon} onClick={play.onPress}>
            {level >= 1 || play.is === 'playing' || play.is === 'loading' ? null : play.short}
          </PillButton>
        )}
      </div>
    </>
  );
};
