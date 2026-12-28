/**
 * "Who is free when" (owner L3, Dec 15): one week of band members × days,
 * sized for a phone (iPhone Duo closed included).
 *
 * Per person it shows only what the band already shares: the days someone
 * marked busy themselves, and the band's own dates they are on. Other bands
 * and personal calendars never show per person (lib/whoIsFree).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { BwSheet, IconButton } from '@/app/components/bw/Screen';
import { SkeletonRows } from '@/app/components/ui/EmptyState';
import { ArrowLeft, ArrowRight, Plus, X } from '@/app/components/icons';
import { PillButton, Selector } from '@/app/components/bw/Form';
import { EventMark } from '@/app/components/bw';
import { t, dateName } from '@/lib/i18n';
import { personFirstName } from '@/lib/personName';
import { listBusyDays, type BusyDay } from '@/lib/services/busyDays';
import { useBandFreeDays } from '@/lib/bandAvailability';
import { freeTotals, shiftWeek, weekDays, whoIsFreeGrid, type FreeCell, type GridEvent } from '@/lib/whoIsFree';
import { cn } from '@/app/components/ui/utils';
import { LoadFailed } from '@/app/components/bw/LoadFailed';

export interface WhoIsFreeMember {
  userId: string;
  name?: string | null;
  email?: string | null;
}

export interface WhoIsFreeSheetProps {
  open: boolean;
  onClose: () => void;
  bandId: string;
  bandName?: string;
  members: WhoIsFreeMember[];
  /** The band's dates (one row per date; repeats already spread out). */
  events: GridEvent[];
  /** A day of the week to open on (YYYY-MM-DD). */
  startDay: string;
  /** Today (YYYY-MM-DD): the column is marked. */
  today: string;
  currentUserId?: string;
  /** Bands the user can look at (2+ members): chips to switch (Dec 20 feedback 110). */
  bandChoices?: Array<{ id: string; name: string }>;
  onPickBand?: (bandId: string) => void;
  /** Admins of the band shown: a day tapped offers a new rehearsal or gig on it. */
  onCreate?: (type: 'gig' | 'rehearsal', date: string, bandId: string) => void;
}

const day = (ymd: string) => new Date(`${ymd}T12:00:00`);

/** 'maybe': free as far as the band sees, on a day someone has something else (the server counts it, never who). */
type ShownCell = FreeCell | 'maybe';

const cellLabel: Record<ShownCell, () => string> = {
  maybe: () => t('Maybe free'),
  // The free day, not the price ("Libero", not "Gratis"; audit 12-17 05 #9).
  free: () => t('Free', { context: 'day' }),
  busy: () => t('Busy'),
  gig: () => t('Gig'),
  rehearsal: () => t('Rehearsal'),
};

const Cell: React.FC<{ kind: ShownCell }> = ({ kind }) => {
  if (kind === 'gig' || kind === 'rehearsal') return <EventMark kind={kind} size={20} />;
  if (kind === 'busy') {
    return (
      <span
        className="w-5 h-5 rounded-full flex items-center justify-center text-sheet-foreground/80 shadow-[inset_0_0_0_1.5px_currentColor]"
        aria-hidden="true"
      >
        <X className="w-3 h-3" />
      </span>
    );
  }
  return <span className={cn('w-2.5 h-2.5 rounded-full', kind === 'maybe' ? 'text-sheet-foreground/80 shadow-[inset_0_0_0_1.5px_currentColor]' : 'bg-sheet-foreground')} data-cell={kind} aria-hidden="true" />;
};

