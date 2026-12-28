import { motion } from 'motion/react';
import { useSheetDrag } from '@/app/components/bw/useSheetDrag';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { AboveButtonHome, AboveButtonSlot } from '@/app/components/bw/AboveButton';
import { MonthCarousel, type MonthCarouselHandle } from './MonthCarousel';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Calendar, ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, X, AlertTriangle } from '@/app/components/icons';
import { SheetTitle } from '@/app/components/bw/SheetTitle';
import { cn } from './utils';
import { IconButton } from '@/app/components/bw/Screen';
import { RailSheet } from '@/lib/railActions';
import { useSystemBack } from '@/lib/backStack';
import { PillButton } from '@/app/components/bw/Form';
import { useLargeText } from '@/lib/textScale';
import { dateName, t, useT, intlLocale, weekdayInitials } from '@/lib/i18n';
import { useBandFreeDays } from '@/lib/bandAvailability';
import { FreeHeatLegend, heatStyle, freeTone } from './FreeHeat';
import { isCancelledGig } from '@/lib/eventStatus';
import { daysOf } from '@/lib/recurrenceSkips';
import { addDaysLocal as addDays } from '@/lib/assetStatus';

export type DatePickerEventKind = 'gig' | 'rehearsal' | 'personal' | 'quote';

/** An existing event shown on the calendar (dot on the day + conflict hint). */
export interface DatePickerEvent {
  /** "YYYY-MM-DD" (a longer ISO string is truncated to the day). */
  date: string;
  kind: DatePickerEventKind;
}

/** Minimal event shape (structurally compatible with EventCard's EventData). */
interface PickerSourceEvent {
  eventId?: string;
  date?: string;
  status?: string;
  eventType?: string;
  band_id?: string;
  cancelled?: boolean;
  is_recurring?: boolean;
  recurrence_rule?: unknown;
}

/**
 * Maps app events to DatePicker events. Same kind rules as the calendar
 * (EventsView `calendarKind`). `excludeEventId` drops the event being edited.
 * A repeating rehearsal is on each of its dates, a year from today: before, only
 * its first one was marked and "next Tuesday" looked free.
 */
export const toDatePickerEvents = (
  list: PickerSourceEvent[] | undefined,
  excludeEventId?: string,
  today: string = getTodayStr(),
): DatePickerEvent[] =>
  (list || [])
    .filter(e => !!e.date && !isCancelledGig(e) && (!excludeEventId || e.eventId !== excludeEventId))
    .flatMap(e => {
      const s = (e.status || '').toUpperCase();
      const kind: DatePickerEventKind =
        s === 'REHEARSAL' || e.eventType === 'rehearsal'
          ? 'rehearsal'
          : s === 'QUOTE' || s === 'QUOTED' || e.eventType === 'quote'
            ? 'quote'
            : !e.band_id
              ? 'personal'
              : 'gig';
      const own = String(e.date).slice(0, 10);
      if (!e.is_recurring || !e.recurrence_rule) return [{ date: own, kind }];
      // A first date in the past keeps its mark too, unless it was deleted.
      return daysOf(e, own < today ? own : today, addDays(today, 366)).map(date => ({ date, kind }));
    });

const kindNoun = (kind: DatePickerEventKind): string => {
  switch (kind) {
    case 'gig': return t('gig');
    case 'rehearsal': return t('rehearsal');
    case 'quote': return t('quote');
    case 'personal': return t('personal event');
  }
};

/** "Dec 12 has a gig" (whole sentence per kind, so each language can word it). */
const dayHasKind = (day: string, kind: DatePickerEventKind): string => {
  switch (kind) {
    case 'gig': return t('{day} has a gig', { day });
    case 'rehearsal': return t('{day} has a rehearsal', { day });
    case 'quote': return t('{day} has a quote', { day });
    case 'personal': return t('{day} has a personal event', { day });
  }
};

