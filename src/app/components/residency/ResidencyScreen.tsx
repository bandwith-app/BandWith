/**
 * A residency's page (migration 250): every night with its status chips,
 * edit all upcoming nights (time, lineup, fees) with a confirmation that
 * counts what changes and what stays, cancel one night, end early, extend,
 * and for admins the money per month (mark a night or a whole month paid).
 * Members see their own nights, their own fee and the logistics only.
 */
import { isCancelledStatus } from '@/lib/eventStatus';
import { leftScroll } from '@/app/nav/leftOpen';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { motion } from 'motion/react';
import { Repeat, ArrowRight, Clock, MapPin } from '@/app/components/icons';
import { StartColumn, useSideBySide } from '@/app/components/bw/StartPage';
import { SaidBeside } from '@/app/components/bw/saidBeside';
import { PillButton, PillField, Selector } from '@/app/components/bw/Form';
import { BwSheet, Card, Tag } from '@/app/components/bw/Screen';
import { SelectPill } from '@/app/components/bw/SelectPill';
import { Segmented } from '@/app/components/composer/Composer';
import { DatePicker } from '@/app/components/ui/DatePicker';
import { TimePicker } from '@/app/components/ui/TimePicker';
import { cn } from '@/app/components/ui/utils';
import { clockLabel } from '@/lib/clock';
import { currencySymbol } from '@/lib/currency';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { EmptyState, SkeletonRows } from '@/app/components/ui/EmptyState';
import { dateName, intlLocale, useT } from '@/lib/i18n';
import {
  bandToday,
  daysUntil,
  residencyDayText,
  residencyDaysText,
  residencyEndsSoon,
  residencyErrorText,
  residencyExtensionDates,
  residencyMonths,
  residencyNightState,
  residencySummary,
} from '@/lib/residency';
import {
  cancelNight,
  restoreNight,
  endResidency,
  extendResidency,
  loadResidency,
  markNightsPaid,
  previewEndResidency,
  updateResidency,
  type LoadedResidency,
  type ResidencyEndPlan,
  type ResidencyChanges,
  type ResidencyNightRow,
} from '@/lib/services/residency';
import { carryNightsNeeds } from '@/lib/services/nightsNeeds';
import { listDeputyRequests, listDeputyRequestsOf } from '@/lib/services/deputies';
import { sameAccount } from '@/lib/deviceAccount';
import { subsNotToldBackOn, subsOfNightsOff, tellSubsNow } from '@/app/components/band/TellAfterDelete';
import { subsNotEmailed, subsToTell } from '@/app/components/band/TellSubsSheet';
import type { DeputyRequestContext } from '@/app/components/band/AskDeputySheet';
import { todayLocal } from '@/lib/dates';
import { amountField } from '@/lib/amount';
import { useSystemBack } from '@/lib/backStack';
import { useRequestId } from '@/lib/useRequestId';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { ScreenHeader } from '@/app/components/bw/Screen';

/** A night called off is told to who is still on it: not who said no, who left the band, or who calls it off (263). */
const isTold = (l: ResidencyNightRow['lineup'][number], me: string | null | undefined, inBand?: Record<string, string>) =>
  String(l.status ?? '').toLowerCase() !== 'declined' && l.user_id !== me && (!inBand || l.user_id in inBand);

export interface ResidencyScreenProps {
  seriesId: string;
  /**
   * Opened over the page it came from (a gig, which stays beneath): in front
   * of that page's hub too (a Home card, the Inbox list), 12-20 review 2 H2.
   */
  front?: boolean;
  isAdmin: boolean;
  currentUserId?: string | null;
  /**
   * Names for the lineup (user id → name): the selected band's, a fallback
   * only. The residency's own band's names come with it (Dec 20 feedback #100).
   */
  names: Record<string, string>;
  onClose: () => void;
  onOpenNight?: (eventId: string) => void;
  /** Nothing is open beside it: the next night stands there (bw/StartPage.tsx). */
  resting?: boolean;
  /** A message for the app's toast, with an action (Undo) when there is one. */
  onNotify?: (message: string, action?: { label: string; onClick: () => void | Promise<void> }) => void;
  /** A night changed here (cancelled): the app reloads the events its calendar and search read. */
  onChanged?: () => void;
  /** Overrides today (tests). */
  today?: string;
  /** For the message to a sub our email did not reach. */
  bandName?: string;
}

const day = (s: string) => new Date(`${s}T00:00:00`);

