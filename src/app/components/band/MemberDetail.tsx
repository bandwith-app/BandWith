import { LinkedText } from '@/app/components/ui/LinkedText';
import { leftScroll } from '@/app/nav/leftOpen';
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { ArrowUpRight, Ban, Copy, Check, ChevronRight, Crown, Flag, InstrumentIcon, LogOut, Mail, MessageCircle, Phone, Trash2, UserCog } from '@/app/components/icons';
import { DotText, PillButton, PillField } from '@/app/components/bw';
import { HubGroup, HubRow } from '@/app/components/band/hub/HubGroup';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import { Facts } from '@/app/components/strong/Facts';
import { PaneHead } from '@/app/components/bw/PaneHead';
import { ScreenHeader } from '@/app/components/bw/Screen';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { ActionError, SaveStatus } from '@/app/components/bw/SaveStatus';
import { useSaveAction } from '@/lib/saveAction';
import { LineupStatusTag } from '@/app/components/event/LineupSoFar';
import { supabase } from '@/lib/supabase';
import { getMemberStats } from '@/lib/services/memberStats';
import { earliestOn, NIGHT_COLUMNS, toCome } from '@/lib/nextNight';
import { stillOwed, type MemberStats } from '@/lib/memberStats';
import { statementTotals } from '@/lib/payouts';
import { getMemberStatement } from '@/lib/services/payouts';
import { memberNext, type MemberNextItem } from '@/lib/memberNext';
import { withNights } from '@/lib/oneNight';
import { listNightAnswers } from '@/lib/services/nightAnswers';
import { getActiveSymbol, money } from '@/lib/currency';
import { moneyWithCents } from '@/lib/gigExpenses';
import { MyMoneySheet } from '@/app/components/money/MyMoneySheet';
import { toLocalDateString } from '@/lib/dates';
import { personFirstName, personName } from '@/lib/personName';
import { dateName, useT, intlLocale } from '@/lib/i18n';
import type { BandMember } from '@/lib/services/bands';
import { clockLabel } from '@/lib/clock';
import { besideList, paneMotion, useHubWaits, waitsUnder } from '@/lib/restingPane';
import { instrumentText } from '@/lib/instruments';
import { memberInstrument, parseFeeInput } from '@/lib/bandMembership';

/**
 * Member detail (Figma "Phone · Next / Band / Member detail – stats",
 * "Duo · Next / Members", "iPad · 08 / Band / Members & deputies"): who they
 * are, this year's gigs and what they were paid, their next events, contacts.
 *
 * Privacy: the stats come from bw_member_stats (083), which gives admins every
 * member and a member only their own row. The screen asks only when the viewer
 * is an admin or is looking at themselves, so a member never sees another
 * member's money. A `bw-pane-detail`: full screen on a phone and the closed
 * Duo, the trailing page on the open Duo, the detail column on a tablet.
 *
 * Plan F4: on their own page the viewer opens "My money" (their gigs, fee,
 * paid or due, year total, statement PDF) under the "Paid" tile.
 *
 * "In the band": admins set the member's instrument in this band and their
 * default gig fee (money, so admins only); a member sees only their own fee.
 *
 * 2.0 (ASPETTO): the name first, one number in dots, writing to them as the one lime button; who may do
 * what and the rest are rows, like on the Band page.
 */
