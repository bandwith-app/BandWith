import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { createPortal } from 'react-dom';
import { useSystemBack } from '@/lib/backStack';
import { useLeavesWithList } from '@/app/nav/useLeavesWithList';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { FoldColumn, ScreenHeader } from '@/app/components/bw/Screen';
import { BesidePane } from '@/app/components/bw/BesidePane';
import { PaneHead } from '@/app/components/bw/PaneHead';
import { HomeLabel } from '@/app/components/home/HomeLabel';
import { FirstAmount } from './MoneyOverviewCards';
import { FormError, PillButton, Selector } from '@/app/components/bw/Form';
import { useErrorInView } from '@/app/components/bw/useErrorInView';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { Download } from '@/app/components/icons';
import { adminsToTell, adminsToldText } from '@/lib/adminsToTell';
import { useOptionalBand } from '@/lib/BandContext';
import { useT } from '@/lib/i18n';
import { useOnline } from '@/lib/offline/useOnline';
import { EVERY_DAY, moneyByCurrency, moneyIn, openTotals, playedTotal, statementRange, statementStatus, statementTotals, statementTotalsByCurrency, type FormatMoney, type StatementRow } from '@/lib/payouts';
import { anyCents } from '@/lib/moneyTogether';
import { confirmPayoutReceived, flagPayout, getMemberStatement, getMyPayoutPref, getPayoutNotes, undoOutcome, undoPayoutReceived, type PayoutNote, type PayoutPref } from '@/lib/services/payouts';
import { showAppToast } from '@/lib/appToast';
import { Capacitor } from '@capacitor/core';
import { PAYOUTS_CHANGED } from '@/lib/payoutsDue';
import { cleanHandle } from '@/lib/payLinks';
import { usePayoutWords } from '@/app/components/event/payoutWords';
import { PayoutPrefSheet } from './PayoutPrefSheet';
import { buildStatementPdfReady, statementFileName } from '@/lib/services/statementPdf';
import { StatementGigList, StatementSheet } from '@/app/components/event/StatementSheet';
import { EmptyState, SkeletonRows } from '@/app/components/ui/EmptyState';

/**
 * "My money" (plan F4): the signed-in member's own gigs in a band with
 * their own fee, paid (how and when) or due, the year total, and their own
 * statement PDF.
 *
 * A band left (353) stays among them: its gigs played, with what is still owed.
 *
 * Privacy: the only thing it asks the server is bw_member_statement for the
 * member themselves (207: a member gets only their own rows). No gig fee, no
 * band fund, no expenses, no other musician's line is ever requested.
 *
 * M1 (221): a payout the admin marked reads "Sent" until the member taps
 * "Received" here (or on the gig); and "How I get paid", their own
 * preferred method, set once.
 *
 * Case 187: the year chooser has every year the member has gigs in (not only
 * this year and last), and a member of several bands picks one band or "All
 * bands" (a line per band, each total per currency). Still only their own rows:
 * one bw_member_statement per band, for themselves.
 *
 * F2, F7: every gig is read at once. What is owed, sent or coming up is of any year and always on
 * top; the year chooses only the history under it (and the statement).
 */
const ALL_BANDS = 'all';

