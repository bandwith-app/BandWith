import React from 'react';
import { StatusDot } from '@/app/components/bw/StatusDot';
import { Capacitor } from '@capacitor/core';
import { Bell, InstrumentIcon, Loader2, Mail, MessageCircle, MessageSquare, Plus } from '@/app/components/icons';
import { BwSheet, Tag } from '@/app/components/bw/Screen';
import { PillButton, PillField } from '@/app/components/bw/Form';
import { openExternal } from '@/lib/nativeFiles';
import { whatsappUrl } from '@/lib/whatsapp';
import {
  cancelDeputyRequest,
  emailedRequests,
  oldOffEmails,
  deputiesUnavailable,
  deputyRecapText,
  deputyReplyUrl,
  deputyRequestsUnavailable,
  deputyRequestText,
  deputyUpdateText,
  deputyWithdrawnText,
  emailUrl,
  latestRequestByDeputy,
  listDeputies,
  listDeputyRequests,
  moveDeputyRequest,
  getEventCurrency,
  getDeputyRequestCurrency,
  openDeputyRequest,
  pingDeputyRequest,
  playsPart,
  rankDeputies,
  smsUrl,
  type Deputy,
  type DeputyRequest,
  type OldOffEmails,
  type DeputyRequestStatus,
} from '@/lib/services/deputies';
import { subRehearsalsOfGigs } from '@/lib/services/rehearsalSubs';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { EmptyState, SkeletonRows } from '@/app/components/ui/EmptyState';
import { intlLocale, useT } from '@/lib/i18n';
import { instrumentText } from '@/lib/instruments';
import { amountField } from '@/lib/amount';
import { currencySymbol, getActiveCurrency, getActiveSymbol } from '@/lib/currency';
import { moneyWithCents } from '@/lib/gigExpenses';
import { PERSON_NAME } from '@/app/components/home/HomeLabel';
import { NewSubSheet } from './NewSubSheet';
import { TellSubButtons } from './TellSubButtons';

export interface DeputyRequestContext {
  bandId: string;
  bandName: string;
  eventId: string;
  eventTitle: string;
  dateLabel: string;
  timeLabel?: string | null;
  loadInLabel?: string | null;
  venue?: string | null;
  /** Venue with the street address: only in the recap and updates (after a yes). */
  venueFull?: string | null;
  /** A rehearsal, not a gig: what the subs are told says so. */
  rehearsal?: boolean;
  /** 291: the whole series of that rehearsal is deleted, not one date. */
  series?: boolean;
}

type Mode = 'request' | 'recap' | 'update';

/** What the deputy said, in the admin's words. */
export const DEPUTY_STATUS_LABEL: Record<DeputyRequestStatus, string> = {
  pending: 'Asked · no answer yet',
  // As drawn for case 197: a yes reads "Accepted", then the fee agreed.
  available: 'Accepted',
  maybe: 'Will confirm later',
  unavailable: "Can't make it",
  cancelled: 'Request canceled',
};

/** The admin's label for a request: "Covered by another sub" when the first yes went to someone else (253). */
export function deputyStatusLabel(r: Pick<DeputyRequest, 'status' | 'closed_reason'>): string {
  return r.status === 'cancelled' && r.closed_reason === 'covered' ? 'Covered by another sub' : DEPUTY_STATUS_LABEL[r.status];
}

/** Which message fits: a request, the recap after a yes, or an update after a change. */
export function deputyMessageMode(r: DeputyRequest | undefined): Mode {
  if (!r || r.status === 'cancelled') return 'request';
  if ((r.status === 'available' || r.status === 'maybe') && r.changes && r.changes.length > 0) return 'update';
  if (r.status === 'available') return 'recap';
  return 'request';
}

/**
 * "Find a sub" for a member who declined a gig: the band's deputies, the
 * same instrument first, each with WhatsApp / SMS / Email. The message
 * carries a reply link (/deputy.html, migration 084) where the deputy
 * answers without an account; the admins get a push. Each deputy shows
 * their answer; after a yes the buttons send a recap, and after the gig
 * changes they send the update. Sent by the admin from their own phone.
 */