export const MemberDetail: React.FC<{
  member: BandMember;
  bandId: string;
  bandName?: string | null;
  viewerId?: string;
  viewerIsAdmin: boolean;
  initials: string;
  /** Beside the list: nothing to go back to. */
  beside?: boolean;
  onClose: () => void;
  onMessage?: () => void;
  onToggleRole?: () => void;
  onRemove?: () => void;
  /** The viewer's own row: leave the band (the parent confirms). */
  onLeave?: () => void;
  /** Alone in the band (216): leaving deletes it, so the button says so. */
  leaveDeletesBand?: boolean;
  /** Admins, on a member's page: make them the admin and become a member (E-1, 254). */
  onHandOver?: () => void;
  /** Admins: save the band instrument and default fee; throws when it was not saved. */
  onSaveBandDetails?: (details: { instrument: string | null; default_fee: number | null }) => Promise<void>;
  canBeAdmin: boolean;
  /** The plan has no room for one more admin: why, and what a tap opens instead of a dead button. */
  adminLimit?: { line: string; onOpen: () => void };
  /** Not on the viewer's own page: report this person, block or unblock them. */
  onReport?: () => void;
  onBlock?: () => void;
  onUnblock?: () => void;
  /**
   * Make admin / Message / a rule that said no, on this member (Dec 20
   * feedback 211): shown here, next to the buttons, until the user acts.
   */
  actionError?: { message: string; onRetry?: () => void } | null;
}> = ({ member, bandId, bandName, viewerId, viewerIsAdmin, initials, beside = false, onClose, onMessage, onToggleRole, onRemove, onLeave, leaveDeletesBand, onHandOver, onSaveBandDetails, canBeAdmin, adminLimit, onReport, onBlock, onUnblock, actionError }) => {
  const t = useT();
  const waits = useHubWaits('members');
  const isSelf = !!viewerId && member.user_id === viewerId;
  const canSeeMoney = viewerIsAdmin || isSelf;
  const year = new Date().getFullYear();
  const name = member.stage_name || personName(member.profile, t('Unknown'));
  const firstName = member.stage_name || personFirstName(member.profile, t('Member'));
  const roleLabel = member.role === 'admin' ? t('Admin') : t('Member');
  const email = member.profile?.email || null;
  const bio = member.profile?.bio?.trim() || null;
  const phone = ((member.profile as { phone?: string | null } | null)?.phone || '').trim() || null;
  const instrument = memberInstrument(member);

  // "In the band" (admins): the band's instrument entry and the default fee.
  const savedFee = member.default_fee != null ? String(member.default_fee) : '';
  const [bandInstrument, setBandInstrument] = useState(member.instrument || '');
  const [feeText, setFeeText] = useState(savedFee);
  const resetDetails = () => {
    setBandInstrument(member.instrument || '');
    setFeeText(savedFee);
  };
  useEffect(resetDetails, [member.id, member.instrument, savedFee]); // eslint-disable-line react-hooks/exhaustive-deps
  const fee = parseFeeInput(feeText);
  const detailsDirty = bandInstrument.trim() !== (member.instrument || '').trim() || feeText.trim() !== savedFee;
  // "Saved" only when the server wrote the row; a refusal (219) or a failure
  // stays next to the button, in words, with Try again.
  const details = useSaveAction(
    async () => {
      if (!onSaveBandDetails) return;
      await onSaveBandDetails({ instrument: bandInstrument.trim() || null, default_fee: fee.value });
    },
    { fallback: t('Not saved') },
  );
  const saveDetails = () => {
    if (!onSaveBandDetails || fee.invalid || details.saving) return Promise.resolve(false);
    return details.run();
  };
  // 219: refused for good (no longer an admin): the saved values show again, read-only.
  const refused = details.refused;
  useEffect(() => {
    if (refused) resetDetails();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the refusal comes
  }, [refused]);
  // Dec 20 feedback 213: a changed instrument or fee asks before it is lost,
  // whatever the way out (Back here, system Back, another member's row).
  const guard = useLeaveGuard({
    // While it saves, ways out wait for it (shared pieces, review 3: busy).
    dirty: !!onSaveBandDetails && detailsDirty,
    busy: details.saving,
    onSave: fee.invalid ? undefined : saveDetails,
    saveError: details.error,
    onDiscard: resetDetails,
  });

  const [stats, setStats] = useState<MemberStats | null | undefined>(undefined);
  const [closed, setClosed] = useState(0);
  // Owed and sent for the gigs of the years before: never cut by a year (F2).
  const [before, setBefore] = useState({ owed: 0, sent: 0 });
  const [next, setNext] = useState<MemberNextItem[] | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [myMoneyOpen, setMyMoneyOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setStats(undefined);
    if (!canSeeMoney) return;
    const today = toLocalDateString(new Date());
    void (async () => {
      const [{ data, error }, past] = await Promise.all([
        getMemberStats(bandId, `${year}-01-01`, `${year}-12-31`, today),
        getMemberStats(bandId, '2000-01-01', `${year - 1}-12-31`, today),
      ]);
      const mine = error || past.error ? null : data.find((s) => s.user_id === member.user_id) ?? null;
      const old = past.data.find((s) => s.user_id === member.user_id);
      // The stats count what an admin closed as paid; their statement says which. "Received" is never said without it.
      let shut = 0;
      if (!cancelled && mine && mine.paid > 0) {
        const st = await getMemberStatement(bandId, member.user_id, `${year}-01-01`, `${year}-12-31`);
        if (st.error) {
          if (!cancelled) setStats(null);
          return;
        }
        shut = statementTotals(st.data.filter((r) => r.date < today), today).closed;
      }
      if (cancelled) return;
      setClosed(shut);
      setBefore({ owed: old ? stillOwed(old) : 0, sent: old?.sent ?? 0 });
      setStats(mine);
    })().catch(() => !cancelled && setStats(null));
    return () => {
      cancelled = true;
    };
  }, [bandId, member.user_id, canSeeMoney, year]);

  useEffect(() => {
    let cancelled = false;
    setNext(null);
    (async () => {
      const { data: rows, error } = await supabase
        .from('event_members')
        .select('event_id, status, role')
        .eq('user_id', member.user_id);
      if (cancelled || error) return;
      const ids = (rows || []).map((r: { event_id: string }) => r.event_id);
      if (ids.length === 0) {
        setNext([]);
        return;
      }
      const { data: events } = await supabase
        .from('events')
        .select(`id, title, event_type, status, ${NIGHT_COLUMNS}`)
        .in('id', ids)
        .eq('band_id', bandId)
        .or(toCome())
        .order('event_date', { ascending: true })
        .limit(200);
      if (cancelled) return;
      const repeats = (events || []).filter((e: { is_recurring?: boolean | null }) => e.is_recurring);
      const nights = await listNightAnswers(repeats.map((e: { id: string }) => e.id), earliestOn(new Date()));
      if (cancelled) return;
      const starts = new Map(repeats.map((e: { id: string; start_time?: string | null }) => [e.id, e.start_time ?? null]));
      const theirs = (rows || []).map((r) => withNights({ [r.event_id]: [{ ...r, userId: member.user_id }] }, nights.data ?? [], (id) => starts.get(id))[r.event_id][0]);
      setNext(memberNext(theirs, events || [], { bandId, today: new Date() }));
    })();
    return () => {
      cancelled = true;
    };
  }, [bandId, member.user_id]);

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(value);
      window.setTimeout(() => setCopied((c) => (c === value ? null : c)), 2000);
    } catch {
      /* clipboard blocked: nothing to undo */
    }
  };

  const gigs = stats ? stats.gigs_played + stats.gigs_upcoming : 0;
  // 223: `paid` is only payouts that are closed; money sent and not confirmed, and what an admin closed, have their own line.
  const paid = Math.max(0, Math.round(((stats?.paid ?? 0) - closed) * 100) / 100);
  const sent = (stats?.sent ?? 0) + before.sent;
  const owed = (stats ? stillOwed(stats) : 0) + before.owed;
  const dayLabel = (day: string) =>
    dateName(new Date(`${day}T12:00:00`), { weekday: 'short', day: 'numeric', month: 'short' });
  const kindVar = (type: string, status: string) =>
    type === 'rehearsal' ? 'rehearsal' : type === 'personal' ? 'personal' : status === 'tentative' || status === 'pending' || status === 'quote' ? 'quote' : 'gig';

  const myMoney = (
    <button
      type="button"
      onClick={() => setMyMoneyOpen(true)}
      className="w-full min-h-[64px] flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-foreground/[0.04] active:bg-foreground/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <span className={ROW_TITLE}>{t('My money')}</span>
      <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />
    </button>
  );

  const face = member.profile?.avatar_url ? <img src={member.profile.avatar_url} alt="" className="w-full h-full object-cover" /> : initials;
  const facts = (
    <Facts className="bw-label-sm text-muted-foreground">
      {[instrument && (
        <span key="instrument" className="inline-flex items-center gap-2">
          <InstrumentIcon instrumentId={instrument} className="w-4 h-4 shrink-0" aria-hidden />
          {instrumentText(instrument)}
        </span>
      ), <span key="role">{roleLabel}</span>].filter(Boolean)}
    </Facts>
  );

  return createPortal(
    <motion.div
      {...paneMotion(beside)}
      {...besideList(beside)}
      {...waitsUnder(waits)}
      {...leftScroll('members', `person ${member.id}`)}
      className="bw-pane-detail bw-member-detail bw-fold-form fixed inset-0 z-[72] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden"
      style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
      role={beside ? 'region' : 'dialog'}
      aria-label={name}
    >
      {beside ? (
        <PaneHead
          title={name}
          facts={facts}
          leading={<span className="w-[60px] h-[60px] rounded-full bg-white text-black flex items-center justify-center overflow-hidden bw-h2" aria-hidden>{face}</span>}
        />
      ) : (
      /* Who. On the Duo in Laptop pose it holds the Display and the rest scrolls on the Deck: no row across the fold. */
      <div className="shrink-0 bg-background">
        <div className="w-full max-w-2xl mx-auto">
          <ScreenHeader pane onBack={() => guard.leave(onClose)} overline={t('Member')} title={null} />
        </div>
        <div className="px-4 pt-2 w-full max-w-2xl mx-auto">
          <div className="flex items-center gap-4 min-w-0">
            <span className="w-[76px] h-[76px] rounded-full bg-white text-black flex items-center justify-center overflow-hidden shrink-0 bw-h2" aria-hidden>
              {face}
            </span>
            <div className="flex flex-col gap-1 min-w-0">
              <h1 className="bw-display-lg uppercase [overflow-wrap:anywhere]">{name}</h1>
              {facts}
            </div>
          </div>
        </div>
      </div>
      )}

      <div className="flex flex-col gap-6 px-4 pt-6 w-full max-w-2xl mx-auto" style={{ paddingBottom: onMessage ? 24 : 'calc(var(--safe-bottom) + 32px)' }}>
        {/* Bio: their own words, for everyone in the band */}
        {bio && (
          <section className="flex flex-col gap-1" aria-label={t('Bio')}>
            <h2 className="bw-label-sm uppercase text-muted-foreground">{t('Bio')}</h2>
            <p className="bw-body-md whitespace-pre-line [overflow-wrap:anywhere]"><LinkedText text={bio} /></p>
          </section>
        )}

        {/* This year: admins for everyone, a member only for themselves */}
        {canSeeMoney && stats !== undefined && (
          stats === null ? (
            <p className="bw-body-sm text-muted-foreground">{t('Stats are not available right now.')}</p>
          ) : (
            <div className="flex flex-col rounded-[24px] overflow-hidden bg-card text-card-foreground divide-y divide-border">
              <section className="flex flex-col gap-3 p-4 min-w-0" aria-label={t('Gigs this year: {count}', { count: gigs })}>
                <span className="bw-label-sm text-muted-foreground">{t('Gigs this year')}</span>
                <span className="flex flex-wrap items-end gap-x-4 gap-y-2">
                  <DotText text={String(gigs)} size={56} air={2} label={String(gigs)} />
                  {gigs > 0 && (
                    <span className="flex flex-col gap-1 bw-label-md">
                      {stats.gigs_played > 0 && <span>{t('{count} played', { count: stats.gigs_played })}</span>}
                      {stats.gigs_upcoming > 0 && <span>{t('{count} coming up', { count: stats.gigs_upcoming })}</span>}
                    </span>
                  )}
                </span>
              </section>
              <section
                className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 px-4 py-3 min-w-0"
                aria-label={[
                  sent > 0
                    ? t('Received {year}: {amount}, {sent} not received yet, {owed} owed', { year, amount: money(paid, 'auto'), sent: money(sent, 'auto'), owed: money(owed, 'auto'), ...(!isSelf && { context: 'toPay' }) })
                    : t('Received {year}: {amount}, {owed} owed', { year, amount: money(paid, 'auto'), owed: money(owed, 'auto'), ...(!isSelf && { context: 'toPay' }) }),
                  closed > 0 ? t('{amount} closed by the admin', { amount: money(closed, 'auto') }) : null,
                ].filter(Boolean).join(', ')}
              >
                <span className="flex flex-col gap-1 min-w-0">
                  <span className="bw-label-sm text-muted-foreground">{t('Received · {year}', { year })}</span>
                  <span className={ROW_TITLE}>{money(paid, 'auto')}</span>
                </span>
                {(sent > 0 || owed > 0 || closed > 0) && (
                  <span className="flex flex-col gap-1 bw-label-sm sm:text-right">
                    {sent > 0 && <span data-testid="paid-tile-sent">{t('{amount} not received yet', { amount: money(sent, 'auto') })}</span>}
                    {/* An admin reads what the band still pays them; they read what still comes in. */}
                    {owed > 0 && <span>{t('{amount} owed', { amount: money(owed, 'auto'), ...(!isSelf && { context: 'toPay' }) })}</span>}
                    {closed > 0 && <span data-testid="paid-tile-closed" className="text-muted-foreground">{t('{amount} closed by the admin', { amount: money(closed, 'auto') })}</span>}
                  </span>
                )}
              </section>
            </div>
          )
        )}
        {isSelf && <div className="rounded-[24px] overflow-hidden bg-card text-card-foreground">{myMoney}</div>}

        {/* Next for … */}
        {next && next.length > 0 && (
          <section className="flex flex-col gap-3" aria-label={t('Next for {name}', { name: firstName })}>
            <h2 className="bw-h1 uppercase [overflow-wrap:anywhere]">{t('Next for {name}', { name: firstName })}</h2>
            <ul className="flex flex-col px-4 rounded-[24px] bg-card text-card-foreground divide-y divide-border">
              {next.map((e) => (
                <li key={e.eventId} className="flex items-center gap-3 py-3 min-w-0">
                  <span className="flex-1 min-w-0 flex flex-col gap-1">
                    <span className={ROW_TITLE}>{e.title || t('Event')}</span>
                    <span className="relative pl-4 bw-label-sm text-muted-foreground [overflow-wrap:anywhere]">
                      <span aria-hidden className="absolute left-0 top-[0.35em] w-2 h-2 rounded-full" style={{ backgroundColor: `var(--accent-${kindVar(e.eventType, e.eventStatus)})` }} />
                      {[dayLabel(e.day), clockLabel(e.start), e.part && e.part.toLowerCase() !== instrument.toLowerCase() ? e.part : null].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <LineupStatusTag status={e.answer} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* In the band: admins edit, a member sees their own default fee */}
        {onSaveBandDetails ? (
          <section className="flex flex-col gap-3" aria-label={t('In the band')}>
            <h2 className="bw-h1 uppercase [overflow-wrap:anywhere]">{t('In the band')}</h2>
            <form
              className="flex flex-col gap-3 p-4 rounded-[24px] bg-card text-card-foreground"
              onSubmit={(e) => {
                e.preventDefault();
                void saveDetails();
              }}
            >
              <PillField
                label={t('Instrument in this band')}
                value={bandInstrument}
                onChange={(e) => setBandInstrument(e.target.value)}
                readOnly={refused}
                maxLength={60}
                placeholder={instrumentText(member.profile?.instrument) || t('Bass, drums…')}
                hint={!member.instrument?.trim() && member.profile?.instrument?.trim() ? t('Empty: their profile instrument is shown.') : undefined}
              />
              <PillField
                label={t('Default fee')}
                value={feeText}
                onChange={(e) => setFeeText(e.target.value)}
                readOnly={refused}
                inputMode="decimal"
                placeholder={t('Optional')}
                hint={fee.invalid ? undefined : t('Used for new gigs. Only admins and {name} see it.', { name: firstName })}
                error={fee.invalid ? t('Use a number, like 150.') : null}
              />
              <SaveStatus save={details} />
              {!refused && (detailsDirty || details.saving) && (
                <PillButton type="submit" size="md" variant="dark" loading={details.saving} disabled={fee.invalid}>
                  {t('Save')}
                </PillButton>
              )}
            </form>
          </section>
        ) : (
          isSelf &&
          member.default_fee != null && (
            <p className="bw-body-md text-muted-foreground">
              {t('Your default fee in this band: {fee}', { fee: money(member.default_fee, 'auto') })}
            </p>
          )
        )}

        {/* Contacts */}
        {(email || phone) && (
          <section className="flex flex-col gap-3" aria-label={t('Contacts')}>
            <h2 className="bw-h1 uppercase [overflow-wrap:anywhere]">{t('Contacts')}</h2>
            <ul className="flex flex-col px-4 rounded-[24px] bg-card text-card-foreground divide-y divide-border">
              {[email && { v: email, icon: <Mail className="w-4 h-4" />, href: `mailto:${email}` }, phone && { v: phone, icon: <Phone className="w-4 h-4" />, href: `tel:${phone}` }]
                .filter(Boolean)
                .map((c) => {
                  const item = c as { v: string; icon: React.ReactNode; href: string };
                  return (
                    <li key={item.v} className="flex items-center gap-3 py-3 min-w-0">
                      <span className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center shrink-0" aria-hidden>
                        {item.icon}
                      </span>
                      <a href={item.href} className="flex-1 min-w-0 min-h-11 flex items-center gap-2 bw-body-md">
                        <span className="min-w-0 [overflow-wrap:anywhere]">{item.v}</span>
                        <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden />
                      </a>
                      <button
                        type="button"
                        onClick={() => void copy(item.v)}
                        aria-label={t('Copy {value}', { value: item.v })}
                        className="-mr-2 w-11 h-11 flex items-center justify-center shrink-0"
                      >
                        {copied === item.v ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      </button>
                    </li>
                  );
                })}
            </ul>
          </section>
        )}

        {/* Who may do what: rows, like on the Band page. */}
        {(onToggleRole || onHandOver) && (
          <HubGroup title={t('Access')}>
            {onToggleRole &&
              (member.role === 'admin' ? (
                <HubRow icon={<UserCog />} title={t('Make member')} ariaLabel={t('Make member')} line={t('Sees gigs, rehearsals and songs, and only their own fee')} onClick={onToggleRole} />
              ) : (
                <HubRow
                  icon={<Crown />}
                  title={t('Make admin')}
                  ariaLabel={t('Make admin')}
                  line={canBeAdmin ? t('Edits everything, sees clients and money') : adminLimit?.line}
                  onClick={canBeAdmin ? onToggleRole : adminLimit?.onOpen}
                />
              ))}
            {onHandOver && <HubRow icon={<Crown />} title={t('Make admin and step down')} onClick={onHandOver} />}
          </HubGroup>
        )}
        {onUnblock && <p className="bw-body-sm text-muted-foreground">{t('You blocked {name}. Their chat messages don’t reach you.', { name })}</p>}
        {(onReport || onBlock || onUnblock || onRemove || onLeave) && (
          <HubGroup title={t('More')}>
            {onReport && <HubRow icon={<Flag />} title={t('Report')} ariaLabel={t('Report {name}', { name })} onClick={onReport} />}
            {(onBlock || onUnblock) && (
              <HubRow
                icon={<Ban />}
                title={onUnblock ? t('Unblock') : t('Block')}
                ariaLabel={onUnblock ? t('Unblock {name}', { name }) : t('Block {name}', { name })}
                onClick={onUnblock ?? onBlock}
              />
            )}
            {onRemove && <HubRow icon={<Trash2 />} title={t('Remove from band')} onClick={onRemove} />}
            {onLeave && <HubRow icon={leaveDeletesBand ? <Trash2 /> : <LogOut />} title={leaveDeletesBand ? t('Delete band') : t('Leave band')} onClick={onLeave} />}
          </HubGroup>
        )}
      </div>
      {/* The one thing to do here, always in reach; what didn't work is said by it, whichever row it was (211). */}
      {(onMessage || actionError) && (
        <div className="bw-sticky-cta sticky bottom-0 mt-auto pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
          <div className="w-full max-w-2xl mx-auto px-4 flex flex-col gap-3">
            {actionError && <ActionError message={actionError.message} onRetry={actionError.onRetry} />}
            {onMessage && (
              // Beside the list, that page's own button is the lime one.
              <PillButton icon={<MessageCircle className="w-[18px] h-[18px]" />} onClick={onMessage}>
                {t('Message', { context: 'verb' })}
              </PillButton>
            )}
          </div>
        </div>
      )}
      {isSelf && viewerId && (
        <MyMoneySheet
          open={myMoneyOpen}
          onClose={() => setMyMoneyOpen(false)}
          bandId={bandId}
          bandName={bandName}
          userId={viewerId}
          name={name}
          today={toLocalDateString(new Date())}
          formatMoney={(n, cents) => moneyWithCents(n, getActiveSymbol(), intlLocale(), cents)}
        />
      )}
      {guard.sheet}
    </motion.div>,
    document.body,
  );
};