export const MyMoneySheet: React.FC<{
  open: boolean;
  onClose: () => void;
  /** Opens it again, as it was opened (Back after a notification). */
  onAgain?: () => void;
  bandId: string;
  bandName?: string | null;
  /** The signed-in member. */
  userId: string;
  /** Their name, for the statement. */
  name: string;
  /** Their local day, YYYY-MM-DD. */
  today: string;
  formatMoney: FormatMoney;
  /** A gig to show first (Home's "You're owed" / "sent to you"). */
  focusEventId?: string | null;
  /** That gig's date, YYYY-MM-DD: the statement opens on its year (final total audit #13). */
  focusDate?: string | null;
  zIndex?: number;
  /** The member's bands (187): with more than one, a band chooser with "All bands". `currency`: the band's. */
  bands?: { id: string; name: string; currency?: string | null; former?: boolean; owed?: boolean }[];
  /** Money on two columns: it stands beside the list, whose row takes it away. */
  beside?: boolean;
}> = ({ beside, open, onClose, onAgain, bandId, bandName, userId, name, today, formatMoney, focusEventId, focusDate, zIndex = 110, bands }) => {
  const t = useT();
  const laptop = useLaptopPose();
  const thisYear = Number(today.slice(0, 4));
  // The year of the gig it was opened for (a December payout confirmed in January opens last year).
  const focusYear = Number(String(focusDate || '').slice(0, 4));
  const openYear = Number.isInteger(focusYear) && focusYear > 1900 ? focusYear : thisYear;
  const [year, setYear] = useState(openYear);
  // The same bands handed in again (the app joins them on every render of its own, with those left:
  // 353) are the same list: a new one each time read everything again, and Undo froze the app.
  const bandsKey = JSON.stringify(bands ?? []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sameBands = useMemo(() => bands, [bandsKey]);
  // Review L5: the band it was opened for is always one of the chips (and in All bands), even when
  // the list handed in does not have it.
  const bandList = useMemo(() => {
    if (!sameBands || sameBands.length === 0) return [];
    // Review L12: a band with no name known here still has a chip that says something.
    const list = sameBands.some((b) => b.id === bandId) ? sameBands : [{ id: bandId, name: bandName || t('This band'), currency: null }, ...sameBands];
    return list.length > 1 ? list : [];
  }, [sameBands, bandId, bandName, t]);
  // Second walk H7: a band left that still owes: every band at once, never "$0" on the one on screen.
  const firstScope = !focusEventId && bandList.some((b) => b.former && b.owed) ? ALL_BANDS : bandId;
  const [scope, setScope] = useState<string>(firstScope);
  const scopeIds = useMemo(() => (scope === ALL_BANDS ? bandList.map((b) => b.id) : [scope]), [scope, bandList]);
  const scopeKey = scopeIds.join(',');
  const [rows, setRows] = useState<StatementRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  const [making, setMaking] = useState(false);
  const [makeError, setMakeError] = useState<string | null>(null);
  const [otherPeriod, setOtherPeriod] = useState(false);
  const { methods } = usePayoutWords();
  const [confirming, setConfirming] = useState<string | null>(null);
  const online = useOnline();
  const [confirmError, setConfirmError] = useState<string | null>(null);
  // undefined: not loaded, or a database before 221 (the row is not shown).
  const [pref, setPref] = useState<PayoutPref | null | undefined>(undefined);
  const [prefOpen, setPrefOpen] = useState(false);
  // 254: who sent each payout, and "I haven't received this" (null: not on this database).
  const [notes, setNotes] = useState<Record<string, PayoutNote> | null>(null);
  const [flagging, setFlagging] = useState<string | null>(null);
  const [flagDone, setFlagDone] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setYear(openYear);
    setScope(firstScope);
    setMakeError(null);
    setOtherPeriod(false);
    setConfirmError(null);
    setPrefOpen(false);
    setFlagDone(null);
  }, [open, openYear, firstScope]);

  // 187: every year with gigs in the bands shown.
  const yearOptions = useMemo(
    () => [...new Set([thisYear, thisYear - 1, year, ...(rows ?? []).map((r) => Number(r.date.slice(0, 4)))])].filter((y) => y > 1900).sort((a, b) => b - a),
    [thisYear, year, rows],
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void getMyPayoutPref(userId).then((res) => {
      if (!cancelled) setPref(res.supported && !res.error ? res.data : undefined);
    });
    return () => {
      cancelled = true;
    };
  }, [open, userId]);

  /** "Received": the member's own payout of one gig closes. */
  const confirm = async (eventId: string) => {
    if (confirming) return;
    // Offline: said before the tap (the line under the list), and not sent (audit 12-15 C-15).
    if (!online) {
      setConfirmError(t('Needs internet: you’re offline.'));
      return;
    }
    setConfirming(eventId);
    setConfirmError(null);
    const res = await confirmPayoutReceived(eventId);
    setConfirming(null);
    if (res.error) {
      setConfirmError(t('Could not save. Check your connection and try again.'));
      return;
    }
    const at = res.data?.received_at || new Date().toISOString();
    setRows((prev) => prev?.map((r) => (r.eventId === eventId ? { ...r, receivedAt: at } : r)) ?? prev);
    // Home's "Your turn" reloads.
    window.dispatchEvent(new Event(PAYOUTS_CHANGED));
    // 12-20 #176: a tap by mistake is undone from the toast (281: the member's own, right after).
    showAppToast(t('Marked as received'), 'success', { label: t('Undo'), onClick: () => undoReceived(eventId) });
  };

  /** Undo of "Received": the payout reads "sent" again. */
  const undoReceived = async (eventId: string, retry = false) => {
    const res = await undoPayoutReceived(eventId);
    // Review 12-21: refused by the server → an admin; not reached (offline) → Try again.
    const outcome = undoOutcome(res.error, retry);
    if (outcome === 'refused') {
      showAppToast(t('Couldn’t undo. Ask an admin of the band to fix it.'), 'error');
      return;
    }
    if (outcome === 'retry') {
      showAppToast(t('Couldn’t undo. Try again.'), 'error', { label: t('Try again'), onClick: () => undoReceived(eventId, true) });
      return;
    }
    setRows((prev) => prev?.map((r) => (r.eventId === eventId ? { ...r, receivedAt: null } : r)) ?? prev);
    window.dispatchEvent(new Event(PAYOUTS_CHANGED));
  };

  const range = useMemo(() => statementRange('custom', today, { from: `${year}-01-01`, to: `${year}-12-31` })!, [year, today]);
  // Which band each gig is of (All bands: a line per band).
  const [bandOf, setBandOf] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setRows(null);
    setLoadError(null);
    setFailed(false);
    const ids = scopeKey.split(',');
    void Promise.all(ids.map((id) => getMemberStatement(id, userId, ...EVERY_DAY))).then((all) => {
      if (cancelled) return;
      if (all.some((res) => res.error)) setFailed(true);
      else if (all.every((res) => res.unavailable)) setLoadError(t('Statements arrive with the next update.'));
      else {
        const of: Record<string, string> = {};
        // A gig with no currency saved is in its band's (another band's may differ from the one on screen).
        const merged = all.flatMap((res, i) => {
          const cur = bandList.find((b) => b.id === ids[i])?.currency;
          return res.data.map((r) => {
            of[r.eventId] = ids[i];
            return r.currency || !cur ? r : { ...r, currency: cur };
          });
        });
        setBandOf(of);
        setRows(ids.length > 1 ? merged.sort((a, b) => a.date.localeCompare(b.date) || a.eventId.localeCompare(b.eventId)) : merged);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, scopeKey, bandList, userId, again, t]);

  useEffect(() => {
    if (!open || !rows) return;
    let cancelled = false;
    void getPayoutNotes(rows.filter((r) => ['sent', 'due'].includes(statementStatus(r, today))).map((r) => r.eventId)).then((res) => {
      if (cancelled) return;
      setNotes(res.supported && !res.error ? Object.fromEntries(res.data.filter((n) => n.userId === userId).map((n) => [n.eventId, n])) : null);
    });
    return () => {
      cancelled = true;
    };
  }, [open, rows, today, userId]);

  // I3: who that reaches, by the gig's band.
  const myBands = useOptionalBand()?.bands;
  const told = (eventId: string) => adminsToTell(myBands, bandOf[eventId] ?? bandId, userId);
  /** "I haven't received this": the band's admins are told (254). */
  const flag = async (eventId: string) => {
    if (flagging) return;
    setFlagging(eventId);
    setConfirmError(null);
    const res = await flagPayout(eventId);
    setFlagging(null);
    if (res.error) {
      setConfirmError(t('Could not save. Check your connection and try again.'));
      return;
    }
    const prev = notes?.[eventId];
    setNotes((cur) => ({ ...(cur ?? {}), [eventId]: { eventId, userId, paidBy: prev?.paidBy ?? null, paidByName: prev?.paidByName ?? null, flaggedAt: res.flaggedAt, flagNote: prev?.flagNote ?? null } }));
    setFlagDone(eventId);
  };

  // F2: the totals and the fees under them, all with cents when one has some.
  const cents = anyCents((rows ?? []).map((r) => r.fee));
  // The history: the gigs of the year chosen.
  const yearRows = useMemo(() => (rows ? rows.filter((r) => r.date >= range.from && r.date <= range.to) : null), [rows, range]);
  const totals = useMemo(() => (yearRows ? statementTotals(yearRows, today) : null), [yearRows, today]);
  // What the gigs already played are worth: paid, sent and not confirmed yet, still due.
  // Final total audit #4: per currency, so €300 and $200 are never "$500".
  const byCurrency = useMemo(() => (yearRows ? statementTotalsByCurrency(yearRows, today) : []), [yearRows, today]);
  // Of every year: owed, sent, coming up.
  const openSums = useMemo(() => openTotals(rows ?? [], today), [rows, today]);
  // 2.0: the first thing a musician looks for is what they are still owed.
  const owed = openSums.filter((g) => g.totals.due !== 0);
  const [mainTotal, ...otherTotals] = (owed.length ? owed : openSums.slice(0, 1)).map((g) => moneyIn(formatMoney, g.currency, undefined, cents)(g.totals.due));
  const any = (pick: 'sent' | 'due' | 'upcoming') => openSums.some((g) => g.totals[pick] > 0);
  // All bands (187): what each band's gigs played in the year are worth, per currency.
  const bandLines = useMemo(
    () =>
      scope === ALL_BANDS && yearRows
        ? bandList
            .map((b) => ({ band: b, rows: yearRows.filter((r) => bandOf[r.eventId] === b.id) }))
            .filter((x) => x.rows.length > 0)
            .map((x) => ({ id: x.band.id, name: x.band.name, total: moneyByCurrency(statementTotalsByCurrency(x.rows, today), playedTotal, formatMoney, undefined, cents) }))
        : [],
    [scope, yearRows, bandList, bandOf, today, formatMoney, cents],
  );
  const shownBand = scope === ALL_BANDS ? null : bandList.find((b) => b.id === scope) ?? null;
  const shownBandName = scope === ALL_BANDS ? bandList.map((b) => b.name).join(' · ') : shownBand?.name ?? bandName;

  const download = async () => {
    if (!yearRows || making) return;
    setMaking(true);
    setMakeError(null);
    try {
      const blob = await buildStatementPdfReady({ bandName: shownBandName, musician: name, from: range.from, to: range.to, rows: yearRows, today, formatMoney });
      const { shareFile } = await import('@/lib/nativeFiles');
      await shareFile(blob, statementFileName(name, range.from, range.to), { title: t('Payout statement') });
    } catch {
      setMakeError(t('The PDF could not be made. Try again.'));
    }
    setMaking(false);
  };

  // Back closes the page first, before the screen beneath it.
  useLeavesWithList(open && !beside, onClose, { ownRow: true, back: onAgain });
  useSystemBack(open && !beside, () => {
    onClose();
    return true;
  });
  // What asks something of the reader first: money to confirm, then still owed, then coming up.
  const listed = useMemo(() => {
    const place = { sent: 0, due: 1, upcoming: 2, paid: 3 };
    return (rows ?? [])
      .filter((r) => statementStatus(r, today) !== 'paid')
      .sort((a, b) => place[statementStatus(a, today)] - place[statementStatus(b, today)] || a.date.localeCompare(b.date));
  }, [rows, today]);
  // The year's gigs already paid, the latest first.
  const paidRows = useMemo(() => (yearRows ?? []).filter((r) => statementStatus(r, today) === 'paid').sort((a, b) => b.date.localeCompare(a.date)), [yearRows, today]);
  /** Something to do in the list: its lime button is the page's one. */
  const asks = listed.some((r) => statementStatus(r, today) === 'sent' || (!!notes && statementStatus(r, today) === 'due' && !notes[r.eventId]?.flaggedAt));

  const bandNameOf = scope === ALL_BANDS ? (id: string) => bandList.find((b) => b.id === bandOf[id])?.name : undefined;
  const fact = 'flex items-baseline justify-between gap-3 px-4 py-3 min-w-0';
  const factName = 'bw-body-md text-muted-foreground min-w-0';
  const factValue = 'bw-label-md tabular-nums text-right break-words min-w-0';

  // First thing: what the band still owes them.
  const owedTotal = rows && totals && (
    <div className="flex flex-col gap-1 min-w-0" data-testid="my-money-total">
      <h2 className="bw-label-md">{t('Owed to you')}</h2>
      <FirstAmount total={[mainTotal, ...otherTotals].join(' · ')} otherTestId="my-money-total-other" />
    </div>
  );

  const errorInView = useErrorInView();
  const [foot, setFoot] = useState<HTMLElement | null>(null);
  const content = (
    <>
                    {bandList.length > 0 && (
                      // 187: one band, or all of them.
                      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('Band')}>
                        {[{ id: ALL_BANDS, name: t('All bands') }, ...bandList].map((b) => (
                          <Selector key={b.id} size="md" selected={scope === b.id} onClick={() => setScope(b.id)}>
                            {b.name}
                          </Selector>
                        ))}
                      </div>
                    )}
                    {failed && <LoadFailed message={t('Couldn’t load your money')} onRetry={() => setAgain((n) => n + 1)} />}
        {loadError && <p className="bw-body-sm text-muted-foreground">{loadError}</p>}
                    {!loadError && !failed && !rows && <SkeletonRows look="card" />}

                    {rows && totals && (
                      <>
                        {!laptop && owedTotal}
                        {(any('sent') || any('upcoming')) && (
                          <div className="rounded-[24px] bg-card text-card-foreground divide-y divide-border">
                            {any('sent') && (
                              <div className={fact} data-testid="my-money-sent">
                                <span className={factName}>{t('Sent, not received yet')}</span>
                                <span className={factValue}>{moneyByCurrency(openSums, (x) => x.sent, formatMoney, undefined, cents)}</span>
                              </div>
                            )}
                            {any('upcoming') && (
                              <div className={fact} data-testid="my-money-upcoming">
                                <span className={factName}>{t('Coming up')}</span>
                                <span className={factValue}>{moneyByCurrency(openSums, (x) => x.upcoming, formatMoney, undefined, cents)}</span>
                              </div>
                            )}
                          </div>
                        )}
                        {listed.length > 0 && (
                          <StatementGigList
                            rows={listed}
                            today={today}
                            formatMoney={formatMoney} cents={cents}
                            onConfirm={(id) => void confirm(id)}
                            confirming={confirming}
                            notes={notes ?? undefined}
                            onFlag={notes ? (id) => void flag(id) : undefined}
                            flagging={flagging}
                            noFlag={(id) => !!bands?.find((b) => b.id === bandOf[id])?.former}
                            alone={(id) => told(id) === 'nobody'}
                            focusEventId={focusEventId}
                            bandOf={bandNameOf}
                          />
                        )}
                        {flagDone && (
                          <p className="bw-body-sm text-foreground" role="status">
                            {adminsToldText(t, told(flagDone), '')}
                          </p>
                        )}
                        {!online && listed.length > 0 && !confirmError && (
                          <p className="bw-body-sm text-muted-foreground" data-testid="my-money-offline">{t('Needs internet: you’re offline. Received works again when you’re back online.')}</p>
                        )}
                        {confirmError && <FormError>{confirmError}</FormError>}
                        {(any('due') || any('upcoming')) && (
                          // D-9: who pays and when, without a word about the client.
                          <p className="bw-body-sm text-muted-foreground" data-testid="my-money-who-pays">
                            {t('The band’s admins pay you after the gig. You get a notification when your payout is sent.')}
                          </p>
                        )}
                      </>
                    )}

                    <section className="flex flex-col gap-3" aria-label={t('Year')}>
                      <HomeLabel>{t('Year')}</HomeLabel>
                      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('Year')}>
                        {yearOptions.map((y) => (
                          <Selector key={y} size="md" selected={year === y} onClick={() => setYear(y)}>
                            {String(y)}
                          </Selector>
                        ))}
                        {/* A custom range is one band's statement (review L5): in All bands, pick a band first. */}
                        {scope !== ALL_BANDS && (
                          <PillButton size="md" variant="outline" fullWidth={false} onClick={() => setOtherPeriod(true)}>
                            {t('Another period')}
                          </PillButton>
                        )}
                      </div>
                      {scope === ALL_BANDS && (
                        <p className="bw-body-sm text-muted-foreground" data-testid="my-money-period-hint">
                          {t('For another period, pick one band.')}
                        </p>
                      )}
                      {yearRows && totals && (yearRows.length === 0 ? (
                        <EmptyState>{t('No gigs in this period.')}</EmptyState>
                      ) : (
                        <>
                          <div className="rounded-[24px] bg-card text-card-foreground divide-y divide-border">
                            <div className={fact} data-testid="my-money-played">
                              <span className={factName}>{t('From gigs played')}</span>
                              <span className={factValue}>{moneyByCurrency(byCurrency, playedTotal, formatMoney, undefined, cents)}</span>
                            </div>
                            <div className="flex flex-col gap-1 px-4 py-3 min-w-0">
                              <div className="flex items-baseline justify-between gap-3 min-w-0" data-testid="my-money-paid">
                                <span className={factName}>{t('Received')}</span>
                                <span className={factValue}>{moneyByCurrency(byCurrency, (x) => x.paid, formatMoney, undefined, cents)}</span>
                              </div>
                              {totals.closed > 0 && (
                                <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="my-money-closed">
                                  {t('{amount} closed by the admin', { amount: moneyByCurrency(byCurrency, (x) => x.closed, formatMoney, undefined, cents) })}
                                </p>
                              )}
                            </div>
                          </div>
                          {bandLines.length > 0 && (
                            <ul className="rounded-[24px] bg-card text-card-foreground divide-y divide-border" aria-label={t('Bands')}>
                              {bandLines.map((l) => (
                                <li key={l.id} className={fact} data-testid="my-money-band-row">
                                  <span className="bw-body-md min-w-0 [overflow-wrap:anywhere]">{l.name}</span>
                                  <span className={factValue}>{l.total}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                          {paidRows.length > 0 && <StatementGigList label={t('Received')} rows={paidRows} today={today} formatMoney={formatMoney} cents={cents} focusEventId={focusEventId} bandOf={bandNameOf} />}
                        </>
                      ))}
                    </section>

                    {pref !== undefined && (
                      <section className="flex flex-col gap-3" aria-label={t('How I get paid')}>
                        <HomeLabel>{t('How I get paid')}</HomeLabel>
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] bg-card text-card-foreground px-4 py-3" data-testid="my-payout-pref">
                          <span className="bw-body-md min-w-0 [overflow-wrap:anywhere]">
                            {pref ? [methods[pref.method], cleanHandle(pref.method, pref.handle)].filter(Boolean).join(' · ') : t('Not set')}
                          </span>
                          <PillButton size="md" variant="outline" fullWidth={false} className="shrink-0 ml-auto" onClick={() => setPrefOpen(true)}>
                            {pref ? t('Change') : t('Add')}
                          </PillButton>
                        </div>
                      </section>
                    )}
                    {rows && totals && <p className="bw-body-sm text-muted-foreground">{t('Only you and the band’s admins see this.')}</p>}
    </>
  );
  const statement = (
    <>
                  {makeError && <FormError>{makeError}</FormError>}
                  {/* One lime button: the money to confirm or still owed, when there is some. */}
                  <PillButton spoken={Capacitor.isNativePlatform() ? t('Share statement') : t('Download statement')} variant={asks ? 'outline' : 'primary'} onClick={download} disabled={!yearRows} loading={making} icon={<Download className="w-[18px] h-[18px]" />}>
                    {/* Phones open the share sheet (D-12). */}
                    {`${Capacitor.isNativePlatform() ? t('Share PDF') : t('Download PDF')} · ${year}`}
                  </PillButton>
    </>
  );
  return (
    <>
      {beside && open && (
        <BesidePane label={t('My money')} head={<PaneHead title={t('My money')} facts={scope === ALL_BANDS ? t('All bands') : shownBandName} />} foot={setFoot} testId="my-money">
          <div ref={errorInView} className="flex-1 flex flex-col gap-5">{content}</div>
          {foot && createPortal(<div className="flex flex-col gap-3">{statement}</div>, foot)}
        </BesidePane>
      )}
      {!beside && createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%', pointerEvents: 'none' }}
              transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
              className="bw-pane-detail bw-pane-one fixed inset-0 bg-background text-foreground flex flex-col overflow-hidden"
              style={{ zIndex, overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
              role="dialog"
              aria-label={t('My money')}
              data-testid="my-money"
            >
              {/* bw-fold-form: on the Duo as a laptop the title and the sum hold the upright half, the rows scroll on the flat one. */}
              <div ref={errorInView} className="bw-fold-form flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain">
                {/* Elsewhere one column with the rows: Back stays in reach all the way down. */}
                <FoldColumn split={laptop}>
                <div className={laptop ? 'max-w-2xl mx-auto w-full bg-background' : 'contents'}>
                  <ScreenHeader pane onBack={onClose} overline={(scope === ALL_BANDS ? t('All bands') : shownBandName) || undefined} title={t('My money')} collapseTitle={laptop ? undefined : t('My money')} />
                  {laptop && owedTotal && <div className="px-4 pt-6">{owedTotal}</div>}
                </div>
                <div className="max-w-2xl mx-auto w-full">
                  <div className="px-4 pt-4 pb-8 flex flex-col gap-5">
                    {content}
                  </div>
                </div>
                </FoldColumn>
              </div>
              <div className="shrink-0 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
                <div className="px-4 max-w-2xl mx-auto w-full flex flex-col gap-3">
                  {statement}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
      <PayoutPrefSheet open={open && prefOpen} onClose={() => setPrefOpen(false)} current={pref ?? null} onSaved={setPref} zIndex={zIndex + 20} />
      {/* A custom range: the statement sheet, for this member alone (no picker). */}
      <StatementSheet
        open={open && otherPeriod}
        onClose={() => setOtherPeriod(false)}
        bandId={shownBand?.id ?? bandId}
        bandName={shownBand?.name ?? bandName}
        musicians={[{ userId, name }]}
        today={today}
        formatMoney={formatMoney}
        zIndex={zIndex + 20}
      />
    </>
  );
};