export const WhoIsFreeSheet: React.FC<WhoIsFreeSheetProps> = ({ open, onClose, bandId, bandName, members, events, startDay, today, currentUserId, bandChoices, onPickBand, onCreate }) => {
  const [anchor, setAnchor] = useState(startDay);
  // A day tapped (its column or its count): what can be done on it (Dec 20 feedback 110).
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    if (!open) setPicked(null);
  }, [open]);
  const [busy, setBusy] = useState<BusyDay[]>([]);
  // Per band and week: the first good read, and a failed read (kept through Try again).
  const [loadedWeek, setLoadedWeek] = useState<string | null>(null);
  const [failedWeek, setFailedWeek] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  // Try again reads the week again.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (open) setAnchor(startDay);
  }, [open, startDay]);
  const days = useMemo(() => weekDays(anchor), [anchor]);
  const memberIds = useMemo(() => members.map((m) => m.userId), [members]);
  useEffect(() => {
    if (!open || !memberIds.length) return;
    let live = true;
    const week = `${bandId} ${days[0]}`;
    listBusyDays(days[0], days[6], memberIds)
      .then((rows) => {
        if (!live) return;
        setBusy(rows);
        setLoadedWeek(week);
        setFailedWeek(null);
      })
      .catch(() => live && setFailedWeek(week))
      .finally(() => live && setRetrying(false));
    return () => {
      live = false;
    };
  }, [open, bandId, days, memberIds, attempt]);
  const failed = failedWeek === `${bandId} ${days[0]}`;
  // Until the first good read of this week there is no table: not read is not "everyone free".
  const loaded = !memberIds.length || loadedWeek === `${bandId} ${days[0]}`;
  const grid = useMemo(() => whoIsFreeGrid({ bandId, memberIds, days, busy, events }), [bandId, memberIds, days, busy, events]);
  // The totals count every calendar (other bands, personal gigs): the server's
  // counts, never per person (audit 12-17 02 #12). The grid's own count is the
  // fallback while they load or offline.
  const serverFree = useBandFreeDays({ bandId, from: days[0], to: days[6], enabled: open });
  const totals = useMemo(() => freeTotals(days, grid.free, members.length, serverFree), [days, grid.free, members.length, serverFree]);
  // Fewer free than the grid's cells: someone has another band's date or a gig of their own. Who stays
  // theirs, so on that day no cell says "Free" of anyone in particular (five dots and "3/5" didn't add up).
  const elsewhere = useMemo(() => totals.map((n, i) => Math.max(0, (grid.free[i] ?? 0) - n.free)), [totals, grid.free]);
  const shown = (c: FreeCell, i: number): ShownCell => (c === 'free' && elsewhere[i] > 0 ? 'maybe' : c);
  // You first, then by first name.
  const order = useMemo(
    () =>
      members
        .map((m, i) => ({ m, row: grid.rows[i] }))
        .sort((a, b) => (a.m.userId === currentUserId ? -1 : b.m.userId === currentUserId ? 1 : personFirstName({ full_name: a.m.name, email: a.m.email }).localeCompare(personFirstName({ full_name: b.m.name, email: b.m.email })))),
    [members, grid, currentUserId],
  );
  const range = `${dateName(day(days[0]), { month: 'short', day: 'numeric' })} – ${dateName(day(days[6]), { month: 'short', day: 'numeric' })}`;
  /** The first name; with two of the same, the start of the last name too ("Alex R."). */
  const nameOf = (m: WhoIsFreeMember) => {
    if (m.userId === currentUserId) return t('You');
    const first = personFirstName({ full_name: m.name, email: m.email });
    const twice = members.some((o) => o.userId !== m.userId && o.userId !== currentUserId && personFirstName({ full_name: o.name, email: o.email }) === first);
    const last = m.name?.trim().split(/\s+/).slice(1).pop();
    return twice && last ? `${first} ${last[0].toUpperCase()}.` : first;
  };
  // "Thu, Nov 19 · 5 free"
  const dayFreeLabel = (d: string) => {
    const n = totals[days.indexOf(d)];
    const when = dateName(day(d), { weekday: 'short', month: 'short', day: 'numeric' });
    return n ? t('{day} · {free} free', { day: when, free: n.free }) : when;
  };

  return (
    <BwSheet open={open} onClose={onClose} overline={bandName} title={t("Check who's free")}>
      <div className="flex flex-col gap-4" data-testid="who-is-free">
        <div className="flex items-center gap-2">
          <IconButton label={t('Previous week')} size="sm" variant="sheet" icon={<ArrowLeft />} onClick={() => { setPicked(null); setAnchor((a) => shiftWeek(a, -1)); }} />
          <IconButton label={t('Next week')} size="sm" variant="sheet" icon={<ArrowRight />} onClick={() => { setPicked(null); setAnchor((a) => shiftWeek(a, 1)); }} />
          <span className="bw-label-md" aria-live="polite">{range}</span>
        </div>
        {/* Dec 20 feedback 109: not read is not "everyone free": no table, Try again. */}
        {failed ? (
          <LoadFailed
            message={t('Couldn’t load who’s free')}
            retrying={retrying}
            onRetry={() => {
              setRetrying(true);
              setAttempt((n) => n + 1);
            }}
          />
        ) : !loaded ? (
          <SkeletonRows look="plain" lead="circle" />
        ) : (
          <>
            {/* What the page is for: the days are also what an admin plans from. */}
            <p className="bw-body-sm text-sheet-foreground/85">
              {onCreate && days[6] >= today ? t('Tap a day to plan a rehearsal or a gig.') : t('See when everyone is free.')}
            </p>
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full border-separate border-spacing-0 table-fixed min-w-[272px] [body:not(.bw-large-text)_&]:min-w-[292px]">
                <caption className="sr-only">{t("Check who's free")} · {range}</caption>
                <colgroup>
                  {/* Room for a first name whole: two cut alike ("Alexa…") name nobody.
                      In large text the seven days keep the room. */}
                  <col className="w-16 [body:not(.bw-large-text)_&]:w-24" />
                  {days.map((d) => (
                    <col key={d} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col" className="sr-only">{t('Member')}</th>
                    {days.map((d) => (
                      <th
                        key={d}
                        scope="col"
                        abbr={dateName(day(d), { weekday: 'long', month: 'long', day: 'numeric' })}
                        className={cn('pb-2 text-center font-normal', d === today && 'text-sheet-foreground')}
                      >
                        <button
                          type="button"
                          onClick={() => setPicked((p) => (p === d ? null : d))}
                          aria-pressed={picked === d}
                          aria-label={dayFreeLabel(d)}
                          className="w-full flex flex-col items-center cursor-pointer active:scale-95 transition-transform"
                        >
                          <span className="block bw-label-sm text-sheet-foreground/70">{dateName(day(d), { weekday: 'narrow' })}</span>
                          <span
                            className={cn(
                              'mt-1 mx-auto w-7 h-7 rounded-full flex items-center justify-center bw-label-md',
                              d === today && 'bg-sheet-foreground text-sheet',
                              picked === d && 'ring-2 ring-sheet-foreground ring-offset-1 ring-offset-sheet',
                            )}
                          >
                            {day(d).getDate()}
                          </span>
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {order.map(({ m, row }) => {
                    const name = nameOf(m);
                    return (
                      <tr key={m.userId}>
                        <th scope="row" className="py-1.5 pr-1 text-left font-normal">
                          <span className="block truncate bw-body-sm font-semibold" title={name}>{name}</span>
                        </th>
                        {row.cells.map((c, i) => (
                          <td key={days[i]} className="py-1.5 text-center align-middle" aria-label={`${name}, ${dateName(day(days[i]), { weekday: 'short', month: 'short', day: 'numeric' })}: ${cellLabel[shown(c, i)]()}`}>
                            <span className="inline-flex items-center justify-center w-full h-9">
                              <Cell kind={shown(c, i)} />
                            </span>
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" className="pt-2 text-left font-normal bw-label-sm text-sheet-foreground/70">{t('Free', { context: 'day' })}</th>
                    {totals.map((n, i) => (
                      <td key={days[i]} className="pt-2 text-center bw-label-sm" data-testid="who-is-free-count">
                        <button
                          type="button"
                          tabIndex={-1}
                          aria-hidden="true"
                          onClick={() => setPicked((p) => (p === days[i] ? null : days[i]))}
                          // 44 px to touch, up over the last row, which is only to read.
                          className="relative w-full cursor-pointer after:absolute after:inset-x-0 after:-top-[29px] after:bottom-0 after:content-['']"
                        >
                          {n.free}/{n.total}
                        </button>
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
            {picked && days.includes(picked) && (
              <div className="rounded-[16px] bg-sheet-foreground/[0.08] p-4 flex flex-col gap-3" data-testid="who-is-free-day">
                <h3 className="bw-h3">{dayFreeLabel(picked)}</h3>
                {elsewhere[days.indexOf(picked)] > 0 && (
                  <p className="bw-body-sm text-sheet-foreground/85" data-testid="who-is-free-elsewhere">
                    {elsewhere[days.indexOf(picked)] === 1
                      ? t('1 person has something else that day.')
                      : t('{count} people have something else that day.', { count: elsewhere[days.indexOf(picked)] })}
                  </p>
                )}
                {bandChoices && bandChoices.length > 1 && onPickBand && (
                  <div className="flex flex-wrap gap-x-2 gap-y-4" role="group" aria-label={t('Band')}>
                    {bandChoices.map((b) => (
                      <Selector
                        key={b.id}
                        size="sm"
                        selected={b.id === bandId}
                        onClick={() => onPickBand(b.id)}
                        // The sheet is dark in light mode too: its own ink, or the name can't be read.
                        className={b.id === bandId ? 'bg-sheet-foreground text-sheet' : 'border-sheet-foreground/40 text-sheet-foreground'}
                      >
                        {b.name}
                      </Selector>
                    ))}
                  </div>
                )}
                {onCreate && picked >= today && (
                  <div className="flex flex-wrap gap-2">
                    <PillButton variant="primary" size="sm" fullWidth={false} className="flex-1 min-w-max" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => { onClose(); onCreate('rehearsal', picked, bandId); }}>
                      {t('New rehearsal')}
                    </PillButton>
                    <PillButton variant="outline" size="sm" fullWidth={false} className="flex-1 min-w-max" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => { onClose(); onCreate('gig', picked, bandId); }}>
                      {t('New gig')}
                    </PillButton>
                  </div>
                )}
              </div>
            )}
            <div className="flex items-center gap-4 flex-wrap">
              <span className="flex items-center gap-2">
                <Cell kind="free" />
                <span className="bw-label-sm text-sheet-foreground/70">{t('Free', { context: 'day' })}</span>
              </span>
              {elsewhere.some((n) => n > 0) && (
                <span className="flex items-center gap-2">
                  <Cell kind="maybe" />
                  <span className="bw-label-sm text-sheet-foreground/70">{t('Maybe free')}</span>
                </span>
              )}
              <span className="flex items-center gap-2">
                <Cell kind="busy" />
                <span className="bw-label-sm text-sheet-foreground/70">{t('Marked busy')}</span>
              </span>
              <span className="flex items-center gap-2">
                <Cell kind="gig" />
                <span className="bw-label-sm text-sheet-foreground/70">{t('gig')}</span>
              </span>
              <span className="flex items-center gap-2">
                <Cell kind="rehearsal" />
                <span className="bw-label-sm text-sheet-foreground/70">{t('rehearsal')}</span>
              </span>
            </div>
          </>
        )}
        <p className="bw-body-sm text-sheet-foreground/70">
          {loaded && !failed && elsewhere.some((n) => n > 0)
            ? t('Maybe free: someone has something else that day. It counts in the total, and only they see what it is.')
            : t("Shows the days each member marked busy and the band's own dates. Other calendars only count toward the free totals.")}
        </p>
      </div>
    </BwSheet>
  );
};
