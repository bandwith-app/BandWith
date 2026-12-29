import React, { useMemo, useState } from 'react';
import { BandDot, EventMark, type EventKind } from '@/app/components/bw';
import type { BandMark } from '@/lib/bandColor';
import { ChevronLeft, ChevronRight, Plus } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { money, useCurrency } from '@/lib/currency';
import { toLocalDateString, parseLocalDate } from '@/lib/dates';
import { haptic } from '@/lib/haptics';
import { useT, dateName, intlLocale } from '@/lib/i18n';
import { FoldSplit } from '../FoldSplit';
import { DeckButton, DeckHeading, ModeEmpty, clockText, dayLabel, hhmm } from './shared';

/**
 * Planner (Calendar in Laptop pose). Display: the month, with a dot per kind
 * of event on each day and the month's counts. Deck: the selected day's
 * agenda and what this person can do on it: "+ Gig" / "+ Rehearsal", or a
 * personal gig and a rehearsal to propose, and "I can't make this day".
 */

export interface PlannerEvent {
  id: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  kind: EventKind;
  time?: string | null;
  venue?: string | null;
  /** Gig fee, counted in the month total for admins. */
  fee?: number | null;
  /** The currency the fee was saved in (events.currency): another one than the band's is never added in (180). */
  currency?: string | null;
  /** A saved draft (only its author sees it): desaturated, not counted. */
  draft?: boolean;
  /** A date on hold (178): neutral, not counted, but the day is taken. */
  hold?: boolean;
  /** A cancelled gig: reads CANCELLED, not counted, the day is free. */
  cancelled?: boolean;
  /** One date of a repeating rehearsal I can't make (355): said, neutral, not counted, the day is free. */
  out?: boolean;
  /** People in several bands: whose event it is (name and dot on its agenda row). */
  band?: BandMark;
}

export interface PlannerModeProps {
  events: PlannerEvent[];
  isAdmin: boolean;
  /** Controlled selected day (YYYY-MM-DD); defaults to today, kept internally. */
  selectedDate?: string;
  onSelectDate?: (date: string) => void;
  onOpenEvent?: (id: string) => void;
  onAddGig?: (date: string) => void;
  onAddRehearsal?: (date: string) => void;
  /** Who can't create band events: a personal gig, a rehearsal to propose (Dec 20 feedback 83). */
  onAddPersonalGig?: (date: string) => void;
  onProposeRehearsal?: (date: string) => void;
  /** "I can't make this day", for today and later (82, 83). */
  isBusy?: (date: string) => boolean;
  onToggleBusy?: (date: string) => void;
  /** A time away from that day on (walk C7). */
  onAway?: (date: string) => void;
  /** "Who's free" on the selected day's week (109); left out with no band to count. */
  onWhoIsFree?: (date: string) => void;
  /** See FoldSplit. Default 70 (page level). */
  zIndex?: number;
  /** Under the day's agenda: dates I said no to. */
  dayExtra?: (date: string) => React.ReactNode;
  /** Filter pills shown at the top of the Deck (e.g. the band filter). */
  filters?: React.ReactNode;
  /** Rehearsal polls to answer (the page under the Planner is out of reach in this pose): in the Deck, after the day's agenda. */
  polls?: React.ReactNode;
  /** Shown at the end of the Deck (e.g. the past events archive link). */
  footer?: React.ReactNode;
  /** The events could not be read (Dec 20 feedback 87): shown in place of the
   * day's "Free", and the month's counts (all 0) are left out. */
  unloaded?: React.ReactNode;
  /** Said at the top of the Deck: the events are an old copy (303). */
  notice?: React.ReactNode;
}

/** Mon…Sun in the app language (English: 'Mon', 'Tue'…). 2024-01-01 is a Monday. */
const weekdayNames = () => Array.from({ length: 7 }, (_, i) => dateName(new Date(2024, 0, 1 + i), { weekday: 'short' }));
const KIND_ORDER: EventKind[] = ['gig', 'rehearsal', 'quote', 'personal', 'past'];