export interface DatePickerProps {
  value?: string; // "YYYY-MM-DD" or ""
  onChange: (value: string) => void;
  className?: string;
  /** The day is what the page is about: written whole (it wraps, never cut), without this year's number. */
  lead?: boolean;
  disabled?: boolean;
  placeholder?: string;
  id?: string;
  showIcon?: boolean;
  showShortcuts?: boolean;
  accentColor?: string;
  /** Existing events: each day gets a small kind dot, and a busy day shows a hint above the CTA. */
  events?: DatePickerEvent[];
  /**
   * Free-slot heatmap: each day shows how many members of the band are free
   * in their calendars (counts only, bw_band_free_slots). With start/end only
   * events overlapping that window count.
   */
  availability?: DatePickerAvailability | null;
  /** Opens it instead of the field with the date (a chip among chips). */
  trigger?: React.ReactElement;
  /** "YYYY-MM-DD", the other end of a period: the days before it are off, and an empty picker opens on its month. */
  min?: string;
}

export interface DatePickerAvailability {
  bandId?: string | null;
  /** "HH:MM" window (optional). */
  start?: string | null;
  end?: string | null;
  /** The event being edited does not count as busy. */
  excludeEventId?: string | null;
}

export const getTodayStr = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const getTomorrowStr = (): string => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const getNextWeekendStr = (): string => {
  const d = new Date();
  const day = d.getDay(); // 0 is Sunday, 6 is Saturday
  const daysUntilSaturday = day === 6 ? 7 : (6 - day || 7);
  d.setDate(d.getDate() + daysUntilSaturday);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** `short`: without the year when it is this year's. */
export const formatDisplayDate = (dateStr: string, short = false): string => {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T00:00:00');
  if (isNaN(d.getTime())) return dateStr;

  const todayStr = getTodayStr();
  const tomorrowStr = getTomorrowStr();

  const formatted = dateName(d, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(short && dateStr.slice(0, 4) === todayStr.slice(0, 4) ? {} : { year: 'numeric' as const }),
  });

  if (dateStr === todayStr) {
    return t('Today · {date}', { date: formatted });
  }
  if (dateStr === tomorrowStr) {
    return t('Tomorrow · {date}', { date: formatted });
  }
  return formatted;
};
/* ───────────────────────────── Picker sheet ─────────────────────────────
 * Bottom sheet used by the Date / Time pickers (Figma "Picker / Date" 26:762,
 * "Picker / Time" 26:930): light Sheet Header (grabber, overline, H1 title,
 * Outline SM close) over a scrim. Built on Radix Dialog so it portals out of
 * transformed wizard containers and keeps focus / Escape / outside-click
 * handling. Exported for TimePicker.
 * ───────────────────────────────────────────────────────────────────────── */

export interface PickerSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Element that opens the sheet (rendered through Dialog.Trigger asChild). */
  trigger: React.ReactElement;
  overline?: React.ReactNode;
  title: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  /** Stacking order of the sheet (scrim sits one below). */
  zIndex?: number;
  contentStyle?: React.CSSProperties;
}