export const ResidencyScreen: React.FC<ResidencyScreenProps> = ({ seriesId, front = false, isAdmin, currentUserId, names, onClose, onOpenNight, onNotify, onChanged, today: todayProp, bandName, resting = false }) => {
  const t = useT();
  const [data, setData] = useState<LoadedResidency | null>(null);
  // Codex round 4 (#701): the band's today (as 263 counts), not the phone's.
  const today = todayProp ?? (data ? bandToday(data.time_zone) : todayLocal());
  const [loadFailed, setLoadFailed] = useState(false);
  const side = useSideBySide();
  const [sheet, setSheet] = useState<null | 'edit' | 'end' | 'extend' | { cancel: ResidencyNightRow }>(null);
  const [busy, setBusy] = useState(false);
  const [showPast, setShowPast] = useState(false);
  // Security review of #736, M3: the subs of a night just called off whom our email did not reach.

  // System Back closes an open sheet first, then the page.
  useSystemBack(true, () => {
    if (sheet) setSheet(null);
    else onClose();
    return true;
  });

  // Codex round 9 (#701): only the latest load lands (a member's view started
  // before a promotion never replaces the admin's).
  const loadSeq = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++loadSeq.current;
    const r = await loadResidency(seriesId, { admin: isAdmin, userId: currentUserId });
    if (mine !== loadSeq.current) return null;
    if (r.error || !r.data) setLoadFailed(true);
    else {
      setLoadFailed(false);
      setData(r.data);
    }
    return r.error ? null : r.data;
  }, [seriesId, isAdmin, currentUserId]);
  useEffect(() => {
    void reload();
  }, [reload]);

  const s = data?.series;
  // Dec 20 feedback #100: the band that plays it, whatever band is selected.
  const bandNames = useMemo(() => ({ ...names, ...(data?.names ?? {}) }), [names, data?.names]);
  const sym = currencySymbol(s?.currency || 'USD');
  const money = (n: number) => `${sym}${n.toLocaleString(intlLocale(), { maximumFractionDigits: 2 })}`;
  const nights = useMemo(() => data?.nights ?? [], [data]);
  const upcoming = nights.filter((n) => n.date >= today);
  const past = nights.filter((n) => n.date < today);
  const live = (n: ResidencyNightRow) => !isCancelledStatus(n.status);
  const lastNight = [...nights].filter(live).map((n) => n.date).sort().pop() ?? s?.end_date ?? null;
  // Where an extension starts, as 250 bw_extend_gig_series: after every night, cancelled ones included.
  const extendAfter = [...nights.map((n) => n.date), s?.end_date, s?.start_date].filter((d): d is string => !!d).sort().pop() ?? null;
  const months = residencyMonths((showPast ? nights : upcoming).map((n) => ({ ...n, fee: n.fee, paid: n.paid })));

  const timeText = (start?: string | null, end?: string | null) =>
    [start ? clockLabel(start.slice(0, 5)) : null, end ? clockLabel(end.slice(0, 5)) : null].filter(Boolean).join(' – ');

  const togglePaid = async (ids: string[], paid: boolean) => {
    setBusy(true);
    const { error } = await markNightsPaid(ids, paid, today);
    setBusy(false);
    if (error) onNotify?.(t('Something went wrong. Please try again.'));
    await reload();
  };

  const longDay = (d: string) => dateName(day(d), { weekday: 'long', month: 'long', day: 'numeric' });
  /** Someone else hears that this night is off: a player still on it, or the sub of one. */
  const tellsSomebody = (n: ResidencyNightRow) => n.deputies_for.length > 0 || n.lineup.some((l) => isTold(l, currentUserId, data?.names));
  const shortDay = (d: string) => dateName(day(d), { month: 'short', day: 'numeric' });
  const nightCtx = (n: ResidencyNightRow): DeputyRequestContext => ({
    bandId: data!.series.band_id, bandName: bandName || '', eventId: n.id, eventTitle: n.title || data!.series.title,
    dateLabel: dateName(day(n.date), { weekday: 'short', month: 'short', day: 'numeric' }),
    timeLabel: timeText(n.start_time, n.end_time) || undefined, venue: n.venue_name ?? undefined,
  });
  const subsUnread = () => onNotify?.(t('Couldn’t check the booked subs: tell them about the change yourself.'));
  // Dec 20 feedback #99: a night cancelled by mistake comes back; its lineup is told (290).
  const putBack = async (n: ResidencyNightRow, quiet = false) => {
    if (busy) return;
    setBusy(true);
    const same = sameAccount();
    let notTold: Awaited<ReturnType<typeof subsNotToldBackOn>>;
    let error: Error | null;
    try {
      notTold = await subsNotToldBackOn(nightCtx(n));
      ({ error } = await restoreNight(n.id));
    } finally {
      setBusy(false);
    }
    if (error) {
      onNotify?.(t('Something went wrong. Please try again.'));
      return;
    }
    // A booked sub our email doesn't reach would go on believing it is off.
    const subs = await notTold();
    if (!subs) subsUnread();
    else if (subs.length > 0) tellSubsNow({ subs, ctx: nightCtx(n), reason: 'back_on', same });
    else if (!quiet) onNotify?.(t('{date} is back on. The lineup is told.', { date: shortDay(n.date) }));
    onChanged?.();
    await reload();
  };

  if (!data || !s) {
    return (
      <Shell front={front} onClose={onClose} title={t('Residency')}>
        {/* Codex 12-18 F6: a failed read (the lineup's included) is retried from here. */}
        {loadFailed ? <LoadFailed message={t('Couldn’t load the residency')} onRetry={() => void reload()} /> : <SkeletonRows lead="date" />}
      </Shell>
    );
  }

  const endsSoon = isAdmin && residencyEndsSoon(today, lastNight, s.status);
  // Sim gate 12-18 #3: nights that start or end at different times: the header says so, and
  // every night shows its own (never the series' default as if it were every night's).
  const liveTimes = new Set(nights.filter(live).map((n) => `${(n.start_time ?? '').slice(0, 5)}|${(n.end_time ?? '').slice(0, 5)}`));
  const timesVary = liveTimes.size > 1;

  // Sim gate 12-18 #1: the summary and the actions. In Duo laptop pose they sit on the Display
  // (the hub fold, like gig detail's hero) and the nights on the Deck.
  const summary = (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1" data-testid="residency-summary">
        <span className="bw-label-sm text-muted-foreground inline-flex items-center gap-1.5">
          <Repeat className="w-3.5 h-3.5" aria-hidden />
          {t('Residency')} · {s.venue_name || s.title} · {residencyDaysText(s.weekdays)}
        </span>
        <span className="bw-body-md text-foreground">
          {[timesVary ? t('Times vary') : timeText(s.start_time, s.end_time), lastNight ? `${residencyDayText(s.start_date)} – ${residencyDayText(lastNight)}` : null].filter(Boolean).join(' · ')}
        </span>
        {s.status === 'ended' && <span className="bw-body-sm text-muted-foreground">{t('Ended early. Past nights are kept.')}</span>}
      </div>

      {endsSoon && lastNight && (
        <Card className="flex flex-col gap-3 p-4" data-testid="residency-ends-soon">
          <p className="bw-label-md">
            {daysUntil(today, lastNight) <= 0
              ? t('This residency ends tonight: extend?')
              : daysUntil(today, lastNight) === 1
              ? t('This residency ends tomorrow: extend?')
              : t('This residency ends in {n} days: extend?', { n: daysUntil(today, lastNight) })}
          </p>
          <PillButton variant="dark" size="sm" fullWidth={false} onClick={() => setSheet('extend')}>
            {t('Extend')}
          </PillButton>
        </Card>
      )}

      {isAdmin && s.status !== 'ended' && (
        <div className="flex flex-wrap gap-2">
          {/* Codex round 9 (#701): only from the admin view with its defaults' key (a member's view has others' fees blank). */}
          {data.defaults_key && (
            <Selector size="md" selected={false} onClick={() => setSheet('edit')}>
              {t('Edit all upcoming nights')}
            </Selector>
          )}
          <Selector size="md" selected={false} onClick={() => setSheet('extend')}>
            {t('Extend')}
          </Selector>
          <Selector size="md" selected={false} onClick={() => setSheet('end')}>
            {t('End early')}
          </Selector>
        </div>
      )}
    </div>
  );

  const next = upcoming.find(live);
  const nextTime = next ? timeText(next.start_time, next.end_time) : '';

  return (
    <Shell front={front} onClose={onClose} title={s.title} summary={summary}>
      {resting && !front && (
        <StartColumn
          testId="residency-start"
          {...(next
            ? {
                title: s.title,
                date: next.date,
                line: t('The next night.'),
                rows: [
                  ...(next.venue_name ? [{ icon: <MapPin />, title: next.venue_name }] : []),
                  ...(nextTime ? [{ icon: <Clock />, title: nextTime }] : []),
                ],
                action: onOpenNight ? <PillButton size="main" onClick={() => onOpenNight(next.id)}>{t('Open', { context: 'action' })}</PillButton> : undefined,
              }
            // Nights still listed, all called off: the list says it, nothing is added here.
            : upcoming.length ? { title: s.title } : { title: t('No upcoming nights.') })}
        />
      )}

      {past.length > 0 && (
        <Selector size="sm" selected={showPast} onClick={() => setShowPast((v) => !v)}>
          {t('Show past nights ({n})', { n: past.length })}
        </Selector>
      )}

      {months.map((m) => {
        const unpaid = m.nights.filter((n) => live(n) && n.paid === false && n.date <= today).map((n) => n.id);
        return (
          <section key={m.month} className="flex flex-col gap-2" aria-label={dateName(day(`${m.month}-01`), { month: 'long', year: 'numeric' })}>
            <div className="flex items-baseline justify-between gap-2 pt-2">
              <h2 className="bw-h4 capitalize">{dateName(day(`${m.month}-01`), { month: 'long', year: 'numeric' })}</h2>
              {isAdmin && m.total > 0 && (
                <span className="bw-body-sm text-muted-foreground" data-testid={`month-total-${m.month}`}>
                  {t('{amount} · {paid} of {n} paid', { amount: money(m.total), paid: m.paidCount, n: m.count })}
                </span>
              )}
            </div>
            {isAdmin && unpaid.length > 0 && (
              <PillButton variant="outline" size="sm" fullWidth={false} disabled={busy} onClick={() => togglePaid(unpaid, true)}>
                {t('Mark the month paid ({n} nights)', { n: unpaid.length })}
              </PillButton>
            )}
            <ul className="flex flex-col divide-y divide-border">
              {m.nights.map((n) => {
                const st = residencyNightState({ id: n.id, date: n.date, status: n.status, setlistId: n.setlist_id, lineup: n.lineup.map((l) => ({ userId: l.user_id, status: l.status })), deputiesFor: n.deputies_for, fee: n.fee, paid: n.paid });
                const mine = n.lineup.find((l) => l.user_id === currentUserId);
                const sameTime = (n.start_time ?? null) === (s.start_time ?? null) && (n.end_time ?? null) === (s.end_time ?? null);
                return (
                  <li key={n.id} className="flex items-center gap-3 py-3" data-testid="residency-night">
                    <button type="button" className={cn('flex-1 min-w-0 flex flex-col items-start gap-1 text-left', st.cancelled && 'opacity-60')} onClick={() => onOpenNight?.(n.id)} disabled={st.cancelled}>
                      <span className="bw-label-md flex flex-wrap gap-x-1.5">
                        <span className="whitespace-nowrap">{dateName(day(n.date), { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                        {/* Kept whole: it moves to its own line rather than break mid-range (sim gate 12-18, closed Duo). */}
                        {(timesVary || !sameTime) && n.start_time ? (
                          <span className="text-muted-foreground whitespace-nowrap" data-testid="residency-night-time">· {timeText(n.start_time, n.end_time)}</span>
                        ) : null}
                      </span>
                      <span className="flex flex-wrap gap-1.5">
                        {st.cancelled ? (
                          <Tag variant="outline">{t('Canceled')}</Tag>
                        ) : isAdmin ? (
                          <>
                            {st.missing > 0 ? (
                              <Tag variant="accent">{st.missing === 1 ? t('Missing 1 musician') : t('Missing {n} musicians', { n: st.missing })}</Tag>
                            ) : st.waiting > 0 ? (
                              <Tag variant="outline">{t('{n} not answered', { n: st.waiting })}</Tag>
                            ) : (
                              <Tag variant="outline">{t('Lineup complete')}</Tag>
                            )}
                            {st.setlistReady && <Tag variant="outline">{t('Setlist ready')}</Tag>}
                            {st.paid && <Tag variant="outline">{t('Paid')}</Tag>}
                          </>
                        ) : (
                          <>
                            <Tag variant="outline">
                              {String(mine?.status || '').toLowerCase() === 'declined' ? t("Can't make it") : String(mine?.status || '').toLowerCase() === 'confirmed' ? t("I'm in") : t('Not answered')}
                            </Tag>
                            {st.setlistReady && <Tag variant="outline">{t('Setlist ready')}</Tag>}
                            {n.fee != null && n.fee > 0 && <Tag variant="outline">{t('Your fee {amount}', { amount: money(n.fee) })}</Tag>}
                          </>
                        )}
                      </span>
                    </button>
                    {isAdmin && !st.cancelled && n.fee != null && (
                      <Selector size="sm" selected={!!n.paid} onClick={() => togglePaid([n.id], !n.paid)} ariaLabel={n.paid ? t('Paid: tap to undo') : t('Mark paid')}>
                        {n.paid ? t('Paid') : t('Mark paid')}
                      </Selector>
                    )}
                    {isAdmin && !st.cancelled && n.date >= today && (
                      <Selector size="sm" selected={false} onClick={() => setSheet({ cancel: n })} ariaLabel={t('Cancel this night')}>
                        {t('Cancel', { context: 'night' })}
                      </Selector>
                    )}
                    {isAdmin && st.cancelled && s.status !== 'ended' && n.date >= today && (
                      <Selector size="sm" selected={false} onClick={() => void putBack(n)} ariaLabel={t('Put it back')}>
                        {t('Put it back')}
                      </Selector>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <SaidBeside.Provider value={side && resting && !front && !upcoming.length ? [t('No upcoming nights.')] : []}>
        {upcoming.length === 0 && !showPast && <EmptyState>{t('No upcoming nights.')}</EmptyState>}
      </SaidBeside.Provider>

      {sheet === 'edit' && (
        <EditUpcomingSheet
          data={data}
          names={bandNames}
          today={today}
          onClose={() => setSheet(null)}
          onDone={async (msg) => {
            setSheet(null);
            onNotify?.(msg);
            await reload();
          }}
        />
      )}
      {sheet === 'end' && (
        <EndSheet
          seriesId={s.id}
          nights={nights.filter(live)}
          currentUserId={currentUserId}
          today={today}
          inBand={data?.names}
          onClose={() => setSheet(null)}
          onConfirm={async (last, planKey) => {
            // Read before the nights are off; the server says which stay on, so what is off is read after.
            const same = sameAccount();
            const ahead = nights.filter((n) => live(n) && n.date > last);
            const requests = await listDeputyRequestsOf(ahead.map((n) => n.id));
            const booked = requests.error ? null : await subsToTell(s.band_id, requests.data, 'called_off');
            const r = await endResidency(s.id, last, planKey);
            if (r.error) return residencyErrorText(r.error.message);
            setSheet(null);
            onChanged?.();
            const after = await reload();
            const off = after && ahead.filter((n) => after.nights.some((x) => x.id === n.id && !live(x)));
            const label = (n: ResidencyNightRow) => ({ title: n.title || s.title, dateLabel: nightCtx(n).dateLabel });
            const subs = off && (await subsOfNightsOff(booked, new Map(off.map((n) => [n.id, label(n)]))));
            if (!subs) subsUnread();
            else if (subs.length > 0) {
              const days = off.map((n) => n.date).sort();
              tellSubsNow({ subs, same, ctx: { ...nightCtx(off[0]), eventTitle: s.title, dateLabel: [...new Set([days[0], days[days.length - 1]])].map(shortDay).join(' – ') } });
            } else onNotify?.(t('{n} nights canceled. The band was told.', { n: r.data?.cancelled ?? 0 }));
            return null;
          }}
        />
      )}
      {sheet === 'extend' && extendAfter && (
        <ExtendSheet
          weekdays={s.weekdays}
          lastNight={extendAfter}
          today={today}
          venue={s.venue_name}
          onClose={() => setSheet(null)}
          onConfirm={async (until, requestId, first) => {
            const r = await extendResidency(s.id, until, requestId, first);
            if (r.error) {
              // Codex round 7 (#701): the first night moved on (the band's day
              // changed): nothing added; the page reloads and the sheet counts again.
              if (/plan_changed/.test(r.error.message)) await reload();
              return residencyErrorText(r.error.message);
            }
            // 307: the new nights go without what the coming ones all go without.
            const carried = await carryNightsNeeds(s.id, r.data?.event_ids ?? [], today).catch(() => false);
            setSheet(null);
            onNotify?.(
              carried
                ? t('{n} nights added. The lineup gets one invite.', { n: r.data?.nights ?? 0 })
                : t('The nights are added, but what they don’t need wasn’t saved. Open a night and tap Skip, then “All upcoming nights”.'),
            );
            await reload();
            return null;
          }}
        />
      )}
      {sheet && typeof sheet === 'object' && (
        <BwSheet open onClose={() => setSheet(null)} title={t('Cancel this night?')}>
          <div className="flex flex-col gap-4">
            <p className="bw-body-md">
              {tellsSomebody(sheet.cancel)
                ? t('{date} is canceled for everyone on its lineup, and they are told. The other nights stay as they are.', { date: longDay(sheet.cancel.date) })
                : t('{date} is canceled. Nobody else is told. The other nights stay as they are.', { date: longDay(sheet.cancel.date) })}
            </p>
            <PillButton
              variant="danger"
              loading={busy}
              onClick={async () => {
                setBusy(true);
                const same = sameAccount();
                const night = sheet.cancel;
                const bandId = data!.series.band_id;
                // Read before the night is off.
                const requests = await listDeputyRequests(night.id);
                const subs = requests.error ? null : await subsToTell(bandId, requests.data, 'called_off');
                const { error } = await cancelNight(night.id);
                setBusy(false);
                if (error) return onNotify?.(t('Something went wrong. Please try again.'));
                setSheet(null);
                // The booked subs we don't email are listed at once, with nothing over them
                // (case 194): the row offers Put it back. Else said, with Undo (Dec 20 feedback #99).
                const off = subs && !subs.error ? await subsNotEmailed(subs) : null;
                if (!off) subsUnread();
                else if (off.length > 0) {
                  tellSubsNow({ subs: off, ctx: nightCtx(night), same });
                } else {
                  onNotify?.(t('{date} canceled', { date: shortDay(night.date) }), {
                    label: t('Undo'),
                    onClick: () => putBack(night, true),
                  });
                }
                // Calendar search listed the night until a reload (final simulator pass 12-18).
                onChanged?.();
                await reload();
              }}
            >
              {t('Cancel this night')}
            </PillButton>
          </div>
        </BwSheet>
      )}
    </Shell>
  );
};

const Shell: React.FC<{ front?: boolean; onClose: () => void; title: string; summary?: React.ReactNode; children: React.ReactNode }> = ({ front, onClose, title, summary, children }) => {
  const t = useT();
  const laptop = useLaptopPose();
  return (
  <motion.div
    initial={{ x: '100%' }}
    animate={{ x: 0 }}
    exit={{ x: '100%' }}
    transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
    {...leftScroll('residency', 'page')}
    className={`bw-pane-hub fixed inset-0 ${front ? 'z-[102]' : 'z-[95]'} bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden`}
    style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
    data-testid="residency-screen"
  >
    <ScreenHeader sticky collapseTitle={title} onBack={onClose} overline={t('Residency')} title={title} titleSize="h1" className="max-w-[732px] w-full mx-auto">
      {laptop && summary && <div className="bw-hub-fold">{summary}</div>}
    </ScreenHeader>
    <div className="flex-1 flex flex-col gap-4 px-4 pt-2 pb-[calc(var(--safe-bottom,0px)+32px)] max-w-[732px] w-full mx-auto">
      {!laptop && summary}
      {children}
    </div>
  </motion.div>
  );
};

// ── Edit all upcoming nights ────────────────────────────────────────────────
const EditUpcomingSheet: React.FC<{
  data: LoadedResidency;
  names: Record<string, string>;
  today: string;
  onClose: () => void;
  onDone: (message: string) => void;
}> = ({ data, names, today, onClose, onDone }) => {
  const t = useT();
  const s = data.series;
  const feeOf = (uid: string) => data.fees?.fees.find((f) => f.user_id === uid)?.fee;
  const [start, setStart] = useState((s.start_time || '').slice(0, 5));
  const [end, setEnd] = useState((s.end_time || '').slice(0, 5));
  const [nightFee, setNightFee] = useState(data.fees?.night_fee != null ? String(data.fees.night_fee) : '');
  const [lineup, setLineup] = useState<Record<string, string>>(() =>
    Object.fromEntries(data.members.map((m) => [m.user_id, feeOf(m.user_id) != null ? String(feeOf(m.user_id)) : ''])),
  );
  // Round 9: the count with the exact changes it counted, confirmed as they are
  // (an edit typed while the count was on its way is not sent).
  const [count, setCount] = useState<{ changed: number; kept: number; nights: number; plan_key?: string; asked: ResidencyChanges } | null>(null);
  // Codex round 8 (#701): the key of the defaults this form was filled from,
  // kept even if the page reloads under it.
  const [openedKey] = useState(data.defaults_key ?? null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sym = currencySymbol(s.currency || 'USD');
  // Dec 20 feedback #100: the residency's band's people (data.names), not the selected band's.
  const people = [...new Set([...data.members.map((m) => m.user_id), ...Object.keys(data.names ?? names)])];
  const nameOf = (uid: string) => data.names?.[uid] || names[uid] || t('Member');
  // Dec 20 feedback #102: amounts are typed text ("150,50" is $150.50 in every
  // browser; a number input dropped the comma: $15,050).
  const amountOf = (text: string): number | null | 'invalid' => {
    const a = amountField(text);
    return a.invalid ? 'invalid' : a.empty ? null : a.value;
  };
  const moneyText = (n: number | null | undefined) =>
    `${sym}${Number(n || 0).toLocaleString(intlLocale(), { minimumFractionDigits: Number.isInteger(Number(n || 0)) ? 0 : 2, maximumFractionDigits: 2 })}`;

  const changes = (): ResidencyChanges | 'invalid' => {
    const c: ResidencyChanges = {};
    if (start !== (s.start_time || '').slice(0, 5) || end !== (s.end_time || '').slice(0, 5)) {
      c.start_time = start || null;
      c.end_time = end || null;
    }
    const nf = amountOf(nightFee);
    if (nf === 'invalid') return 'invalid';
    if ((nf ?? 0) !== Number(data.fees?.night_fee || 0)) c.night_fee = nf ?? 0;
    const fees: Record<string, number | null> = {};
    for (const [u, f] of Object.entries(lineup)) {
      const a = amountOf(f);
      if (a === 'invalid') return 'invalid';
      fees[u] = a;
    }
    const before = data.members.map((m) => `${m.user_id}:${Number(feeOf(m.user_id) || 0)}`).sort().join();
    const after = Object.entries(fees).map(([u, f]) => `${u}:${Number(f || 0)}`).sort().join();
    if (before !== after) {
      c.lineup = Object.entries(fees).map(([u, f]) => ({ user_id: u, role: data.members.find((m) => m.user_id === u)?.role ?? null, fee: f }));
    }
    return c;
  };

  // Dec 20 feedback #102: what changes, old → new, before confirming.
  const diff = (c: ResidencyChanges): { key: string; label: string; from: string; to: string }[] => {
    const rows: { key: string; label: string; from: string; to: string }[] = [];
    if ('start_time' in c || 'end_time' in c) {
      const tt = (a?: string | null, b?: string | null) => [a ? clockLabel(a.slice(0, 5)) : null, b ? clockLabel(b.slice(0, 5)) : null].filter(Boolean).join(' – ') || t('Not set');
      rows.push({ key: 'time', label: t('Time'), from: tt(s.start_time, s.end_time), to: tt(c.start_time, c.end_time) });
    }
    if (c.night_fee !== undefined) rows.push({ key: 'fee', label: t('Fee'), from: moneyText(data.fees?.night_fee), to: moneyText(c.night_fee) });
    for (const l of c.lineup ?? []) {
      const was = data.members.some((m) => m.user_id === l.user_id);
      const old = feeOf(l.user_id);
      if (!was) rows.push({ key: `in-${l.user_id}`, label: nameOf(l.user_id), from: t('Not playing'), to: moneyText(l.fee) });
      else if (Number(old || 0) !== Number(l.fee || 0)) rows.push({ key: `fee-${l.user_id}`, label: nameOf(l.user_id), from: moneyText(old), to: moneyText(l.fee) });
    }
    for (const m of data.members) {
      if (c.lineup && !c.lineup.some((l) => l.user_id === m.user_id)) {
        rows.push({ key: `out-${m.user_id}`, label: nameOf(m.user_id), from: moneyText(feeOf(m.user_id)), to: t('Not playing') });
      }
    }
    return rows;
  };

  const review = async () => {
    const c = changes();
    if (c === 'invalid') return setError(t('Type an amount, like 150 or 150.50.'));
    if (Object.keys(c).length === 0) return onClose();
    setBusy(true);
    setError(null);
    // Codex round 6 (#701): the defaults this sheet was opened with; another
    // admin's save since then refuses the count, the sheet closes and reloads.
    const asked: ResidencyChanges = { ...c, ...(openedKey ? { defaults_key: openedKey } : {}) };
    const r = await updateResidency(s.id, asked, false, today);
    setBusy(false);
    if (/plan_changed/.test(r.error?.message ?? '')) return onDone(residencyErrorText(r.error?.message));
    if (r.error || !r.data) return setError(residencyErrorText(r.error?.message));
    setCount({ ...r.data, asked });
  };
  const apply = async () => {
    setBusy(true);
    // Codex round 4 (#701): the plan the count showed, or nothing.
    if (!count) return;
    const r = await updateResidency(s.id, { ...count.asked, plan_key: count.plan_key }, true, today);
    setBusy(false);
    if (r.error || !r.data) {
      // Changed meanwhile (a payment, another admin's save): this form is
      // stale, so it closes and the page reloads; nothing is saved over it.
      if (/plan_changed/.test(r.error?.message ?? '')) return onDone(residencyErrorText(r.error?.message));
      return setError(residencyErrorText(r.error?.message));
    }
    onDone(r.data.changed === 0 ? t('Saved for nights added later.') : t('{n} upcoming nights updated.', { n: r.data.changed }));
  };

  return (
    // Dec 20 feedback 107: a new value typed asks before it is lost (tap outside, X, Back).
    <BwSheet open onClose={onClose} title={t('Edit all upcoming nights')} tone="light" leaveGuard={{ dirty: Object.keys(changes()).length > 0, busy }}>
      {count ? (
        <div className="flex flex-col gap-4" data-testid="residency-edit-confirm">
          <p className="bw-label-md">
            {count.changed === 0
              ? t('No upcoming night changes. The new values apply to nights added later.')
              : count.changed === 1
                ? t('1 upcoming night changes.')
                : t('{n} upcoming nights change.', { n: count.changed })}
          </p>
          {count.kept > 0 && (
            <p className="bw-body-md text-muted-foreground">
              {count.kept === 1
                ? t('1 night you edited on its own keeps its own values.')
                : t('{n} nights you edited on their own keep their own values.', { n: count.kept })}
            </p>
          )}
          <ul className="flex flex-col divide-y divide-border" data-testid="residency-edit-diff">
            {diff(count.asked).map((r) => (
              <li key={r.key} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2">
                <span className="bw-label-md min-w-0">
                  {r.label}
                  <span className="bw-body-sm text-muted-foreground"> · {count.changed === 1 ? t('1 night') : t('{n} nights', { n: count.changed })}</span>
                </span>
                <span className="bw-body-md whitespace-nowrap">
                  <span className="text-muted-foreground">{r.from}</span>{' '}
                  <ArrowRight data-testid="old-new-arrow" className="inline-block w-3.5 h-3.5 align-[-2px] text-muted-foreground" aria-hidden />{' '}
                  <span className="text-foreground">{r.to}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="bw-body-sm text-muted-foreground">{t('Each musician concerned gets one notice, not one per night.')}</p>
          {error && <p role="alert" className="bw-body-sm text-destructive">{error}</p>}
          {/* Round 3: every night kept (paid, edited on its own) still saves the new values for the nights added later. */}
          <BottomAction words={t('Save')} about={count.changed === 0 ? t('For the nights added later') : count.changed === 1 ? t('1 night') : t('{n} nights', { n: count.changed })} spoken={count.changed === 0 ? t('Save for nights added later') : count.changed === 1 ? t('Change 1 night') : t('Change {n} nights', { n: count.changed })} loading={busy} onClick={apply} />
          <PillButton variant="outline" onClick={() => setCount(null)}>
            {t('Back')}
          </PillButton>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-2 bw-label-sm text-muted-foreground">
              {t('Starts at')}
              <TimePicker id="residency-edit-start" value={start} onChange={setStart} />
            </label>
            <label className="flex flex-col gap-2 bw-label-sm text-muted-foreground">
              {t('Ends at')}
              <TimePicker id="residency-edit-end" value={end} onChange={setEnd} allowEmpty emptyLabel={t('Not set')} />
            </label>
          </div>
          <PillField label={t('The venue pays per night')} type="text" inputMode="decimal" value={nightFee} onChange={(e) => setNightFee(e.target.value)} icon={<span className="bw-body-lg text-muted-foreground w-5 text-center">{sym}</span>} />
          <div className="flex flex-col gap-2">
            <span className="bw-label-sm text-muted-foreground">{t("Who's playing")}</span>
            {people.map((uid) => {
              const on = uid in lineup;
              return (
                <div key={uid} className="flex items-center gap-3 min-h-[48px]">
                  <Selector size="md" selected={on} onClick={() => setLineup((l) => { const n = { ...l }; if (on) delete n[uid]; else n[uid] = ''; return n; })}>
                    {nameOf(uid)}
                  </Selector>
                  {on && (
                    <label className="ml-auto flex items-center gap-1 h-10 px-3 rounded-full bg-field border border-border">
                      <span className="bw-body-md text-muted-foreground">{sym}</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={t('Fee per night for {name}', { name: nameOf(uid) })}
                        value={lineup[uid]}
                        onChange={(e) => setLineup((l) => ({ ...l, [uid]: e.target.value }))}
                        className="w-14 bg-transparent text-right bw-label-md focus:outline-none"
                      />
                    </label>
                  )}
                </div>
              );
            })}
          </div>
          {error && <p role="alert" className="bw-body-sm text-destructive">{error}</p>}
          <PillButton spoken={t('Review changes')} loading={busy} onClick={review}>
            {t('Review')}
          </PillButton>
        </div>
      )}
    </BwSheet>
  );
};

// ── End early ───────────────────────────────────────────────────────────────
const EndSheet: React.FC<{
  seriesId: string;
  nights: ResidencyNightRow[];
  currentUserId?: string | null;
  today: string;
  /** The residency band's people now (user id → name). */
  inBand?: Record<string, string>;
  onClose: () => void;
  onConfirm: (last: string, planKey: string) => Promise<string | null>;
}> = ({ seriesId, nights, currentUserId, today, inBand, onClose, onConfirm }) => {
  const t = useT();
  const all = nights.map((n) => n.date).sort();
  // Codex delta 12-17 H2: only nights ahead can be cancelled, so the last night
  // played is the latest one up to today, or one ahead (263 enforces it too).
  const played = all.filter((d) => d <= today);
  const dates = [...played.slice(-1), ...all.filter((d) => d > today)];
  // Dec 20 feedback #101: no night is picked for the admin; they pick the last one.
  const [last, setLast] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Codex re-review 12-17 (#701 rev 2): the server counts what it will do (a
  // night already paid after the last one stays on), so the sheet shows its
  // count and names those nights, never a count of its own.
  const [plan, setPlan] = useState<ResidencyEndPlan | null>(null);
  // Counted again after a refusal (round 3: the plan changed meanwhile).
  const [round, setRound] = useState(0);
  useEffect(() => {
    let current = true;
    setPlan(null);
    if (!last) return;
    void previewEndResidency(seriesId, last).then((r) => {
      if (!current) return;
      if (r.error || !r.data) setError(residencyErrorText(r.error?.message));
      else setPlan(r.data);
    });
    return () => {
      current = false;
    };
  }, [seriesId, last, round]);
  const after = plan?.cancelled ?? 0;
  // Who is told: the lineups of the nights cancelled (not the nights the server keeps),
  // but who said no, who left the band and the admin ending it (263).
  const keptDays = new Set((plan?.kept_dates ?? []).map((d) => d.slice(0, 10)));
  const told = new Set(
    nights
      .filter((n) => last && n.date > last && !keptDays.has(n.date))
      .flatMap((n) => n.lineup)
      .filter((l) => isTold(l, currentUserId, inBand))
      .map((l) => l.user_id),
  ).size;
  // Round 5: a kept night sharing its date with another comes with its time ('YYYY-MM-DD HH:MM').
  const kept = (plan?.kept_dates ?? [])
    // 'YYYY-MM-DD[ HH:MM[–HH:MM]][ · Venue[ · Title]]' (263 bw_series_labels): each part only when another night shares the rest.
    .map((d) => {
      const [first, ...venue] = d.slice(11).split(' · ');
      const hours = /^(\d\d:\d\d)?(?:–(\d\d:\d\d))?$/.exec(first);
      // Round 10: no start time: 'until 10 PM'.
      const clock = hours && (hours[1] || hours[2])
        ? hours[1] ? [clockLabel(hours[1]), hours[2] ? clockLabel(hours[2]) : null].filter(Boolean).join(' – ') : t('until {time}', { time: clockLabel(hours[2]) })
        : first || null;
      return [[dateName(day(d.slice(0, 10)), { weekday: 'short', month: 'short', day: 'numeric' }), clock].filter(Boolean).join(' '), ...venue].join(' · ');
    })
    .join(', ');
  return (
    <BwSheet open onClose={onClose} title={t('End the residency early')} tone="light">
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-2 bw-label-sm text-muted-foreground">
          {t('Last night')}
          <SelectPill size="md" value={last} onChange={(e) => { setError(null); setLast(e.target.value); }}>
            <option value="" disabled>
              {t('Pick a date')}
            </option>
            {dates.map((d) => (
              <option key={d} value={d}>
                {dateName(day(d), { weekday: 'short', month: 'short', day: 'numeric' })}
              </option>
            ))}
          </SelectPill>
        </label>
        {plan && (
          <p className="bw-body-md" aria-live="polite" data-testid="residency-end-summary">
            {after === 1 ? t('1 night will be canceled.') : t('{n} nights will be canceled.', { n: after })}{' '}
            {after === 0 ? '' : told === 0 ? t('Nobody else is told.') : told === 1 ? t('1 person will be told.') : t('{n} people will be told.', { n: told })}
            {kept && ` ${t('These nights stay on: {dates}.', { dates: kept })}`}
          </p>
        )}
        {error && <p role="alert" className="bw-body-sm text-destructive">{error}</p>}
        <PillButton loading={busy || (!!last && !plan && !error)} disabled={!plan || after === 0} onClick={async () => {
            if (!plan) return;
            setBusy(true);
            const err = await onConfirm(last, plan.plan_key);
            setBusy(false);
            setError(err);
            if (err) setRound((n) => n + 1);
          }}>
          {t('End residency')}
        </PillButton>
      </div>
    </BwSheet>
  );
};

// ── Extend ──────────────────────────────────────────────────────────────────
const ExtendSheet: React.FC<{
  weekdays: number[];
  lastNight: string;
  today: string;
  venue: string | null;
  onClose: () => void;
  /** `requestId` (260): the same on a retry, so the nights are added once. */
  onConfirm: (until: { endDate?: string | null; count?: number | null }, requestId: string, first?: string) => Promise<string | null>;
}> = ({ weekdays, lastNight, today, venue, onClose, onConfirm }) => {
  const t = useT();
  const requestId = useRequestId();
  const [mode, setMode] = useState<'date' | 'count'>('count');
  const [until, setUntil] = useState('');
  const [count, setCount] = useState('8');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const target = mode === 'date' ? { endDate: until || null } : { count: count.trim() ? Number(count) : null };
  const ext = residencyExtensionDates(weekdays, lastNight, today, target);
  return (
    // Dec 20 feedback 107: a new end asks before it is lost (tap outside, X, Back).
    <BwSheet open onClose={onClose} title={t('Extend the residency')} tone="light" leaveGuard={{ dirty: mode !== 'count' || until !== '' || count !== '8', busy }}>
      <div className="flex flex-col gap-4">
        <p className="bw-body-md text-muted-foreground">{t('Same days, time and lineup, after the last night.')}</p>
        <Segmented label={t('Until')} value={mode} onChange={setMode} options={[{ value: 'count', label: t('A number of nights') }, { value: 'date', label: t('A last date') }]} />
        {mode === 'date' ? (
          <DatePicker id="residency-extend-until" min={lastNight} value={until} onChange={setUntil} placeholder={t('Pick the last date')} showShortcuts={false} />
        ) : (
          <PillField label={t('Number of nights')} hideLabel type="number" inputMode="numeric" min={1} max={104} value={count} onChange={(e) => setCount(e.target.value)} />
        )}
        <p className="bw-label-md" aria-live="polite" data-testid="residency-extend-summary">
          {ext.error ? residencyErrorText(ext.error) : residencySummary(ext.dates, weekdays, venue)}
        </p>
        {error && <p role="alert" className="bw-body-sm text-destructive">{error}</p>}
        <PillButton spoken={ext.dates.length ? t('Add {n} nights', { n: ext.dates.length }) : undefined} loading={busy} disabled={!!ext.error} onClick={async () => { setBusy(true); setError(await onConfirm(target, requestId(JSON.stringify(target)), ext.dates[0])); setBusy(false); }}>
          {t('Extend')}
        </PillButton>
      </div>
    </BwSheet>
  );
};
