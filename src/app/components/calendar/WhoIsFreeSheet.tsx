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
import { ArrowLeft, ArrowRight, X } from '@/app/components/icons';
import { EventMark } from '@/app/components/bw';
import { t, dateName } from '@/lib/i18n';
import { personFirstName, personInitials } from '@/lib/personName';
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
}

const day = (ymd: string) => new Date(`${ymd}T12:00:00`);

const cellLabel: Record<FreeCell, () => string> = {
  // The free day, not the price ("Libero", not "Gratis"; audit 12-17 05 #9).
  free: () => t('Free', { context: 'day' }),
  busy: () => t('Busy'),
  gig: () => t('Gig'),
  rehearsal: () => t('Rehearsal'),
};

const Cell: React.FC<{ kind: FreeCell }> = ({ kind }) => {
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
  return <span className="w-2.5 h-2.5 rounded-full bg-sheet-foreground" aria-hidden="true" />;
};

export const WhoIsFreeSheet: React.FC<WhoIsFreeSheetProps> = ({ open, onClose, bandId, bandName, members, events, startDay, today, currentUserId }) => {
  const [anchor, setAnchor] = useState(startDay);
  const [busy, setBusy] = useState<BusyDay[]>([]);
  // Per week: the first good read, and a failed read (kept through Try again).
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
    const week = days[0];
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
  }, [open, days, memberIds, attempt]);
  const failed = failedWeek === days[0];
  // Until the first good read of this week there is no table: not read is not "everyone free".
  const loaded = !memberIds.length || loadedWeek === days[0];
  const grid = useMemo(() => whoIsFreeGrid({ bandId, memberIds, days, busy, events }), [bandId, memberIds, days, busy, events]);
  // The totals count every calendar (other bands, personal gigs): the server's
  // counts, never per person (audit 12-17 02 #12). The grid's own count is the
  // fallback while they load or offline.
  const serverFree = useBandFreeDays({ bandId, from: days[0], to: days[6], enabled: open });
  const totals = useMemo(() => freeTotals(days, grid.free, members.length, serverFree), [days, grid.free, members.length, serverFree]);
  // You first, then by first name.
  const order = useMemo(
    () =>
      members
        .map((m, i) => ({ m, row: grid.rows[i] }))
        .sort((a, b) => (a.m.userId === currentUserId ? -1 : b.m.userId === currentUserId ? 1 : personFirstName({ full_name: a.m.name, email: a.m.email }).localeCompare(personFirstName({ full_name: b.m.name, email: b.m.email })))),
    [members, grid, currentUserId],
  );
  const range = `${dateName(day(days[0]), { month: 'short', day: 'numeric' })} – ${dateName(day(days[6]), { month: 'short', day: 'numeric' })}`;

  return (
    <BwSheet open={open} onClose={onClose} overline={bandName} title={t("Who's free")}>
      <div className="flex flex-col gap-4" data-testid="who-is-free">
        <div className="flex items-center gap-2">
          <IconButton label={t('Previous week')} size="sm" variant="sheet" icon={<ArrowLeft />} onClick={() => setAnchor((a) => shiftWeek(a, -1))} />
          <IconButton label={t('Next week')} size="sm" variant="sheet" icon={<ArrowRight />} onClick={() => setAnchor((a) => shiftWeek(a, 1))} />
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
          <p className="bw-body-sm text-sheet-foreground/70" role="status">{t('Loading…')}</p>
        ) : (
          <>
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="w-full border-separate border-spacing-0 table-fixed min-w-[300px]">
                <caption className="sr-only">{t("Who's free")} · {range}</caption>
                <colgroup>
                  <col className="w-11" />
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
                        <span className="block bw-label-sm text-sheet-foreground/70">{dateName(day(d), { weekday: 'narrow' })}</span>
                        <span className={cn('mt-1 mx-auto w-7 h-7 rounded-full flex items-center justify-center bw-label-md', d === today && 'bg-sheet-foreground text-sheet')}>
                          {day(d).getDate()}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {order.map(({ m, row }) => {
                    const person = { full_name: m.name, email: m.email };
                    const name = m.userId === currentUserId ? t('You') : personFirstName(person);
                    return (
                      <tr key={m.userId}>
                        <th scope="row" className="py-1.5 pr-1 text-left font-normal">
                          <span
                            className="w-9 h-9 rounded-full bg-sheet-foreground/15 flex items-center justify-center bw-label-sm"
                            title={name}
                          >
                            {personInitials(person)}
                          </span>
                          <span className="sr-only">{name}</span>
                        </th>
                        {row.cells.map((c, i) => (
                          <td key={days[i]} className="py-1.5 text-center align-middle" aria-label={`${name}, ${dateName(day(days[i]), { weekday: 'short', month: 'short', day: 'numeric' })}: ${cellLabel[c]()}`}>
                            <span className="inline-flex items-center justify-center w-full h-9">
                              <Cell kind={c} />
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
                        {n.free}/{n.total}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="flex items-center gap-4 flex-wrap">
              <span className="flex items-center gap-2">
                <Cell kind="free" />
                <span className="bw-label-sm text-sheet-foreground/70">{t('Free', { context: 'day' })}</span>
              </span>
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
          {t("Shows the days each member marked busy and the band's own dates. Other calendars only count toward the free totals.")}
        </p>
      </div>
    </BwSheet>
  );
};