export const AskDeputySheet: React.FC<{
  open: boolean;
  onClose: () => void;
  ctx: DeputyRequestContext;
  /** The member being replaced. */
  member: { userId?: string | null; name: string; role?: string | null; fee?: number | null } | null;
  /** Overrides how money is written (otherwise with cents, in the request's currency). */
  formatFee?: (n: number) => string;
  /** After a request is created or cancelled. */
  onRequestsChange?: () => void;
}> = ({ open, onClose, ctx, member, formatFee, onRequestsChange }) => {
  const t = useT();
  // Re-audit #2 (final audit 12-18): a fee is written in its request's currency, the
  // gig's (what 178 stores), not the band's today. Round 3: shown beside the field
  // and the usual fees, and never guessed: until it is read (undefined) or when it
  // couldn't be ('failed') no fee amount is shown and nothing is sent.
  const [gigCurrency, setGigCurrency] = React.useState<string | null | undefined | 'failed'>(undefined);
  const knownCurrency = gigCurrency !== undefined && gigCurrency !== 'failed';
  const shownCode = knownCurrency ? (gigCurrency || getActiveCurrency()) : null;
  const money = (n: number, currency?: string | null) =>
    formatFee ? formatFee(n) : moneyWithCents(n, currency ? currencySymbol(currency) : getActiveSymbol(), intlLocale());
  // Simulator gate 12-18 #3: a sub's usual fee is saved with no currency: shown as
  // the number it is, never with a symbol guessed from the gig or the band.
  const usualFee = (n: number) => n.toLocaleString(intlLocale(), { maximumFractionDigits: 2 });
  const [deputies, setDeputies] = React.useState<Deputy[] | null>(null);
  const [unavailable, setUnavailable] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [tries, setTries] = React.useState(0);
  const [adding, setAdding] = React.useState(false);
  const [requests, setRequests] = React.useState<DeputyRequest[]>([]);
  // Case 197: until the answers are read, nobody looks "not asked" and nothing
  // can be sent (a yes at $300 was asked again at the usual fee). A read that
  // failed says so, with Try again; reloads keep what is on screen.
  const [answers, setAnswers] = React.useState<'loading' | 'ok' | 'failed'>('loading');
  // Case 195: a booked sub is cancelled only after the admin confirms; one with
  // no account and only a phone is then written to by the admin.
  const [confirmCancel, setConfirmCancel] = React.useState<DeputyRequest | null>(null);
  const [tellAfter, setTellAfter] = React.useState<{ deputy: Deputy; text: string } | null>(null);
  // Case 196: a move that failed leaves the first request; Try again moves it again.
  const [moveFailed, setMoveFailed] = React.useState<string | null>(null);
  // Without migration 084 the messages go out without a link, as before.
  const [noLinks, setNoLinks] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState<string | null>(null);
  // "Ask in the app": what happened, per deputy.
  const [sentInApp, setSentInApp] = React.useState<Record<string, 'sent' | 'throttled' | 'closed'>>({});
  // The fee offered for this gig (audit 12-15 D-14): the admin's choice, empty =
  // each sub's usual fee. Never the replaced member's own fee (members see only theirs).
  const [feeText, setFeeText] = React.useState('');
  // Read as people write amounts ("1,200", "1.250,00"); only an empty field means
  // the usual fee, and text that is not an amount sends nothing (final audit #3).
  const fee = React.useMemo(() => amountField(feeText), [feeText]);
  const feeFor = (d: Deputy) => (fee.empty ? (d.default_fee && d.default_fee > 0 ? d.default_fee : null) : fee.value);
  const feeInvalid = () => {
    if (!fee.invalid) return false;
    setError(t('Use a number, like 150.'));
    return true;
  };

  const loadRequests = React.useCallback(async () => {
    const { data, error: e } = await listDeputyRequests(ctx.eventId);
    if (deputyRequestsUnavailable(e)) {
      setNoLinks(true);
      setAnswers('ok');
    } else if (!e) {
      setRequests(data);
      setAnswers('ok');
    } else {
      // A reload that fails keeps the answers already on screen.
      setAnswers((a) => (a === 'ok' ? a : 'failed'));
    }
  }, [ctx.eventId]);

  /** After a sub is added here: the list again, with what is on screen meanwhile. */
  const readSubs = async () => {
    const { data, error: e } = await listDeputies(ctx.bandId);
    if (e) setTries((n) => n + 1);
    else setDeputies(data);
  };
  React.useEffect(() => {
    if (!open) return;
    let alive = true;
    setAdding(false);
    setDeputies(null);
    setFailed(false);
    setError(null);
    setRequests([]);
    setAnswers('loading');
    setConfirmCancel(null);
    setTellAfter(null);
    setMoveFailed(null);
    void listDeputies(ctx.bandId).then(({ data, error: e }) => {
      if (!alive) return;
      if (deputiesUnavailable(e)) setUnavailable(true);
      else if (e) setFailed(true);
      setDeputies(e ? [] : data);
    });
    void loadRequests();
    setGigCurrency(undefined);
    void getEventCurrency(ctx.eventId).then(({ data: c, error: ce }) => {
      if (alive) setGigCurrency(ce ? 'failed' : c);
    });
    // Back from WhatsApp / Mail: the deputy may have answered meanwhile.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void loadRequests();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [open, ctx.bandId, ctx.eventId, loadRequests, tries]);

  const ranked = React.useMemo(() => rankDeputies(deputies || [], member?.role), [deputies, member?.role]);
  const plays = ranked.length > 0 && playsPart(ranked[0], member?.role);
  const latest = React.useMemo(() => latestRequestByDeputy(requests), [requests]);
  const role = member?.role && !/^member$/i.test(member.role) ? member.role : null;
  // Final total audit #10: a live request for another musician's spot on this gig is
  // never reused here (its yes books that spot); the admin moves it here on purpose.
  const forOtherSpot = (r: DeputyRequest | undefined): boolean =>
    !!r && r.status !== 'cancelled' && !!member?.userId && !!r.replaces_user_id && r.replaces_user_id !== member.userId;

  const send = async (d: Deputy, via: 'whatsapp' | 'sms' | 'email') => {
    if (busy || answers !== 'ok') return;
    setError(null);
    const req = latest[d.id];
    if (forOtherSpot(req)) return;
    const mode = deputyMessageMode(req);
    // A new request (none yet, or the last one cancelled) goes out with its own fee and part,
    // never the cancelled one's (final audit #4); a live request keeps what it was sent with.
    const fresh = !req || req.status === 'cancelled';
    if (fresh && feeInvalid()) return;
    // Round 3: the gig's currency, read again if it wasn't; never guessed.
    let currency: string | null;
    if (gigCurrency !== undefined && gigCurrency !== 'failed') currency = gigCurrency;
    else {
      setBusy(d.id);
      const { data: c, error: ce } = await getEventCurrency(ctx.eventId);
      setBusy(null);
      if (ce) {
        setGigCurrency('failed');
        setError(t('Couldn’t read this gig’s currency, so nothing was sent. Check your connection and try again.'));
        return;
      }
      currency = c;
      setGigCurrency(c);
    }
    const feeNumber = feeFor(d);
    // A browser blocks pop-ups opened after an await: open the tab now.
    const popup = !Capacitor.isNativePlatform() && via === 'whatsapp' ? window.open('', '_blank') : null;
    let token = req && req.status !== 'cancelled' ? req.token : null;
    if (!token && !noLinks) {
      setBusy(d.id);
      const { data, error: e } = await openDeputyRequest({
        eventId: ctx.eventId,
        deputyId: d.id,
        replacesUserId: member?.userId ?? null,
        role,
        fee: feeNumber ?? null,
      });
      setBusy(null);
      if (e && !deputyRequestsUnavailable(e)) {
        popup?.close();
        setError(t('Could not create the request. Try again.'));
        return;
      }
      if (deputyRequestsUnavailable(e)) setNoLinks(true);
      token = data?.token ?? null;
      // Round 3: the message says the currency the new request stored (178), read back;
      // unreadable, the gig's read above is what the server stored with it.
      if (data?.id) {
        const stored = await getDeputyRequestCurrency(data.id);
        if (!stored.error && stored.data) currency = stored.data;
      }
    }
    const gig = {
      deputyName: d.name,
      bandName: ctx.bandName,
      eventTitle: ctx.eventTitle,
      dateLabel: ctx.dateLabel,
      timeLabel: ctx.timeLabel,
      loadInLabel: ctx.loadInLabel,
      venue: mode === 'request' ? ctx.venue : ctx.venueFull || ctx.venue,
      role: fresh ? role : (req.role ?? role),
      // Re-audit #2: a request already out says what it stores (no fee stored: no fee line), never the fee typed now.
      fee: fresh
        ? feeNumber != null ? money(feeNumber, currency) : null
        : req.fee_offered != null ? money(req.fee_offered, req.currency || currency) : null,
      link: token ? deputyReplyUrl(token) : null,
    };
    const text = mode === 'recap' ? deputyRecapText(gig) : mode === 'update' ? deputyUpdateText(gig) : deputyRequestText(gig);
    const subject =
      mode === 'recap'
        ? t("{band}: you're confirmed for {event}", { band: ctx.bandName, event: ctx.eventTitle })
        : mode === 'update'
          ? t('{band}: {event} has changed', { band: ctx.bandName, event: ctx.eventTitle })
          : t('{band}: sub for {event}', { band: ctx.bandName, event: ctx.eventTitle });
    const url =
      via === 'whatsapp'
        ? whatsappUrl(d.phone, text, d.band_id)
        : via === 'sms'
          ? smsUrl(d.phone || '', text)
          : emailUrl(d.email || '', subject, text);
    if (popup) popup.location.href = url;
    else void openExternal(url);
    if (!req || req.status === 'cancelled') {
      void loadRequests();
      onRequestsChange?.();
    }
  };

  /** A deputy with the app (086): the request, recap or update arrives as a push. */
  const askInApp = async (d: Deputy) => {
    if (busy || answers !== 'ok') return;
    setError(null);
    const req = latest[d.id];
    if (forOtherSpot(req)) return;
    if ((!req || req.status === 'cancelled') && feeInvalid()) return;
    setBusy(d.id);
    type Outcome = 'sent' | 'throttled' | 'closed' | 'not_linked';
    const outcome: Outcome | null = await (async () => {
      if (!req || req.status === 'cancelled') {
        // A new request pushes a linked deputy by itself (bw_deputy_request_open).
        const { error: e } = await openDeputyRequest({
          eventId: ctx.eventId,
          deputyId: d.id,
          replacesUserId: member?.userId ?? null,
          role,
          fee: feeFor(d),
        });
        return e ? null : 'sent';
      }
      const { data, error: e } = await pingDeputyRequest(req.id);
      return e ? null : ((data as Outcome | null) ?? 'sent');
    })();
    setBusy(null);
    if (!outcome) {
      setError(t('Could not create the request. Try again.'));
      return;
    }
    if (outcome === 'not_linked') {
      setError(t('{name} is no longer on BandWith: send the request by message.', { name: d.name }));
    } else {
      setSentInApp((m) => ({ ...m, [d.id]: outcome }));
    }
    await loadRequests();
    onRequestsChange?.();
  };

  /**
   * Moves a sub's request (not yet a yes) from another musician's spot to this one.
   * Case 196: one server call (292) withdraws the old request and opens a fresh one
   * for this spot (its own fee and part, nothing of the other one carried over) in
   * one transaction: when it fails, the first request is still there as it was.
   */
  const moveHere = async (d: Deputy) => {
    if (busy || answers !== 'ok' || !member?.userId) return;
    const req = latest[d.id];
    if (!forOtherSpot(req) || req.status === 'available') return;
    setError(null);
    setMoveFailed(null);
    if (feeInvalid()) return;
    setBusy(d.id);
    const { error: e } = await moveDeputyRequest({ requestId: req.id, replacesUserId: member.userId, role, fee: feeFor(d) });
    setBusy(null);
    if (e) setMoveFailed(d.id);
    await loadRequests();
    if (!e) onRequestsChange?.();
  };

  /** Withdrawn: the sub's older "off" emails, read just before. False: it did not go. */
  const doCancel = async (r: DeputyRequest): Promise<{ oldOff: OldOffEmails; rehearsals: boolean } | false> => {
    setBusy(r.deputy_id);
    const d = (deputies || []).find((x) => x.id === r.deputy_id);
    const oldOff = d?.email && !d.user_id ? await oldOffEmails([r.id]) : new Map();
    // The gig's rehearsals go with their last request on it: read while still open.
    const last = !requests.some((x) => x.id !== r.id && x.deputy_id === r.deputy_id && ['pending', 'maybe', 'available'].includes(x.status));
    const rehearsals = !!d && !d.user_id && last && (await subRehearsalsOfGigs(d.id, [ctx.eventId])).size > 0;
    const { error: e } = await cancelDeputyRequest(r.id);
    setBusy(null);
    if (e) setError(t('Could not cancel the request. Try again.'));
    await loadRequests();
    onRequestsChange?.();
    return e ? false : { oldOff, rehearsals };
  };

  /** Case 195: a booked sub (or "will confirm later", L3) asks first; a request not answered yet goes in one tap. */
  const cancel = async (r: DeputyRequest) => {
    if (busy) return;
    setError(null);
    setTellAfter(null);
    if (r.status === 'available' || r.status === 'maybe') {
      setConfirmCancel(r);
      return;
    }
    // M3: an asked sub (a moved one is asked again) is told too, unless ours went.
    const gone = await doCancel(r);
    if (gone) await offerMessage(r, gone);
  };

  /** A request withdrawn for a sub with no account whom we did not email: the message is ready. */
  const offerMessage = async (r: DeputyRequest, { oldOff, rehearsals }: { oldOff: OldOffEmails; rehearsals: boolean }) => {
    const d = (deputies || []).find((x) => x.id === r.deputy_id);
    if (!d || d.user_id || !(d.email || d.phone)) return;
    // With an email, ask the server whether ours goes to them.
    if (d.email && (await emailedRequests([r.id], oldOff)).has(r.id)) return;
    setTellAfter({
      deputy: d,
      text: deputyWithdrawnText({ deputyName: d.name, bandName: ctx.bandName, gigs: [{ title: ctx.eventTitle, dateLabel: ctx.dateLabel, rehearsals }] }),
    });
  };

  const confirmedCancel = async () => {
    const r = confirmCancel;
    if (!r) return;
    const gone = await doCancel(r);
    if (gone) await offerMessage(r, gone);
    setConfirmCancel(null);
  };
  const cancelling = confirmCancel ? (deputies || []).find((x) => x.id === confirmCancel.deputy_id) ?? null : null;
  const cancellingName = cancelling?.name || confirmCancel?.deputy_name || t('This sub');
  const cancelNote = !cancelling
    ? t('The spot opens again.')
    : cancelling.user_id && !noLinks
      ? t('We tell {name} in the app, and the spot opens again.', { name: cancellingName })
      : cancelling.email
        ? t('{name} has no account: after canceling, you’ll see whether we emailed them. The spot opens again.', { name: cancellingName })
        : t('{name} has no account: tell them yourself.', { name: cancellingName });
  const writeAfter = !!cancelling && !(cancelling.user_id && !noLinks) && !cancelling.email && !!cancelling.phone;

  /**
   * The sub's link, for a message on any other app: nothing has to be sent first.
   * Not asked yet: the request is made as Send does, and its link is copied.
   */
  const copyLink = async (d: Deputy) => {
    if (busy || answers !== 'ok') return;
    setError(null);
    const req = latest[d.id];
    if (forOtherSpot(req)) return;
    const asked = req && req.status !== 'cancelled' ? req : null;
    if (!asked && feeInvalid()) return;
    let made = !!asked;
    const link = (async () => {
      if (asked) return deputyReplyUrl(asked.token);
      setBusy(d.id);
      const { data, error: e } = await openDeputyRequest({ eventId: ctx.eventId, deputyId: d.id, replacesUserId: member?.userId ?? null, role, fee: feeFor(d) });
      setBusy(null);
      if (e || !data?.token) throw e ?? new Error('no token');
      made = true;
      return deputyReplyUrl(data.token);
    })();
    try {
      // Safari only copies within the tap: it takes the text as a promise.
      if (!asked && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'text/plain': link.then((v) => new Blob([v], { type: 'text/plain' })) })]);
      } else await navigator.clipboard.writeText(await link);
      setCopied(d.id);
      window.setTimeout(() => setCopied((c) => (c === d.id ? null : c)), 2000);
    } catch {
      await link.catch(() => {});
      setError(made ? t('Could not copy the link.') : t('Could not create the request. Try again.'));
    }
    if (!asked && made) {
      await loadRequests();
      onRequestsChange?.();
    }
  };

  const sendLabel: Record<Mode, string> = {
    request: t('Send request'),
    recap: t('Send recap'),
    update: t('Send update'),
  };
  const inAppLabel: Record<Mode, string> = {
    request: t('Ask in the app'),
    recap: t('Recap in the app'),
    update: t('Update in the app'),
  };
  const inAppDone: Record<'sent' | 'throttled' | 'closed', string> = {
    sent: t('Sent in the app: they get a notification.'),
    throttled: t('Already sent a moment ago.'),
    closed: t('This request is closed.'),
  };

  return (
    <BwSheet
      tone="light"
      open={open}
      onClose={onClose}
      overline={member ? `${t('Replacing {name}', { name: member.name })}${role ? ` · ${instrumentText(role)}` : ''}` : ctx.eventTitle}
      title={t('Find a sub')}
      zIndex={120}
    >
      <div className="@container flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <p className="bw-body-md text-foreground">{`${ctx.eventTitle} · ${ctx.dateLabel}`}</p>
          <p className="bw-body-sm text-muted-foreground">{t('The first sub to say yes gets the gig: the others read "Already covered".')}</p>
        </div>
        {ranked.length > 0 && (
          <PillField
            label={t('Fee offered')}
            inputMode="decimal"
            autoComplete="off"
            value={feeText}
            onChange={(e) => setFeeText(e.target.value)}
            placeholder={t("Each sub's usual fee")}
            hint={t('Sent with new requests. Empty: each sub gets their usual fee.')}
            trailing={
              shownCode ? (
                <span data-testid="deputy-fee-currency" className="bw-label-sm text-muted-foreground">{`${currencySymbol(shownCode)} ${shownCode}`}</span>
              ) : undefined
            }
          />
        )}
        {error && (
          <p role="alert" className="bw-body-sm text-destructive">
            {error}
          </p>
        )}
        {deputies && deputies.length > 0 && answers === 'loading' && (
          <p role="status" className="bw-body-sm text-muted-foreground flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />
            {t('Checking their answers…')}
          </p>
        )}
        {deputies && deputies.length > 0 && answers === 'failed' && (
          <LoadFailed compact message={t('Couldn’t load the subs’ answers, so nothing can be sent yet.')} onRetry={() => void loadRequests()} />
        )}
        {tellAfter && (
          <div className="rounded-[16px] bg-card p-3 flex flex-col gap-2">
            <p className="bw-body-sm text-foreground">{t('Booking canceled. {name} doesn’t know yet: send them a message.', { name: tellAfter.deputy.name })}</p>
            <TellSubButtons
              name={tellAfter.deputy.name}
              phone={tellAfter.deputy.phone}
              bandId={tellAfter.deputy.band_id}
              email={tellAfter.deputy.email}
              subject={t('{band}: {event}', { band: ctx.bandName, event: ctx.eventTitle })}
              text={tellAfter.text}
            />
          </div>
        )}
        {deputies == null ? (
          <SkeletonRows look="plain" lead="circle" count={3} />
        ) : unavailable ? (
          <p className="bw-body-sm text-muted-foreground py-4">{t('The subs list will be available as soon as the server is updated.')}</p>
        ) : failed ? (
          <LoadFailed message={t('Could not load the subs.')} onRetry={() => setTries((n) => n + 1)} />
        ) : ranked.length === 0 ? (
          <EmptyState actions={[{ label: t('Add a sub'), icon: <Plus className="w-4 h-4" />, onClick: () => setAdding(true) }]}>
            {t('No subs yet. Add the players you trust for each instrument.')}
          </EmptyState>
        ) : (
          <>
          {/* The right instrument is first; when nobody has it, that is said (B6). */}
          {role && !plays && <p className="bw-body-md text-foreground">{t('No sub for {instrument} yet.', { instrument: instrumentText(role) })}</p>}
          <ul className="grid grid-cols-1 @min-[600px]:grid-cols-2 gap-2" aria-label={t('Subs')}>
            {ranked.map((d) => {
              const req = latest[d.id];
              const mode = deputyMessageMode(req);
              const active = !!req && req.status !== 'cancelled';
              const otherSpot = forOtherSpot(req);
              // Case 197: no buttons until the answers are in (a yes looked "not asked").
              const ready = answers === 'ok';
              return (
                <li key={d.id} className="rounded-[16px] bg-card p-3 flex flex-col gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                      <span className="flex items-center gap-2 min-w-0">
                        <span className={PERSON_NAME}>{d.name}</span>
                        {d.user_id && !noLinks && <Tag variant="accent" className="shrink-0">{t('On BandWith')}</Tag>}
                      </span>
                      <span className="flex items-center gap-1.5 min-w-0 bw-body-sm text-muted-foreground">
                        {d.instrument?.trim() && <InstrumentIcon instrumentId={d.instrument} className="w-3.5 h-3.5 shrink-0" aria-hidden />}
                        <span className="truncate">
                          {[instrumentText(d.instrument), d.default_fee ? t('usual fee {fee}', { fee: usualFee(d.default_fee) }) : null, d.notes].filter(Boolean).join(' · ') || t('Sub')}
                        </span>
                      </span>
                    </span>
                    {busy === d.id && <Loader2 className="w-4 h-4 animate-spin shrink-0 mt-1" />}
                  </div>
                  {req && (
                    <div className="flex flex-col gap-1" role="status">
                      <span className="flex items-center gap-2 bw-label-sm">
                        <StatusDot tone={req.status === 'available' ? 'yes' : req.status === 'unavailable' ? 'no' : req.status === 'cancelled' ? 'off' : 'wait'} />
                        {t(deputyStatusLabel(req), { context: 'member' })}
                      </span>
                      {req.status === 'available' && req.fee_offered != null && (
                        <span className="bw-body-sm text-foreground">{t('{fee} agreed', { fee: money(req.fee_offered, req.currency) })}</span>
                      )}
                      {req.reply_note && <span className="bw-body-sm text-muted-foreground">“{req.reply_note}”</span>}
                      {otherSpot && (
                        <span className="bw-body-sm text-foreground">{t('Asked for another musician’s spot on this gig.')}</span>
                      )}
                      {otherSpot && req.status === 'available' && (
                        <span className="bw-body-sm text-foreground">{t('They said yes to that spot. Cancel that request first to ask them for this one.')}</span>
                      )}
                      {otherSpot && req.status !== 'available' && moveFailed !== d.id && (
                        <PillButton size="sm" variant="primary" fullWidth={false} className="self-start mt-1" disabled={!!busy || !ready} onClick={() => void moveHere(d)}>
                          {t('Ask for this spot instead')}
                        </PillButton>
                      )}
                      {otherSpot && req.status !== 'available' && moveFailed === d.id && (
                        <div role="alert" className="flex flex-col gap-2 items-start mt-1">
                          <span className="bw-body-sm text-destructive">{t('Not moved. {name} keeps the first spot.', { name: d.name })}</span>
                          <PillButton size="sm" variant="outline" fullWidth={false} disabled={!!busy} onClick={() => void moveHere(d)}>
                            {t('Try again')}
                          </PillButton>
                        </div>
                      )}
                      {!otherSpot && mode === 'update' && (
                        <span className="bw-body-sm text-foreground">{t('The gig changed after their answer: send them the update.')}</span>
                      )}
                    </div>
                  )}
                  {ready && !otherSpot && d.user_id && !noLinks && (
                    <div className="flex flex-col gap-1.5">
                      {/* Asked already: the answer is theirs to give, asking once more is not what to do. */}
                      <PillButton size="sm" variant={active && mode === 'request' ? 'outline' : 'primary'} fullWidth={false} className="self-start" disabled={!!busy} icon={<Bell className="w-4 h-4" />} onClick={() => void askInApp(d)}>
                        {inAppLabel[mode]}
                      </PillButton>
                      {sentInApp[d.id] && (
                        <span className="bw-body-sm text-muted-foreground" role="status">
                          {inAppDone[sentInApp[d.id]]}
                        </span>
                      )}
                    </div>
                  )}
                  {otherSpot || !ready ? null : d.phone || d.email ? (
                    <div className="flex flex-col gap-2">
                      {(req || (d.user_id && !noLinks)) && (
                        <span className="bw-label-xs text-muted-foreground uppercase">
                          {d.user_id && !noLinks ? t('Or by message') : sendLabel[mode]}
                        </span>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {d.phone && (
                          <PillButton size="sm" variant={d.user_id && !noLinks ? 'outline' : 'primary'} fullWidth={false} disabled={!!busy} icon={<MessageCircle className="w-4 h-4" />} onClick={() => void send(d, 'whatsapp')}>
                            WhatsApp
                          </PillButton>
                        )}
                        {d.phone && (
                          <PillButton size="sm" variant="outline" fullWidth={false} disabled={!!busy} icon={<MessageSquare className="w-4 h-4" />} onClick={() => void send(d, 'sms')}>
                            SMS
                          </PillButton>
                        )}
                        {d.email && (
                          // The way to ask with nothing better: the same lime as the others' first button.
                          <PillButton size="sm" variant={d.phone || (d.user_id && !noLinks) ? 'outline' : 'primary'} fullWidth={false} disabled={!!busy} icon={<Mail className="w-4 h-4" />} onClick={() => void send(d, 'email')}>
                            {t('Email')}
                          </PillButton>
                        )}
                      </div>
                    </div>
                  ) : (
                    !d.user_id && <p className="bw-body-sm text-muted-foreground">{t('Add a phone or email to contact them.')}</p>
                  )}
                  {ready && (active || !noLinks) && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      {!otherSpot && (
                        <button type="button" className="bw-label-sm underline underline-offset-2 min-h-[44px]" disabled={!!busy} onClick={() => void copyLink(d)}>
                          {copied === d.id ? t('Link copied') : t('Copy link')}
                        </button>
                      )}
                      {active && req && (
                        <button type="button" className="bw-label-sm underline underline-offset-2 min-h-[44px]" disabled={!!busy} onClick={() => void cancel(req)}>
                          {t('Cancel request')}
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <PillButton variant="outline" icon={<Plus className="w-5 h-5" />} onClick={() => setAdding(true)}>
            {t('Add a sub')}
          </PillButton>
          </>
        )}
        {/* How asking works, after the people: they come first. */}
        {ranked.length > 0 && (
          <p className="bw-body-sm text-muted-foreground">
            {noLinks
              ? t('Send a request for {event} · {date}. It opens WhatsApp, Messages or Mail with the details filled in.', { event: ctx.eventTitle, date: ctx.dateLabel })
              : t('Send a request for {event} · {date}. It opens WhatsApp, Messages or Mail with the details and a link: the sub answers in one tap, no app needed, and you get a notification.', { event: ctx.eventTitle, date: ctx.dateLabel })}
            {!noLinks && ranked.some((d) => d.user_id) && ` ${t('Subs on BandWith get it in the app.')}`}
          </p>
        )}
      </div>
      <NewSubSheet open={adding} bandId={ctx.bandId} bandName={ctx.bandName} instrument={role} onClose={() => setAdding(false)} onAdded={() => void readSubs()} />
      <BwSheet
        tone="light"
        open={!!confirmCancel}
        onClose={() => !busy && setConfirmCancel(null)}
        overline={`${ctx.eventTitle} · ${ctx.dateLabel}`}
        title={confirmCancel?.status === 'maybe' ? t('Cancel {name}’s request?', { name: cancellingName }) : t('Cancel {name}’s booking?', { name: cancellingName })}
        zIndex={125}
        footer={
          // Long labels ("Cancel and write to …"): one per row, the cancel above Keep.
          <div className="flex flex-col-reverse gap-2">
            <PillButton variant="outline" disabled={!!busy} onClick={() => setConfirmCancel(null)}>
              {t('Keep {name}', { name: cancellingName })}
            </PillButton>
            <PillButton variant="danger" loading={!!busy} onClick={() => void confirmedCancel()}>
              {writeAfter
                ? t('Cancel and write to {name}', { name: cancellingName })
                : confirmCancel?.status === 'maybe'
                  ? t('Cancel request')
                  : t('Cancel booking')}
            </PillButton>
          </div>
        }
      >
        <div className="flex flex-col gap-2 bw-body-md text-muted-foreground">
          <p>
            {confirmCancel?.status === 'maybe'
              ? t('{name} said they’ll confirm later.', { name: cancellingName })
              : confirmCancel?.fee_offered != null
                ? t('{name} said yes to play for {fee}.', { name: cancellingName, fee: money(confirmCancel.fee_offered, confirmCancel.currency) })
                : t('{name} said yes to play.', { name: cancellingName })}
          </p>
          <p>{cancelNote}</p>
        </div>
      </BwSheet>
    </BwSheet>
  );
};