export const PickerSheet: React.FC<PickerSheetProps> = ({
  open,
  onOpenChange,
  trigger,
  overline,
  title,
  footer,
  children,
  zIndex = 150,
  contentStyle,
}) => {
  const t = useT();
  const drag = useSheetDrag(() => onOpenChange(false));
  // Android Back / Escape close this picker only, not the sheet it opened from.
  useSystemBack(open, () => {
    onOpenChange(false);
    return true;
  });
  return (
  <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
    <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay
        className="bw-rail-sheet fixed inset-0 bg-black/60 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0"
        style={{ zIndex: zIndex - 1 }}
      />
      <DialogPrimitive.Content asChild aria-describedby={undefined}>
      <motion.div
        {...drag.sheet}
        data-picker-sheet=""
        className={cn(
          // bw-picker: on the iPhone Duo open the form that asked moves to the
          // leading page while the picker is open (src/styles/duo-panes.css).
          'bw-rail-sheet bw-picker bw-sheet-card fixed inset-x-0 bottom-0 mx-auto max-w-[520px] max-h-[88dvh] flex flex-col',
          'bg-background text-foreground rounded-t-3xl shadow-[0_-8px_40px_rgba(0,0,0,0.35)] outline-none select-none',
          'data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom duration-300',
        )}
        style={{ zIndex, ...contentStyle }}
      >
        <AboveButtonHome>
        {/* Sheet Header (Style=Light): swipe it down to close */}
        <div className="shrink-0 px-5 pt-3 pb-2 flex flex-col gap-3" {...drag.handle}>
          <span className="bw-grabber mx-auto w-10 h-[5px] rounded-full bg-muted-foreground/55" aria-hidden />
          <div className="flex items-center gap-3">
            <div className="flex-1 min-w-0 flex flex-col gap-1">
              {overline && <p data-picker-overline="" className="bw-label-sm text-muted-foreground truncate">{overline}</p>}
              <DialogPrimitive.Title asChild>
                <SheetTitle>{title}</SheetTitle>
              </DialogPrimitive.Title>
            </div>
            {/* iPhone Duo: an existing rail Back closes the picker first
                (Figma "Closed · Picker / Date"). */}
            <RailSheet onClose={() => onOpenChange(false)} />
            <DialogPrimitive.Close asChild>
              <IconButton label={t('Close')} icon={<X />} size="sm" variant="outline" />
            </DialogPrimitive.Close>
          </div>
        </div>

        {/* Sheet body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 pt-4 flex flex-col gap-3">
          {children}
          <AboveButtonSlot className="" />
        </div>
        <div className="shrink-0 px-5 pt-3" style={{ paddingBottom: 'calc(var(--safe-bottom, 0px) + 24px)' }}>
          {footer}
        </div>
        </AboveButtonHome>
      </motion.div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>
  );
};

/** "Select event date…" → "event date" (sheet title); falls back to "Date". */
const titleFromPlaceholder = (placeholder: string, fallback: string): string => {
  const m = placeholder.match(/^select\s+(.+?)[\s.…]*$/i);
  return m ? m[1] : fallback;
};

/** Figma "Selector" SM, Default / Accent states (time & date shortcuts). */
export const PickerChip: React.FC<{ selected?: boolean; onClick: () => void; children: React.ReactNode }> = ({
  selected = false,
  onClick,
  children,
}) => (
  <button
    type="button"
    aria-pressed={selected}
    onClick={onClick}
    className={cn(
      'inline-flex items-center h-7 px-3 rounded-full bw-label-sm whitespace-nowrap shrink-0 transition-[transform,colors] active:scale-[var(--press-scale,0.97)]',
      selected ? 'bg-surface-inverse text-surface-inverse-foreground' : 'border border-border text-muted-foreground',
    )}
  >
    {selected && <Check className="w-3.5 h-3.5 mr-1 shrink-0" aria-hidden />}
    {children}
  </button>
);

const ymd = (y: number, m: number, d: number) =>
  `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

const monthStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);

/** Months from `base` to the month of "YYYY-MM-DD" (0 when empty or invalid). */
const monthsBetween = (base: Date, value: string): number => {
  if (!value) return 0;
  const d = new Date(value + 'T00:00:00');
  if (isNaN(d.getTime())) return 0;
  return (d.getFullYear() - base.getFullYear()) * 12 + (d.getMonth() - base.getMonth());
};

/** Full weeks, Monday first: leading/trailing days of the neighbouring months are shown muted (Figma Calendar Month). */
const monthCells = (year: number, month: number): { day: number; inMonth: boolean }[] => {
  const first = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const prevDays = new Date(year, month, 0).getDate();
  const cells: { day: number; inMonth: boolean }[] = [];
  for (let i = first; i > 0; i--) cells.push({ day: prevDays - i + 1, inMonth: false });
  for (let i = 1; i <= days; i++) cells.push({ day: i, inMonth: true });
  for (let i = 1; cells.length % 7 !== 0; i++) cells.push({ day: i, inMonth: false });
  return cells;
};

/** Days with something on them, each with its kinds ("a gig", "a rehearsal"). */
const kindsByDay = (events?: DatePickerEvent[]) => {
  const map = new Map<string, DatePickerEventKind[]>();
  (events || []).forEach(ev => {
    const key = (ev.date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return;
    const list = map.get(key);
    if (list) {
      if (!list.includes(ev.kind)) list.push(ev.kind);
    } else map.set(key, [ev.kind]);
  });
  return map;
};

/** "⚠ Dec 12 has a gig — Dec 13 is free.": nothing on a day with nothing else. */
export const DayConflictHint: React.FC<{ value: string; events?: DatePickerEvent[]; onPick: (date: string) => void; className?: string }> = ({ value, events, onPick, className }) => {
  const t = useT();
  const conflict = useMemo(() => {
    if (!value) return null;
    const byDay = kindsByDay(events);
    const kinds = byDay.get(value);
    if (!kinds?.length) return null;
    const cursor = new Date(value + 'T00:00:00');
    if (isNaN(cursor.getTime())) return null;
    let nextFree: string | null = null;
    for (let i = 0; i < 366 && !nextFree; i++) {
      cursor.setDate(cursor.getDate() + 1);
      const key = ymd(cursor.getFullYear(), cursor.getMonth(), cursor.getDate());
      if (!byDay.has(key)) nextFree = key;
    }
    const short = (key: string) => dateName(new Date(key + 'T00:00:00'), { month: 'short', day: 'numeric' });
    return { day: short(value), kind: kinds[0], nextFree, nextFreeLabel: nextFree ? short(nextFree) : null };
  }, [value, events]);
  if (!conflict) return null;
  return (
    <p role="status" className={cn('flex items-start gap-2 bw-body-sm text-foreground', className)}>
      <AlertTriangle className="w-4 h-4 shrink-0 mt-px text-foreground" aria-hidden />
      <span>
        {dayHasKind(conflict.day, conflict.kind)}
        {conflict.nextFree && conflict.nextFreeLabel && (
          <>
            {' — '}
            <button type="button" onClick={() => onPick(conflict.nextFree!)} className="relative underline underline-offset-2 cursor-pointer after:absolute after:-inset-3 after:content-['']">
              {conflict.nextFreeLabel}
            </button>{' '}
            {t('is free.')}
          </>
        )}
        {!conflict.nextFree && '.'}
      </span>
    </p>
  );
};

export const DatePicker: React.FC<DatePickerProps> = ({
  value = '',
  onChange,
  lead = false,
  className,
  disabled = false,
  placeholder: placeholderProp,
  id,
  showIcon = true,
  showShortcuts = true,
  accentColor,
  events,
  availability,
  trigger: ownTrigger,
  min,
}) => {
  const t = useT();
  const placeholder = placeholderProp ?? t('Select event date...');
  const [open, setOpen] = useState(false);

  // "YYYY-MM-DD" → kinds on that day (first one wins for the dot colour).
  const eventsByDay = useMemo(() => kindsByDay(events), [events]);

  // Month on screen: an offset from the month the picker opened on, so the
  // calendar can be swiped (MonthCarousel) as well as moved with the arrows.
  const [base] = useState(() => {
    const d = value ? new Date(value + 'T00:00:00') : new Date();
    return isNaN(d.getTime()) ? monthStart(new Date()) : monthStart(d);
  });
  const [offset, setOffset] = useState(() => monthsBetween(base, value));
  const carouselRef = useRef<MonthCarouselHandle>(null);
  const shown = new Date(base.getFullYear(), base.getMonth() + offset, 1);
  const calMonth = shown.getMonth();
  const calYear = shown.getFullYear();

  // Third walk Q7: nothing picked yet, it opens on the first day's month.
  useEffect(() => {
    if (open && !value && min) setOffset(monthsBetween(base, min));
  }, [open, value, min, base]);

  // Sync calendar view when value changes from outside
  useEffect(() => {
    if (value) setOffset(monthsBetween(base, value));
  }, [value, base]);

  const prevMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    carouselRef.current?.animateTo(offset - 1);
  };

  const nextMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    carouselRef.current?.animateTo(offset + 1);
  };

  const dateParts = useMemo(() => {
    if (!value) return null;
    const parts = value.split('-').map(Number);
    return parts.length === 3 && !parts.some(isNaN) ? parts : null;
  }, [value]);

  const selectedYear = dateParts ? dateParts[0] : null;
  const selectedMonth = dateParts ? dateParts[1] - 1 : null;
  const selectedDay = dateParts ? dateParts[2] : null;

  const todayStr = getTodayStr();

  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();

  // Free-slot heatmap for the month on screen (fetched while the sheet is open).
  const monthFrom = ymd(calYear, calMonth, 1);
  const monthTo = ymd(calYear, calMonth, daysInMonth);
  const freeDays = useBandFreeDays({
    bandId: availability?.bandId || undefined,
    from: monthFrom,
    to: monthTo,
    start: availability?.start,
    end: availability?.end,
    excludeEventId: availability?.excludeEventId,
    enabled: open && !!availability?.bandId,
  });
  const freeTotal = freeDays ? freeDays.values().next().value?.total : undefined;
  const selectedFree = value && freeDays ? freeDays.get(value) : undefined;

  // One month's day cells (the month on screen and the two that peek while swiping).
  const heat = !!freeDays;
  const renderGrid = (year: number, month: number, active: boolean) => (
    <div data-month-days className="grid grid-cols-7 gap-x-1 gap-y-2" data-bw-heatmap={heat ? '' : undefined}>
      {monthCells(year, month).map(({ day, inMonth }, i) => {
        if (!inMonth) {
          return (
            <span
              key={i}
              aria-hidden
              className={cn(
                heat ? 'bw-heat-cell h-9 rounded-xl' : 'h-6 rounded-full',
                'bg-foreground/[0.08] flex items-center justify-center bw-label-md text-muted-foreground',
              )}
            >
              {day}
            </span>
          );
        }
        const isSelected = month === selectedMonth && year === selectedYear && day === selectedDay;
        const dayKey = ymd(year, month, day);
        const isToday = dayKey === todayStr;
        const dayKinds = eventsByDay.get(dayKey);
        const free = active && dayKey >= todayStr ? freeDays?.get(dayKey) : undefined;
        return (
          <button
            key={i}
            type="button"
            disabled={!!min && dayKey < min}
            onClick={() => handleSelectDay(dayKey)}
            aria-pressed={isSelected}
            aria-current={isToday ? 'date' : undefined}
            aria-label={`${new Date(year, month, day).toLocaleDateString(intlLocale(), {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}${dayKinds ? `, ${t('has {events}', { events: dayKinds.map(kindNoun).join(` ${t('and')} `) })}` : ''}${
              free ? `, ${t('{free} of {total} free', { free: free.free, total: free.total })}` : ''
            }`}
            className={cn(
              "relative rounded-full flex items-center justify-center bw-label-md transition-colors cursor-pointer after:absolute after:-inset-y-1 after:inset-x-0 after:content-['']",
              heat ? 'bw-heat-cell h-9 flex-col gap-0.5 rounded-xl' : 'h-6',
              isSelected
                ? 'bg-surface-inverse text-surface-inverse-foreground'
                : free && free.free > 0
                  ? 'text-foreground hover:brightness-95'
                  : 'bg-foreground/[0.08] text-foreground hover:bg-foreground/[0.14]',
              isToday && !isSelected && 'ring-[1.5px] ring-inset ring-foreground',
              'disabled:opacity-35 disabled:cursor-default'
            )}
            style={free && !isSelected ? heatStyle(free) : undefined}
          >
            <span className="leading-none">{day}</span>
            {free && (
              <span aria-hidden className="bw-heat-count text-[12px] leading-none font-mono opacity-80">
                {free.free}/{free.total}
              </span>
            )}
            {dayKinds && (
              <span
                aria-hidden
                className="absolute -top-0.5 right-0.5 w-2 h-2 rounded-full ring-[1.5px] ring-background"
                style={{ backgroundColor: `var(--accent-${dayKinds[0]})` }}
              />
            )}
          </button>
        );
      })}
    </div>
  );

  const calMonthName = new Date(calYear, calMonth, 1).toLocaleDateString(intlLocale(), { month: 'long' });

  // A busy day keeps the sheet open so the conflict hint is visible.
  const handleSelectDay = (key: string) => {
    onChange(key);
    if (!eventsByDay.has(key)) setOpen(false);
  };

  const handleSelectShortcut = (dateStr: string) => {
    onChange(dateStr);
    if (!eventsByDay.has(dateStr)) setOpen(false);
  };

  // The day just picked stays in view over what the footer says of it: with large text the footer leaves few weeks.
  // Once for that day, and once more when "3 of 5 free" makes the footer taller: turning the month stays where it is.
  const large = useLargeText();
  const weeksRef = useRef<HTMLDivElement>(null);
  const broughtRef = useRef({ day: '', withFree: false });
  const withFree = !!selectedFree;
  const dayOnScreen = !!value && monthsBetween(base, value) === offset;
  useEffect(() => {
    if (!open) broughtRef.current = { day: '', withFree: false };
    if (!open || !large || !dayOnScreen) return;
    const was = broughtRef.current;
    if (was.day === value && (was.withFree || !withFree)) return;
    const at = requestAnimationFrame(() => {
      const day = weeksRef.current?.querySelector('[aria-pressed="true"]');
      if (!day) return;
      broughtRef.current = { day: value, withFree };
      day.scrollIntoView?.({ block: 'center', inline: 'nearest' });
    });
    return () => cancelAnimationFrame(at);
  }, [open, large, value, dayOnScreen, withFree]);

  const selectedLabel = useMemo(() => {
    if (!value) return '';
    const d = new Date(value + 'T00:00:00');
    if (isNaN(d.getTime())) return value;
    return dateName(d, { weekday: 'short', day: 'numeric', month: 'short' });
  }, [value]);

  const shortcuts: { label: string; date: string }[] = [
    { label: t('Today'), date: getTodayStr() },
    { label: t('Tomorrow'), date: getTomorrowStr() },
    { label: t('Weekend'), date: getNextWeekendStr() },
  ];

  const trigger = ownTrigger ?? (
    <button
      type="button"
      id={id}
      disabled={disabled}
      style={accentColor ? ({ '--wizard-accent': accentColor } as React.CSSProperties) : undefined}
      className={cn(
        'w-full flex items-center gap-3 bw-body-lg text-foreground text-left cursor-pointer focus:outline-none transition-colors',
        disabled && 'cursor-not-allowed opacity-50',
        className
      )}
    >
      {showIcon && <Calendar className="w-5 h-5 shrink-0" aria-hidden />}
      <span className={cn('flex-1 min-w-0', !lead && 'truncate', !value && 'text-muted-foreground')}>
        {value ? formatDisplayDate(value, lead) : placeholder}
      </span>
    </button>
  );

  return (
    <PickerSheet
      open={open}
      onOpenChange={setOpen}
      trigger={trigger}
      overline={t('Pick a day')}
      title={titleFromPlaceholder(placeholder, t('Date'))}
      footer={
        <div data-picker-foot="" className="flex flex-col gap-3">
          {/* They answer the tap on a day (a busy one keeps the sheet open): beside the button at every text size. */}
          {selectedFree && (
            <p role="status" className={cn('flex items-center gap-2 bw-label-sm', freeTone(selectedFree))}>
              <span aria-hidden className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />
              {selectedFree.free >= selectedFree.total
                ? t('{free} of {total} free · no conflicts', { free: selectedFree.free, total: selectedFree.total })
                : t('{free} of {total} free', { free: selectedFree.free, total: selectedFree.total })}
            </p>
          )}
          <DayConflictHint value={value} events={events} onPick={handleSelectShortcut} />
          <PillButton spoken={value ? t('Select {date}', { date: selectedLabel }) : undefined} icon={<Check className="w-5 h-5" />} disabled={!value} onClick={() => setOpen(false)}>
            {t('Select')}
          </PillButton>
        </div>
      }
    >
      {/* Quick shortcuts (Figma Selector SM) */}
      {showShortcuts && (
        <div className="flex items-center gap-2">
          {shortcuts.map(s => (
            <PickerChip key={s.label} selected={value === s.date} onClick={() => handleSelectShortcut(s.date)}>
              {s.label}
            </PickerChip>
          ))}
        </div>
      )}

      {/* Calendar Month */}
      <div ref={weeksRef} className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <IconButton label={t('Previous month')} icon={<ArrowLeft />} size="sm" onClick={prevMonth} />
          <IconButton label={t('Next month')} icon={<ArrowRight />} size="sm" onClick={nextMonth} />
          <span className="bw-h3 text-foreground truncate" aria-live="polite">
            {calMonthName} {calYear}
          </span>
        </div>

        {/* Weekdays */}
        <div data-month-days className="grid grid-cols-7 gap-x-1 py-1 rounded-full bg-foreground/[0.08]" aria-hidden>
          {weekdayInitials().map((d, i) => (
            <span key={i} className="text-center bw-label-xs text-muted-foreground">
              {d}
            </span>
          ))}
        </div>

        {/* Calendar Day cells: swipe sideways for the month before / after */}
        <MonthCarousel
          ref={carouselRef}
          offset={offset}
          onOffsetChange={setOffset}
          renderMonth={(o, active) => {
            const m = new Date(base.getFullYear(), base.getMonth() + o, 1);
            return renderGrid(m.getFullYear(), m.getMonth(), active);
          }}
        />
        {freeDays && <FreeHeatLegend total={freeTotal} className="pt-1" />}
      </div>
    </PickerSheet>
  );
};

/* ─────────────────────────── Inline month calendar ───────────────────────────
 * The month grid without a sheet, for the tablet composers (Figma iPad · 04
 * "New gig · Date & time"): month name with ‹ ›, weekday initials, plain day
 * numbers; the chosen day in the event colour, a grey dot on busy days.
 * ───────────────────────────────────────────────────────────────────────── */

export interface InlineMonthCalendarProps {
  value: string;
  onChange: (value: string) => void;
  events?: DatePickerEvent[];
  /** Tints each day by how many members are free, as the picker's sheet does. */
  availability?: DatePickerAvailability | null;
  /** Selected-day colour and its foreground. */
  accent?: string;
  accentFg?: string;
  className?: string;
}

export const InlineMonthCalendar: React.FC<InlineMonthCalendarProps> = ({
  value,
  onChange,
  events,
  availability,
  accent = 'var(--wizard-accent)',
  accentFg = 'var(--wizard-accent-fg, #000)',
  className,
}) => {
  const t = useT();
  const [base] = useState(() => {
    const d = value ? new Date(value + 'T00:00:00') : new Date();
    return isNaN(d.getTime()) ? monthStart(new Date()) : monthStart(d);
  });
  const [offset, setOffset] = useState(() => monthsBetween(base, value));
  const carouselRef = useRef<MonthCarouselHandle>(null);
  useEffect(() => {
    if (value) setOffset(monthsBetween(base, value));
  }, [value, base]);
  const busy = useMemo(() => new Set((events || []).map(e => (e.date || '').slice(0, 10))), [events]);
  const shift = (delta: number) => carouselRef.current?.animateTo(offset + delta);
  const shown = new Date(base.getFullYear(), base.getMonth() + offset, 1);
  const today = getTodayStr();
  const freeDays = useBandFreeDays({
    bandId: availability?.bandId || undefined,
    from: ymd(shown.getFullYear(), shown.getMonth(), 1),
    to: ymd(shown.getFullYear(), shown.getMonth(), new Date(shown.getFullYear(), shown.getMonth() + 1, 0).getDate()),
    start: availability?.start,
    end: availability?.end,
    excludeEventId: availability?.excludeEventId,
    enabled: !!availability?.bandId,
  });
  const heat = !!freeDays;
  const monthName = shown.toLocaleDateString(intlLocale(), { month: 'long', year: 'numeric' });
  const renderMonth = (year: number, month: number) => {
    const first = (new Date(year, month, 1).getDay() + 6) % 7;
    const days = new Date(year, month + 1, 0).getDate();
    const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
    while (cells.length % 7) cells.push(null);
    return (
      <div data-month-grid className={cn('grid grid-cols-7', heat ? 'gap-x-1 gap-y-2' : 'gap-y-1')} data-bw-heatmap={heat ? '' : undefined}>
        {cells.map((day, i) => {
          if (day == null) return <span key={i} aria-hidden />;
          const key = ymd(year, month, day);
          const on = key === value;
          const free = key >= today ? freeDays?.get(key) : undefined;
          return (
            <button
              key={i}
              type="button"
              onClick={() => onChange(key)}
              aria-pressed={on}
              aria-current={key === today ? 'date' : undefined}
              aria-label={`${new Date(year, month, day).toLocaleDateString(intlLocale(), {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}${busy.has(key) ? `, ${t('busy')}` : ''}${free ? `, ${t('{free} of {total} free', { free: free.free, total: free.total })}` : ''}`}
              className={cn(
                "relative mx-auto w-full max-w-[52px] flex items-center justify-center bw-body-md tabular-nums cursor-pointer transition-colors after:absolute after:-inset-y-1 after:inset-x-0 after:content-['']",
                heat ? 'bw-heat-cell h-9 flex-col gap-0.5 rounded-xl' : 'h-8 rounded-full',
                on ? 'font-semibold' : 'text-foreground hover:bg-foreground/[0.08]',
                key === today && !on && 'ring-1 ring-inset ring-foreground/40',
              )}
              style={on ? { backgroundColor: accent, color: accentFg } : free ? heatStyle(free) : undefined}
            >
              <span className={cn(heat && 'leading-none')}>{day}</span>
              {free && (
                <span aria-hidden className="bw-heat-count text-[12px] leading-none font-mono opacity-80">
                  {free.free}/{free.total}
                </span>
              )}
              {busy.has(key) && !on && (
                <span aria-hidden className="absolute top-0.5 right-[18%] w-1.5 h-1.5 rounded-full bg-muted-foreground/70" />
              )}
            </button>
          );
        })}
      </div>
    );
  };
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex items-center gap-2">
        <span className="bw-body-lg font-semibold text-foreground flex-1 min-w-0 truncate first-letter:uppercase" aria-live="polite">
          {monthName}
        </span>
        <button
          type="button"
          aria-label={t('Previous month')}
          onClick={() => shift(-1)}
          className="w-11 h-11 rounded-full flex items-center justify-center hover:bg-foreground/[0.08] cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button
          type="button"
          aria-label={t('Next month')}
          onClick={() => shift(1)}
          className="w-11 h-11 rounded-full flex items-center justify-center hover:bg-foreground/[0.08] cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>
      <div data-month-days className="grid grid-cols-7" aria-hidden>
        {weekdayInitials().map((d, i) => (
          <span key={i} className="text-center bw-label-xs text-muted-foreground">
            {d}
          </span>
        ))}
      </div>
      {/* Swipe sideways for the month before / after */}
      <MonthCarousel
        ref={carouselRef}
        offset={offset}
        onOffsetChange={setOffset}
        renderMonth={o => {
          const m = new Date(base.getFullYear(), base.getMonth() + o, 1);
          return renderMonth(m.getFullYear(), m.getMonth());
        }}
      />
      {freeDays && <FreeHeatLegend total={freeDays.values().next().value?.total} className="pt-1" />}
    </div>
  );
};
