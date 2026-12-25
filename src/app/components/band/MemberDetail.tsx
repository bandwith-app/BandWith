import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { Ban, Copy, Check, Crown, Flag, InstrumentIcon, LogOut, Mail, MessageCircle, Phone, Trash2, UserCog, Wallet } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { DotText, PillButton, PillField } from '@/app/components/bw';
import { ScreenHeader } from '@/app/components/bw/Screen';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { ActionError, SaveStatus } from '@/app/components/bw/SaveStatus';
import { useSaveAction } from '@/lib/saveAction';
import { LineupStatusTag } from '@/app/components/event/LineupSoFar';
import { supabase } from '@/lib/supabase';
import { getMemberStats } from '@/lib/services/memberStats';
import { stillOwed, type MemberStats } from '@/lib/memberStats';
import { memberNext, type MemberNextItem } from '@/lib/memberNext';
import { getActiveSymbol, money, moneyShort } from '@/lib/currency';
import { moneyWithCents } from '@/lib/gigExpenses';
import { MyMoneySheet } from '@/app/components/money/MyMoneySheet';
import { toLocalDateString } from '@/lib/dates';
import { personFirstName, personName } from '@/lib/personName';
import { useT, intlLocale } from '@/lib/i18n';
import type { BandMember } from '@/lib/services/bands';
import { clockLabel } from '@/lib/clock';
import { instrumentText } from '@/lib/instruments';
import { memberInstrument, parseFeeInput } from '@/lib/bandMembership';

/** Gigs drawn in the "Gigs this year" meter (Figma: 2 rows of 12). */
const METER = 24;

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
 */