export interface MonthStats {
  gigs: number;
  rehearsals: number;
  /** In the band's currency. */
  fees: number;
  /** Fees of gigs saved in other currencies, per currency (review M4, 180): never in `fees`. */
  otherFees: Record<string, number>;
  freeWeekends: number;
}

/** The fee's currency when it is not the band's (both known); else null: the band's. */
const otherCurrency = (e: Pick<PlannerEvent, 'currency'>, band: string | null | undefined): string | null => {
  const own = String(e.currency ?? '').trim().toUpperCase();
  const b = String(band ?? '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(own) && /^[A-Z]{3}$/.test(b) && own !== b ? own : null;
};

/** Counts for the month containing `month` (pure; exported for tests). `currency`: the band's. */
export function monthStats(events: PlannerEvent[], month: Date, currency?: string | null): MonthStats {
  const y = month.getFullYear();
  const m = month.getMonth();
  const prefix = `${y}-${String(m + 1).padStart(2, '0')}-`;
  const inMonth = events.filter((e) => e.date.startsWith(prefix));
  const busy = new Set(events.filter((e) => !e.cancelled && !e.out).map((e) => e.date.slice(0, 10)));
  let freeWeekends = 0;
  const last = new Date(y, m + 1, 0).getDate();
  for (let d = 1; d <= last; d++) {
    const day = new Date(y, m, d);
    if (day.getDay() !== 6) continue; // each Saturday starts a weekend
    const sun = new Date(y, m, d + 1);
    if (!busy.has(toLocalDateString(day)) && !busy.has(toLocalDateString(sun))) freeWeekends++;
  }
  let fees = 0;
  const otherFees: Record<string, number> = {};
  for (const e of inMonth) {
    if (e.kind !== 'gig' || e.draft || e.hold || typeof e.fee !== 'number' || !Number.isFinite(e.fee)) continue;
    const cur = otherCurrency(e, currency);
    if (cur) otherFees[cur] = (otherFees[cur] ?? 0) + Math.round(e.fee * 100);
    else fees += Math.round(e.fee * 100);
  }
  return {
    gigs: inMonth.filter((e) => e.kind === 'gig' && !e.draft && !e.hold).length,
    rehearsals: inMonth.filter((e) => e.kind === 'rehearsal' && !e.draft && !e.out).length,
    fees: fees / 100,
    otherFees: Object.fromEntries(Object.entries(otherFees).map(([k, c]) => [k, c / 100])),
    freeWeekends,
  };
}

/** Monday-first weeks covering the month, as YYYY-MM-DD or null for padding. */
function monthCells(month: Date): (string | null)[] {
  const y = month.getFullYear();
  const m = month.getMonth();
  const lead = (new Date(y, m, 1).getDay() + 6) % 7;
  const days = new Date(y, m + 1, 0).getDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(toLocalDateString(new Date(y, m, d)));
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export const PlannerMode: React.FC<PlannerModeProps> = ({
  events,
  isAdmin,
  selectedDate,
  onSelectDate,
  onOpenEvent,
  onAddGig,
  onAddRehearsal,
  onAddPersonalGig,
  onProposeRehearsal,
  isBusy,
  onToggleBusy,
  onAway,
  onWhoIsFree,
  zIndex,
  filters,
  footer,
  unloaded,
  notice,
  polls,
  dayExtra,
}) => {
  const t = useT();
  const { code: bandCurrency } = useCurrency();
  const today = toLocalDateString();
  const [internal, setInternal] = useState(selectedDate ?? today);
  const selected = selectedDate ?? internal;
  const select = (d: string) => {
    haptic.tap();
    setInternal(d);
    onSelectDate?.(d);
  };
  const selDate = parseLocalDate(selected);
  const month = useMemo(() => new Date(selDate.getFullYear(), selDate.getMonth(), 1), [selDate.getFullYear(), selDate.getMonth()]);

  const byDay = useMemo(() => {
    const map = new Map<string, PlannerEvent[]>();
    for (const e of events) {
      const key = e.date.slice(0, 10);
      const list = map.get(key);
      if (list) list.push(e);
      else map.set(key, [e]);
    }
    for (const list of map.values()) list.sort((a, b) => (hhmm(a.time) ?? '99').localeCompare(hhmm(b.time) ?? '99'));
    return map;
  }, [events]);

  const stats = useMemo(() => monthStats(events, month, bandCurrency), [events, month, bandCurrency]);
  /** A fee in its gig's own currency when that is not the band's (180). */
  const feeText = (v: number, cur: string | null) =>
    money(v, 'auto', cur);
  const cells = useMemo(() => monthCells(month), [month]);
  const agenda = byDay.get(selected) ?? [];
  const ahead = selected >= today;
  const busy = !!isBusy?.(selected);
  // Two buttons side by side while their words fit, one under the other when they don't.
  const half = 'flex-1 min-w-max';

  const shiftMonth = (delta: number) => {
    const target = new Date(month.getFullYear(), month.getMonth() + delta, 1);
    const day = Math.min(selDate.getDate(), new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate());
    select(toLocalDateString(new Date(target.getFullYear(), target.getMonth(), day)));
  };
  const shiftDay = (delta: number) => {
    select(toLocalDateString(new Date(selDate.getFullYear(), selDate.getMonth(), selDate.getDate() + delta)));
  };

  const counts: { label: string; value: string }[] = [
    { label: stats.gigs === 1 ? t('Gig') : t('Gigs'), value: String(stats.gigs) },
    { label: stats.rehearsals === 1 ? t('Rehearsal') : t('Rehearsals'), value: String(stats.rehearsals) },
    // One figure per currency, the band's first, never one sum (review M4).
    ...(isAdmin
      ? [{ label: t('Fees'), value: [money(stats.fees), ...Object.entries(stats.otherFees).sort(([a], [b]) => a.localeCompare(b)).map(([c, v]) => feeText(v, c))].join(' · ') }]
      : []),
    { label: stats.freeWeekends === 1 ? t('Free weekend') : t('Free weekends'), value: String(stats.freeWeekends) },
  ];

  const weeks = cells.length / 7;
  const display = (
    // The whole month sits above the fold: compact counts under the title,
    // and the weeks share the height that is left (Figma "Planner").
    <div className="bw-fold-pad h-full min-h-fit flex flex-col gap-2 pt-3 pb-3">
      <h1 className="bw-h1">{month.toLocaleDateString(intlLocale(), { month: 'long', year: 'numeric' })}</h1>
      <dl className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        {!unloaded && counts.map((c) => (
          <div key={c.label} className="flex items-baseline gap-1.5 min-w-0">
            {/* Review L11: "Fees" in 2-3 currencies wraps on a narrow fold instead of overflowing. */}
            <dd className="bw-h3 tabular-nums min-w-0 [overflow-wrap:anywhere]">{c.value}</dd>
            <dt className="bw-label-sm uppercase text-muted-foreground">{c.label}</dt>
          </div>
        ))}
      </dl>
      <div
        role="grid"
        aria-label={t('Month')}
        className="flex-1 grid grid-cols-7 gap-x-1 gap-y-0.5"
        style={{ gridTemplateRows: `auto repeat(${weeks}, minmax(28px, 1fr))` }}
      >
        {/* Rows for assistive tech only (`contents`: the cells stay in the grid's layout). */}
        <div role="row" className="contents">
          {weekdayNames().map((w) => (
            <span key={w} role="columnheader" className="bw-label-xs uppercase text-muted-foreground text-center pb-0.5">
              {w}
            </span>
          ))}
        </div>
        {Array.from({ length: weeks }, (_, wk) => (
          <div key={wk} role="row" className="contents">
            {cells.slice(wk * 7, wk * 7 + 7).map((d, j) => {
              const i = wk * 7 + j;
              if (!d) return <span key={`pad-${i}`} aria-hidden />;
              const list = byDay.get(d) ?? [];
              const kinds = KIND_ORDER.filter((k) => list.some((e) => e.kind === k && !e.hold && !e.out)).slice(0, 3);
              // A date on hold, or one I can't make: a neutral dot (no event colour).
              const held = kinds.length < 3 && list.some((e) => e.hold || e.out);
              const isSel = d === selected;
              const isToday = d === today;
              return (
                <button
                  key={d}
                  type="button"
                  role="gridcell"
                  aria-selected={isSel}
                  aria-label={`${dayLabel(d, { weekday: 'long', month: 'long', day: 'numeric' })}${list.length ? `, ${list.length === 1 ? t('{count} event', { count: list.length }) : t('{count} events', { count: list.length })}` : ''}${list.length && list.every((e) => e.cancelled) ? `, ${t('CANCELED')}` : ''}${list.length && list.every((e) => e.out) ? `, ${t("You can't make it")}` : ''}`}
                  onClick={() => select(d)}
                  className={cn(
                    'h-full max-h-11 self-center rounded-[12px] flex flex-col items-center justify-center gap-0.5 cursor-pointer',
                    isSel ? 'bg-surface-inverse text-surface-inverse-foreground' : isToday ? 'ring-[1.5px] ring-inset ring-foreground' : '',
                  )}
                >
                  <span className="bw-label-md leading-none">{Number(d.slice(8, 10))}</span>
                  <span className="flex gap-0.5 h-1.5" aria-hidden>
                    {kinds.map((k) => (
                      <span key={k} className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: `var(--accent-${k})` }} />
                    ))}
                    {held && <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground" />}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );

  const extra = dayExtra?.(selected);
  const deck = (
    <div className="flex flex-col gap-3 px-4 pt-3 pb-3 min-h-full" data-testid="planner-day">
      {notice}
      {filters}
      <div className="flex items-center gap-2">
        <button type="button" aria-label={t('Previous month')} onClick={() => shiftMonth(-1)} className="w-11 h-11 rounded-full bg-muted flex items-center justify-center cursor-pointer">
          <ChevronLeft className="w-5 h-5" />
          <ChevronLeft className="w-5 h-5 -ml-3.5" />
        </button>
        <button type="button" aria-label={t('Previous day')} onClick={() => shiftDay(-1)} className="w-11 h-11 rounded-full bg-muted flex items-center justify-center cursor-pointer">
          <ChevronLeft className="w-5 h-5" />
        </button>
        <p className="flex-1 min-w-0 text-center bw-h3 truncate" aria-live="polite">
          {selected === today ? t('Today') : dayLabel(selected, { weekday: 'long', month: 'short', day: 'numeric' })}
        </p>
        <button type="button" aria-label={t('Next day')} onClick={() => shiftDay(1)} className="w-11 h-11 rounded-full bg-muted flex items-center justify-center cursor-pointer">
          <ChevronRight className="w-5 h-5" />
        </button>
        <button type="button" aria-label={t('Next month')} onClick={() => shiftMonth(1)} className="w-11 h-11 rounded-full bg-muted flex items-center justify-center cursor-pointer">
          <ChevronRight className="w-5 h-5" />
          <ChevronRight className="w-5 h-5 -ml-3.5" />
        </button>
      </div>
      <section aria-label={t('Agenda')} className="flex-1 flex flex-col gap-2">
        <DeckHeading>{t('Agenda')}</DeckHeading>
        {agenda.length === 0 && unloaded ? (
          unloaded
        ) : agenda.length === 0 ? (
          // A date I said no to is on this day: "Nothing on this day." over it wasn't true.
          !extra && <ModeEmpty title={t('Free', { context: 'day' })} detail={t('Nothing on this day.')} className="py-2" />
        ) : (
          <ul className="flex flex-col gap-1.5">
            {agenda.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  disabled={!onOpenEvent}
                  onClick={() => {
                    haptic.tap();
                    onOpenEvent?.(e.id);
                  }}
                  className="w-full min-h-14 flex items-center gap-3 rounded-[16px] bg-muted px-3 py-2 text-left cursor-pointer disabled:cursor-default"
                >
                  <span className={e.hold || e.out ? 'saturate-0 opacity-70' : e.draft ? 'saturate-[0.3] opacity-70' : undefined}>
                    <EventMark kind={e.kind} size={24} />
                  </span>
                  <span className="flex-1 min-w-0 flex flex-col">
                    <span className="bw-body-md font-semibold truncate">{e.title}</span>
                    {(e.band || e.venue || e.time || e.draft || e.hold || e.cancelled || e.kind !== 'past') && (
                      <span className="flex items-center gap-1.5 min-w-0 bw-body-sm">
                        {e.band && <BandDot color={e.band.color} size={8} />}
                        <span className="text-muted-foreground truncate">
                          {[e.cancelled ? t('CANCELED') : e.out ? t("You can't make it") : null, e.band?.name, e.hold ? t('Possible gig') : e.draft ? t('Draft · only you') : null, clockText(e.time) || (e.kind === 'past' ? null : t('Time TBD')), e.venue].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                    )}
                  </span>
                  {isAdmin && e.kind === 'gig' && !e.draft && !e.hold && typeof e.fee === 'number' && e.fee > 0 && (
                    <span className="bw-label-md shrink-0">{feeText(e.fee, otherCurrency(e, bandCurrency))}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
        {extra}
      </section>
      <div className="flex flex-wrap gap-2 empty:hidden" data-testid="planner-actions">
        {onAddGig && (
          <DeckButton tone="accent" className={half} onClick={() => { haptic.tap(); onAddGig(selected); }}>
            <Plus className="w-5 h-5" /> {t('Gig')}
          </DeckButton>
        )}
        {onAddRehearsal && (
          <DeckButton tone="inverse" className={half} onClick={() => { haptic.tap(); onAddRehearsal(selected); }}>
            <Plus className="w-5 h-5" /> {t('Rehearsal')}
          </DeckButton>
        )}
        {ahead && onAddPersonalGig && (
          <DeckButton tone="accent" className={half} onClick={() => { haptic.tap(); onAddPersonalGig(selected); }}>
            <Plus className="w-5 h-5" /> {t('Personal gig')}
          </DeckButton>
        )}
        {ahead && onProposeRehearsal && (
          <DeckButton tone="inverse" className={half} onClick={() => { haptic.tap(); onProposeRehearsal(selected); }}>
            <Plus className="w-5 h-5" /> {t('Propose rehearsal')}
          </DeckButton>
        )}
        {ahead && onToggleBusy && (
          <DeckButton tone="outline" className={half} aria-pressed={busy} onClick={() => { haptic.tap(); onToggleBusy(selected); }}>
            {busy ? t("I'm free after all") : t("I can't make this day")}
          </DeckButton>
        )}
        {ahead && onAway && (
          <DeckButton tone="outline" className={half} onClick={() => { haptic.tap(); onAway(selected); }}>
            {t('Away for longer')}
          </DeckButton>
        )}
        {onWhoIsFree && (
          <DeckButton tone="outline" className={half} data-testid="open-who-is-free" onClick={() => { haptic.tap(); onWhoIsFree(selected); }}>
            {t("Who's free")}
          </DeckButton>
        )}
      </div>
      {polls}
      {footer}
    </div>
  );

  return <FoldSplit zIndex={zIndex} displayLabel={t('Month')} deckLabel={t('Day planner')} display={display} deck={deck} />;
};

export default PlannerMode;