export const MemberDetail: React.FC<{
  member: BandMember;
  bandId: string;
  bandName?: string | null;
  viewerId?: string;
  viewerIsAdmin: boolean;
  initials: string;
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
  /** Not on the viewer's own page: report this person, block or unblock them. */
  onReport?: () => void;
  onBlock?: () => void;
  onUnblock?: () => void;
  /**
   * Make admin / Message / a rule that said no, on this member (Dec 20
   * feedback 211): shown here, next to the buttons, until the user acts.
   */
  actionError?: { message: string; onRetry?: () => void } | null;
}> = ({ member, bandId, bandName, viewerId, viewerIsAdmin, initials, onClose, onMessage, onToggleRole, onRemove, onLeave, leaveDeletesBand, onHandOver, onSaveBandDetails, canBeAdmin, onReport, onBlock, onUnblock, actionError }) => {
  const t = useT();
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
  const [next, setNext] = useState<MemberNextItem[] | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [myMoneyOpen, setMyMoneyOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setStats(undefined);
    if (!canSeeMoney) return;
    const today = toLocalDateString(new Date());
    getMemberStats(bandId, `${year}-01-01`, `${year}-12-31`, today).then(({ data, error }) => {
      if (cancelled) return;
      setStats(error ? null : data.find((s) => s.user_id === member.user_id) ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [bandId, member.user_id, canSeeMoney, year]);

  useEffect(() => {
    let cancelled = false;
    setNext(null);
    (async () => {
      const today = toLocalDateString(new Date());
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
        .select('id, band_id, title, event_type, status, event_date, start_time')
        .in('id', ids)
        .eq('band_id', bandId)
        .gte('event_date', today)
        .order('event_date', { ascending: true })
        .limit(20);
      if (cancelled) return;
      setNext(memberNext(rows || [], events || [], { bandId, today }));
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
  // 223: `paid` is only payouts that are closed; money sent and not confirmed has its own line.
  const paid = stats?.paid ?? 0;
  const sent = stats?.sent ?? 0;
  const owed = stats ? stillOwed(stats) : 0;
  const dayLabel = (day: string) =>
    new Date(`${day}T12:00:00`).toLocaleDateString(intlLocale(), { weekday: 'short', day: 'numeric', month: 'short' });
  const kindVar = (type: string, status: string) =>
    type === 'rehearsal' ? 'rehearsal' : type === 'personal' ? 'personal' : status === 'tentative' || status === 'pending' || status === 'quote' ? 'quote' : 'gig';

  return createPortal(
    <motion.div
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
      className="bw-pane-detail bw-member-detail fixed inset-0 z-[72] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden"
      style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
      role="dialog"
      aria-label={name}
    >
      <ScreenHeader pane onBack={() => guard.leave(onClose)} overline={t('Member')} title={null} />

      <div className="flex flex-col gap-6 px-4 pt-2 w-full max-w-2xl mx-auto" style={{ paddingBottom: 'calc(var(--safe-bottom) + 32px)' }}>
        {/* Who */}
        <div className="flex items-center gap-4 min-w-0">
          <span className="w-[76px] h-[76px] rounded-full bg-white text-black flex items-center justify-center overflow-hidden shrink-0 bw-h2" aria-hidden>
            {member.profile?.avatar_url ? <img src={member.profile.avatar_url} alt="" className="w-full h-full object-cover" /> : initials}
          </span>
          <div className="flex flex-col gap-1 min-w-0">
            <h1 className="bw-display-lg uppercase [overflow-wrap:anywhere]">{name}</h1>
            <span className="flex items-center gap-2 min-w-0 bw-body-md text-muted-foreground">
              {instrument && <InstrumentIcon instrumentId={instrument} className="w-4 h-4 shrink-0" aria-hidden />}
              <span className="truncate">{[instrumentText(instrument), roleLabel].filter(Boolean).join(' · ')}</span>
            </span>
          </div>
        </div>

        {/* Bio: their own words, for everyone in the band */}
        {bio && (
          <section className="flex flex-col gap-1" aria-label={t('Bio')}>
            <h2 className="bw-label-sm uppercase text-muted-foreground">{t('Bio')}</h2>
            <p className="bw-body-md whitespace-pre-line [overflow-wrap:anywhere]">{bio}</p>
          </section>
        )}

        {/* This year: admins for everyone, a member only for themselves */}
        {canSeeMoney && stats !== undefined && (
          stats === null ? (
            <p className="bw-body-sm text-muted-foreground">{t('Stats are not available right now.')}</p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <section className="flex flex-col gap-3 p-4 rounded-[24px] bg-accent text-accent-foreground min-w-0" aria-label={t('Gigs this year: {count}', { count: gigs })}>
                <span className="bw-label-sm uppercase">{t('Gigs this year')}</span>
                <DotText text={String(gigs)} size={32} label={String(gigs)} />
                <span className="grid grid-cols-12 gap-1 w-full max-w-[180px]" aria-hidden>
                  {Array.from({ length: METER }).map((_, i) => (
                    <span
                      key={i}
                      className="aspect-square rounded-full"
                      style={{
                        backgroundColor:
                          i < Math.min(stats.gigs_played, METER)
                            ? 'currentColor'
                            : i < Math.min(gigs, METER)
                              ? 'color-mix(in srgb, currentColor 35%, transparent)'
                              : 'color-mix(in srgb, currentColor 12%, transparent)',
                      }}
                    />
                  ))}
                </span>
              </section>
              <section
                className="flex flex-col gap-3 p-4 rounded-[24px] bg-surface-inverse text-surface-inverse-foreground min-w-0"
                aria-label={
                  sent > 0
                    ? t('Paid {year}: {amount}, {sent} not confirmed, {owed} owed', { year, amount: money(paid, 'auto'), sent: money(sent, 'auto'), owed: money(owed, 'auto') })
                    : t('Paid {year}: {amount}, {owed} owed', { year, amount: money(paid, 'auto'), owed: money(owed, 'auto') })
                }
              >
                <span className="bw-label-sm uppercase">{t('Paid · {year}', { year })}</span>
                <DotText text={moneyShort(paid, 'K')} size={32} label={money(paid, 'auto')} />
                <span className="flex flex-col gap-1 min-w-0">
                  {sent > 0 && <span className="bw-label-xs break-words" data-testid="paid-tile-sent">{t('{amount} not confirmed', { amount: money(sent, 'auto') })}</span>}
                  <span className="bw-label-xs text-accent break-words">{t('{amount} · {owed} owed', { amount: money(paid, 'auto'), owed: money(owed, 'auto') })}</span>
                </span>
              </section>
            </div>
          )
        )}
        {isSelf && (
          <PillButton variant="outline" size="md" icon={<Wallet className="w-4 h-4" />} onClick={() => setMyMoneyOpen(true)}>
            {t('My money')}
          </PillButton>
        )}

        {/* Next for … */}
        {next && next.length > 0 && (
          <section className="flex flex-col gap-3" aria-label={t('Next for {name}', { name: firstName })}>
            <h2 className="bw-h1 uppercase">{t('Next for {name}', { name: firstName })}</h2>
            <ul className="flex flex-col px-4 rounded-[24px] bg-card text-card-foreground divide-y divide-border">
              {next.map((e) => (
                <li key={e.eventId} className="flex items-center gap-3 py-3 min-w-0">
                  <span
                    aria-hidden
                    className="w-2 self-stretch rounded-full shrink-0"
                    style={{ backgroundColor: `var(--accent-${kindVar(e.eventType, e.eventStatus)})` }}
                  />
                  <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                    <span className="bw-label-md truncate">{e.title || t('Event')}</span>
                    <span className="bw-label-xs uppercase text-muted-foreground truncate">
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
            <h2 className="bw-h1 uppercase">{t('In the band')}</h2>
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
                placeholder={member.profile?.instrument?.trim() || t('Bass, drums…')}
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
              {!refused && (
                <PillButton type="submit" size="md" variant="primary" loading={details.saving} disabled={!detailsDirty || fee.invalid}>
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
            <h2 className="bw-h1 uppercase">{t('Contacts')}</h2>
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
                      <a href={item.href} className="flex-1 min-w-0 truncate bw-body-md">
                        {item.v}
                      </a>
                      <button
                        type="button"
                        onClick={() => void copy(item.v)}
                        aria-label={t('Copy {value}', { value: item.v })}
                        className="-m-2 p-2 shrink-0 text-muted-foreground"
                      >
                        {copied === item.v ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      </button>
                    </li>
                  );
                })}
            </ul>
          </section>
        )}

        {/* Actions: what did not work stays here, by its button (211). */}
        {actionError && <ActionError message={actionError.message} onRetry={actionError.onRetry} />}
        {(onMessage || onToggleRole) && (
          <div className={cn('grid gap-2', onMessage && onToggleRole ? 'grid-cols-2' : 'grid-cols-1')}>
            {onMessage && (
              <PillButton variant="dark" icon={<MessageCircle className="w-[18px] h-[18px]" />} onClick={onMessage}>
                {t('Message')}
              </PillButton>
            )}
            {onToggleRole &&
              (member.role === 'admin' ? (
                <PillButton variant="outline" icon={<UserCog className="w-[18px] h-[18px]" />} onClick={onToggleRole}>
                  {t('Make member')}
                </PillButton>
              ) : (
                <PillButton variant="outline" icon={<Crown className="w-[18px] h-[18px]" />} disabled={!canBeAdmin} onClick={onToggleRole}>
                  {t('Make admin')}
                </PillButton>
              ))}
          </div>
        )}
        {onHandOver && (
          <PillButton variant="outline" size="sm" icon={<Crown className="w-4 h-4" />} onClick={onHandOver}>
            {t('Make admin and step down')}
          </PillButton>
        )}
        {onRemove && (
          <PillButton variant="danger" size="sm" icon={<Trash2 className="w-4 h-4" />} onClick={onRemove}>
            {t('Remove from band')}
          </PillButton>
        )}
        {onUnblock && <p className="bw-body-sm text-muted-foreground">{t('You blocked {name}. Their chat messages don’t reach you.', { name })}</p>}
        {(onReport || onBlock || onUnblock) && (
          <div className="grid grid-cols-2 gap-2">
            {onReport && (
              <PillButton variant="outline" size="sm" className="min-h-11" icon={<Flag className="w-4 h-4" />} aria-label={t('Report {name}', { name })} onClick={onReport}>
                {t('Report')}
              </PillButton>
            )}
            {(onBlock || onUnblock) && (
              <PillButton
                variant="outline"
                size="sm"
                className="min-h-11"
                icon={<Ban className="w-4 h-4" />}
                aria-label={onUnblock ? t('Unblock {name}', { name }) : t('Block {name}', { name })}
                onClick={onUnblock ?? onBlock}
              >
                {onUnblock ? t('Unblock') : t('Block')}
              </PillButton>
            )}
          </div>
        )}
        {onLeave && (
          <PillButton variant="danger" size="sm" icon={leaveDeletesBand ? <Trash2 className="w-4 h-4" /> : <LogOut className="w-4 h-4" />} onClick={onLeave}>
            {leaveDeletesBand ? t('Delete band') : t('Leave band')}
          </PillButton>
        )}
      </div>
      {isSelf && viewerId && (
        <MyMoneySheet
          open={myMoneyOpen}
          onClose={() => setMyMoneyOpen(false)}
          bandId={bandId}
          bandName={bandName}
          userId={viewerId}
          name={name}
          today={toLocalDateString(new Date())}
          formatMoney={(n) => moneyWithCents(n, getActiveSymbol(), intlLocale())}
        />
      )}
      {guard.sheet}
    </motion.div>,
    document.body,
  );
};
