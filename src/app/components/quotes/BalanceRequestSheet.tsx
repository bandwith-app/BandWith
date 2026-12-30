import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { acceptedView } from '@/lib/services/acceptedVersion';
import { PAYOUTS_CHANGED } from '@/lib/payoutsDue';
import { GIG_PAID_CHANGED, keepSaid, settleOwed } from '@/lib/services/gigPayment';
import { Capacitor } from '@capacitor/core';
import { AlertTriangle, Check, Copy, Download, Eye, Info, Mail, MessageCircle, RotateCcw, Wallet } from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton, PillField, Selector } from '@/app/components/bw/Form';
import { Toggle } from '@/app/components/bw/Toggle';
import { cn } from '@/app/components/ui/utils';
import { useT, dateName, intlLocale, languageName, loadLocale, localDecimal, translate, useLocaleReady, type Locale } from '@/lib/i18n';
import { amountField, amountKeys } from '@/lib/amount';
import { paymentOver } from '@/lib/paymentLimit';
import { docLanguageFor } from '@/lib/i18n/docLanguage';
import { openExternal } from '@/lib/nativeFiles';
import { whatsappUrl } from '@/lib/whatsapp';
import { todayLocal, parseLocalDate } from '@/lib/dates';
import { currencySymbol } from '@/lib/currency';
import { formatQuoteMoney, roundCents } from '@/lib/services/quoteMath';
import { getBandPricing, maskedBankAccount, type BandPricingSettings } from '@/lib/services/pricing';
import type { Quote } from '@/app/data/quotes';
import type { ClientBalance } from '@/quote/types';
import { balanceWithDeposit } from '@/quote/moneyNow';
import { buildClientInvoice, invoiceNumber, readClientInvoice, type AssignedInvoice } from '@/lib/invoice';
import { DepositReceivedSheet } from '@/app/components/quotes/DepositReceivedSheet';
import {
  balanceDueDate,
  balanceMessage,
  balanceSetup,
  buildClientBalance,
  defaultDueRule,
  planBalance,
  previousOtherReceived,
  balanceClientHas,
  type BalanceDueRule,
  type BalanceIssue,
  type BalanceWay,
} from '@/lib/quoteBalance';
import {
  assignQuoteInvoice,
  balanceExpectOf,
  buildClientQuoteSnapshot,
  getBalanceGig,
  getQuoteLinkState,
  markQuoteBalancePaid,
  markQuoteBalanceSent,
  undoQuoteBalanceSend,
  BALANCE_EMAIL_NOT_SENT,
  isBalanceChangedError,
  isQuoteChangedError,
  previewQuoteBalance,
  publishQuoteBalance,
  publishQuoteLink,
  quoteLinkUrl,
  sendQuoteBalanceEmail,
  type BalanceGigRow,
  type QuoteChannel,
  type QuoteLinkRow,
} from '@/lib/services/quoteLinks';
import { useAlive } from '@/lib/useAlive';
import { useLoad } from '@/lib/loadState';
import { depositToCount, paidCents, paidGigOf, receiptMoney, unsaidUnder } from '@/lib/paidAmount';
import { clientPaidOf, isSettled, paidWords } from '@/app/components/money/clientPaid';
import { PaidPriceSheet } from '@/app/components/money/PaidPriceSheet';
import { useMarkPaid } from '@/app/components/money/useMarkPaid';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { SkeletonRows } from '@/app/components/ui/EmptyState';

/**
 * "Final balance" (saldo) of an accepted quote, migration 168. Admins only.
 *
 * Opened from the gig made from the quote (fee card) or from the accepted
 * quote. Works out what is still due (accepted total − deposit received −
 * other payments), the due date and the ways to pay the band set up, says
 * what to check first (deposit not recorded, gig fee ≠ quote, no way to
 * pay, no client email, a Stripe link with a fixed price, asked before…),
 * then sends the same client page as a balance request: by email (send-email),
 * WhatsApp or a copied link. "Mark as paid" records the money as received
 * and marks the gig paid. BandWith never moves money.
 */
export interface BalanceRequestSheetProps {
  open: boolean;
  onClose: () => void;
  quote: Quote;
  bandId: string;
  bandName: string;
  /** The gig made from the quote, when the caller knows it. */
  eventId?: string | null;
  /** The gig's payment changed (deposit, paid): the caller refreshes. */
  onChanged?: () => void;
  /** Opens Pricing → Payment (bank details, Stripe link). */
  onOpenPricing?: () => void;
  /** The deposit step's "Open gig" (its retry may have made a new gig). */
  onOpenGig?: (eventId: string) => void;
  /** "Ask the client about the change": the quote's conversation, with the question ready. */
  onAskClient?: () => void;
  /**
   * 183, review M2: a new value each time the caller opens the sheet again on
   * the way back from Pricing ("Set up payments"). Only that open keeps the
   * draft; any other open (Pricing closed to open something else, then the
   * sheet opened by hand) reads everything fresh.
   */
  resume?: number;
  zIndex?: number;
  /** false: it takes the place of a sheet that was loading the quote, without rising again (177). */
  appear?: boolean;
}

type Flash = { text: string; tone: 'ok' | 'error' };
type Basis = 'quote' | 'gig';

/** The ways a published balance offered (to tell a reminder from an update). */
const waysOf = (b: ClientBalance | null | undefined): BalanceWay[] =>
  b ? ([b.bank?.length ? 'bank' : null, b.stripeUrl ? 'stripe' : null, b.cash ? 'cash' : null].filter(Boolean) as BalanceWay[]) : [];

export const BalanceRequestSheet: React.FC<BalanceRequestSheetProps> = ({
  open,
  onClose,
  quote,
  bandId,
  bandName,
  eventId,
  onChanged,
  onOpenPricing,
  onOpenGig,
  onAskClient,
  resume,
  zIndex = 130,
  appear,
}) => {
  const t = useT();
  const today = todayLocal();

  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  // Run-4 #3: the quote's link moved on since this sheet worked out the
  // balance (the client accepted, another admin republished): the amounts here
  // may be the old ones, so the sheet says so and offers nothing.
  const [changed, setChanged] = useState(false);
  const [settings, setSettings] = useState<BandPricingSettings | null>(null);
  const [link, setLink] = useState<QuoteLinkRow | null>(null);
  const [gig, setGig] = useState<BalanceGigRow | null>(null);

  const [basis, setBasis] = useState<Basis>('quote');
  const [other, setOther] = useState('');
  const [rule, setRule] = useState<BalanceDueRule>('event');
  const [customDate, setCustomDate] = useState('');
  const [ways, setWays] = useState<BalanceWay[]>([]);
  const [cashNote, setCashNote] = useState('');
  const [note, setNote] = useState('');
  // What the sheet held before the first change (null: nothing changed since it opened or was sent).
  const typedNow = JSON.stringify([basis, other, rule, customDate, ways, cashNote, note]);
  const [untouched, setUntouched] = useState<string | null>(null);
  const touch = () => setUntouched((was) => was ?? typedNow);
  const [busy, setBusy] = useState<string | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const flashTimer = useRef<number | null>(null);

  const say = useCallback((text: string, tone: Flash['tone'] = 'ok') => {
    setFlash({ text, tone });
    if (flashTimer.current) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), 6000);
  }, []);

  const quoteId = String(quote.id);

  // ── Load the band's payment details, the client link and the gig.
  const alive = useAlive();
  // Review M2: while a fresh read runs, "other payments" waits for it (never seeded from the old link).
  const awaitingLoad = useRef(false);
  const load = useCallback(async () => {
    setLoadError(false);
    setChanged(false);
    // What this device still has to say of the client's money goes first: the balance is worked out from it.
    await settleOwed().catch(() => undefined);
    const [pricing, state, g] = await Promise.all([
      getBandPricing(bandId).catch(() => null),
      getQuoteLinkState(quoteId),
      getBalanceGig(quoteId, eventId || quote.convertedToEventId || null),
    ]);
    if (!alive.current) return;
    if (state.error || g.error) {
      awaitingLoad.current = false;
      setLoadError(true);
      setLoaded(true);
      return;
    }
    let row = state.data?.link ?? null;
    const s = pricing ?? null;
    // No client link yet (the quote went out as a PDF, or was agreed by
    // phone): make it now, so WhatsApp and Copy can run inside the tap.
    // Codex r4 #7: the balance is asked on the agreed terms, so the page shows
    // the quote as the band recorded it, without the package's choices (an
    // option with no price, rev 2 #7, never goes out; nothing left to choose).
    if (!row) {
      const lang = docLanguageFor(quote.clientEmail || quote.clientName);
      await loadLocale(lang);
      const agreed = { ...quote, includeProposalSummary: false, quoteOptions: [] };
      // Codex loop r3 #5: only where there is still no link (version 0, as
      // the share sheet does): one made meanwhile (another admin shared the
      // proposal) is kept, never overwritten; the sheet uses that one.
      const made = await publishQuoteLink(quoteId, buildClientQuoteSnapshot(agreed, lang, s ?? {}), lang, null, null, 0);
      const again = await getQuoteLinkState(quoteId);
      row = again.data?.link ?? null;
      // Run-4 #3: the link made meanwhile was already answered: its accepted
      // terms may not be the ones this sheet has. Open the quote again.
      if (made.error && row?.status === 'accepted') setChanged(true);
    }
    if (!alive.current) return;
    // Codex r3 #11, r4 #3: sending, "Mark as paid" and Undo all work on the
    // client's link (185 keeps the deposit before "paid" on it). None: the
    // sheet can't do its job, so it says so and offers nothing.
    if (!row) {
      awaitingLoad.current = false;
      setLoadError(true);
      setLoaded(true);
      return;
    }
    setSettings(s);
    setLink(row);
    setGig(g.data);

    // Start from what the client already has, else from sensible defaults.
    const prev = row?.balance ?? null;
    const setup = balanceSetup(s);
    const prevWays = waysOf(prev);
    setWays(
      prevWays.length ? prevWays : setup.bank || setup.stripe ? (['bank', 'stripe'] as BalanceWay[]).filter((w) => setup[w as 'bank' | 'stripe']) : ['cash'],
    );
    setCashNote(prev?.cash ?? '');
    setNote(prev?.note ?? '');
    const gigDate = g.data?.event_date || quote.eventDate || null;
    if (prev?.dueDate) {
      const r = (['event', 'after7', 'after14'] as BalanceDueRule[]).find((x) => balanceDueDate(x, gigDate, today) === prev.dueDate);
      setRule(r ?? 'custom');
      setCustomDate(r ? '' : prev.dueDate);
    } else {
      const r = defaultDueRule(gigDate, today);
      setRule(r);
      setCustomDate(r === 'custom' ? balanceDueDate('event', null, today) : '');
    }
    awaitingLoad.current = false;
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bandId, quoteId, eventId, quote.convertedToEventId]);

  // Review L1 (183): "Set up payments" closes the sheet for Pricing and its
  // caller opens it again after, with a new `resume` (review M2). That return
  // keeps the draft (other payments, note, cash note, due date, ways) and reads
  // the client's link and the band's payment details again: a way just set up
  // is switched on. Any other open reads everything fresh.
  const pricingReturn = useRef<{ bank: boolean; stripe: boolean } | null>(null);
  const resumeSeen = useRef(resume);
  const goPricing = onOpenPricing
    ? () => {
        pricingReturn.current = balanceSetup(settings);
        onOpenPricing();
      }
    : undefined;
  const refreshPayments = useCallback(
    async (before: { bank: boolean; stripe: boolean }) => {
      const [s, state] = await Promise.all([getBandPricing(bandId).catch(() => null), getQuoteLinkState(quoteId).catch(() => null)]);
      if (!alive.current) return;
      // Review M2: the client's link as it is now (answered, republished meanwhile).
      const fresh = state && !state.error ? state.data?.link ?? null : null;
      if (fresh) setLink(fresh);
      if (!s) return;
      setSettings(s);
      const now = balanceSetup(s);
      const added = (['bank', 'stripe'] as const).filter((w) => now[w] && !before[w]);
      if (added.length) setWays((was) => [...new Set([...was, ...added])]);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bandId, quoteId],
  );

  useEffect(() => {
    if (!open) return;
    const back = pricingReturn.current;
    pricingReturn.current = null;
    // Review M2: only the caller's reopen after Pricing (a new `resume`) is a return.
    const returning = !!back && resume != null && resume !== resumeSeen.current;
    resumeSeen.current = resume;
    setFlash(null);
    // A draft worth keeping: the sheet had loaded (link and all).
    if (returning && back && loaded && !loadError) {
      void refreshPayments(back);
      return;
    }
    // Nothing to keep (it never loaded, or this is not the way back from Pricing): read it all, other payments included.
    otherSeeded.current = false;
    awaitingLoad.current = true;
    setUntouched(null);
    setLoaded(false);
    void load();
    // Only the sheet opening runs this; `loaded` is read as it was then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, load, refreshPayments]);

  // ── The facts and the plan.
  const lang: Locale = link?.lang ?? docLanguageFor(quote.clientEmail || quote.clientName);
  // The client's language may not be the app's: the snapshot re-renders once it's in.
  const langReady = useLocaleReady(lang);
  const snapshot = useMemo(
    () => buildClientQuoteSnapshot(quote, lang, settings ?? {}),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [quote, lang, settings, langReady],
  );
  const currency = snapshot.currency;
  const sym = currencySymbol(currency);
  const money = (v: number) => formatQuoteMoney(v, sym, intlLocale());

  const gigFee = gig?.fee != null && gig.fee > 0 ? gig.fee : null;
  const total = basis === 'gig' && gigFee != null ? gigFee : snapshot.total;
  const asDeposit = gig?.deposit_amount && gig.deposit_amount > 0 ? gig.deposit_amount : snapshot.deposit?.amount ?? 0;
  const deposit = gig?.deposit_paid ? depositToCount(asDeposit, gig) : asDeposit;
  // 10 #2/#3: the amount as the admin writes it ("1.250,00"); text that is no amount blocks sending.
  const otherField = amountField(other);
  const otherNum = otherField.value ?? 0;
  // As everywhere money is written down: far more than the price is a slip of the keys.
  const otherFar = paymentOver(total, otherNum) === 'far';
  const gigDate = gig?.event_date || quote.eventDate || null;
  const dueDate = balanceDueDate(rule, gigDate, today, customDate);
  const setup = balanceSetup(settings);
  const accepted = String(quote.status || '').toUpperCase() === 'ACCEPTED' || link?.status === 'accepted';
  // 2.0: the price was changed after their yes: said before the balance goes, never put back by itself.
  const theirYes = useLoad(() => acceptedView(quote), [accepted, quote], { enabled: open && accepted });
  const otherPrice = theirYes.data?.apart.find((d) => d.fact === 'price') ?? null;
  // What the client has: the balance sent (185), never one only published.
  const prev = balanceClientHas(link);

  const facts = {
    total,
    currency,
    deposit,
    depositReceived: !!gig?.deposit_paid,
    otherReceived: otherNum,
    quoteAccepted: accepted,
    gig: gig
      ? {
          status: gig.status,
          currency: gig.currency,
          fee: gig.fee,
          paymentStatus: gig.payment_status,
          date: gig.event_date,
        }
      : null,
    setup,
    ways,
    clientEmail: quote.clientEmail,
    previous: prev
      ? {
          amount: prev.amount,
          dueDate: prev.dueDate,
          ways: waysOf(prev),
          sentAt: link?.balance_sent_at ?? null,
        }
      : null,
    paidAt: link?.balance_paid_at ?? null,
    dueDate,
    today,
  };
  const plan = planBalance(facts);
  // Codex r3 #11: every send needs the client's link (the balance is published on it).
  const ready = plan.canSend && !otherField.invalid && !otherFar && !!link && !link.revoked_at;
  // What they accepted is read first: the amount never leaves before its warning.
  const canSend = ready && theirYes.status !== 'loading';

  // Other payments: what the client was told before, unless typed again.
  const otherSeeded = useRef(false);
  useEffect(() => {
    if (!open) {
      // Off to Pricing (review L1): what was typed stays for the return.
      if (!pricingReturn.current) otherSeeded.current = false;
      return;
    }
    if (!loaded || otherSeeded.current || awaitingLoad.current) return;
    otherSeeded.current = true;
    if (prev) {
      // 08 #6: the other payments the client was told about, kept apart from
      // the deposit (a deposit recorded since then no longer eats them).
      const was = previousOtherReceived(prev, link?.lang ?? lang);
      if (was > 0) setOther(localDecimal(String(was)));
      if (gigFee != null && Math.abs(prev.total - gigFee) < 0.01 && Math.abs(prev.total - snapshot.total) >= 0.01) setBasis('gig');
    } else {
      setOther('');
      setBasis('quote');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, loaded]);

  // 211 (plan F5): the balance is a numbered invoice. The number is the
  // band's own series, given by the server once per quote: the one already
  // on the balance, else asked for at the first send.
  const sentInvoice = readClientInvoice((link?.balance_sent ?? link?.balance)?.invoice);
  const linkInvoice = readClientInvoice(link?.balance?.invoice) ?? sentInvoice;
  const assignedRef = useRef<AssignedInvoice | null>(null);
  useEffect(() => {
    assignedRef.current = null;
  }, [quoteId, open]);
  const knownInvoice = (): AssignedInvoice | null =>
    assignedRef.current ??
    (linkInvoice?.year && linkInvoice.seq && linkInvoice.issuedOn ? { year: linkInvoice.year, seq: linkInvoice.seq, issuedOn: linkInvoice.issuedOn } : null);

  /** `numbered` null: no number (the preview before a first send, a database before 211). */
  const clientBalance = (numbered: AssignedInvoice | null = knownInvoice(), draft = false): ClientBalance =>
    buildClientBalance(plan, facts, settings ?? {}, lang, {
      ref: snapshot.ref,
      cashNote,
      note,
      // Without a number the balance goes out as it always did (no block),
      // so a reminder stays a reminder; the preview shows who pays and today.
      invoice: numbered || draft ? buildClientInvoice(numbered, quote, { country: settings?.country, lang, today: draft ? today : null }) : null,
    });

  /** The balance to send, with its invoice number (asked for once). */
  const numberedBalance = async (): Promise<ClientBalance> => {
    let inv = knownInvoice();
    if (!inv) {
      // No number (a database before 211, or the call failed): the balance still goes out.
      // With the block the balance will carry, so a balance the client already has gets its number in place.
      const res = await assignQuoteInvoice(quoteId, today, buildClientInvoice(null, quote, { country: settings?.country, lang })).catch(() => null);
      inv = res?.data ?? null;
      assignedRef.current = inv;
    }
    return clientBalance(inv);
  };

  const sendKind = plan.mode === 'remind' ? 'reminder' : plan.mode === 'update' ? 'updated' : 'sent';

  const quoteMoved = () => {
    setChanged(true);
    say(t('This quote changed meanwhile (another client, or another admin). Close this and open the quote again.'), 'error');
  };

  /** Asked, reminded, paid, or put back: Home's row and the late client read again, wherever they show. */
  const balanceMoved = () => {
    onChanged?.();
    window.dispatchEvent(new Event(PAYOUTS_CHANGED));
  };

  /** Run-4 #3: true when the link moved on since the balance was worked out (nothing is sent then). */
  const linkMoved = async (): Promise<boolean> => {
    const fresh = await getQuoteLinkState(quoteId);
    const now = fresh.data?.link;
    // Codex r7 #4 #5: the token, the link turned off, another balance or "paid" count too.
    const moved = !now || !link || now.version !== link.version || now.status !== link.status || now.accepted_version !== link.accepted_version
      || now.token !== link.token || !!now.revoked_at || (now.balance_version ?? 0) !== (link.balance_version ?? 0)
      || !!now.balance_paid_at !== !!link.balance_paid_at;
    if (moved) quoteMoved();
    return moved;
  };

  /**
   * Publish what the client sees now and record the send. Codex r8 #1 #2 #3:
   * one server transaction (264) works the balance out again from the quote,
   * its deposit and its payments as they are, publishes it only when it is
   * the one shown here, and records the send; `pending` (Copy) records it
   * ahead of the clipboard, confirmed or put back after. r8 #7: the token
   * returned is the one the message carries. A database before 264: publish,
   * then record, as before.
   */
  const publishAndRecord = async (channel: QuoteChannel, pending: boolean | null = null): Promise<{ token: string; version: number; pending: boolean } | null> => {
    if (!link || (await linkMoved())) return null;
    const kind = plan.mode === 'remind' ? 'reminded' : 'sent';
    const pub = await publishQuoteBalance(
      quoteId,
      await numberedBalance(),
      { ...balanceExpectOf(link), basis: basis === 'gig' && gigFee != null ? 'gig' : 'quote' },
      { kind, channel, pending },
    );
    if (pub.error || !pub.data) {
      if (isQuoteChangedError(pub.error)) quoteMoved();
      else say(t('The client page could not be updated. Try again.'), 'error');
      return null;
    }
    let isPending = !!pub.data.pending;
    if (!pub.data.recorded) {
      const sent = await markQuoteBalanceSent(quoteId, kind, channel, pub.data.balance_version, pending ?? undefined);
      if (sent.error) {
        say(
          isBalanceChangedError(sent.error)
            ? channel === 'email'
              ? t('Someone changed the balance meanwhile, so nothing was sent. Check the balance and send it again.')
              : t('Someone changed the balance meanwhile, so this send was not recorded. Check the balance and send it again.')
            : t('The client page could not be updated. Try again.'),
          'error',
        );
        return null;
      }
      isPending = !!sent.pending;
    }
    const state = await getQuoteLinkState(quoteId);
    const now = state.data?.link;
    if (now) setLink(now);
    // Codex r9 #6: the link moved right after (shared again, turned off, another balance): the message would
    // carry a dead link. Nothing goes out; a pending send is put back.
    // Codex r10 #5: or marked paid meanwhile (no request for money already received).
    if (!now || now.token !== pub.data.token || !!now.revoked_at || (now.balance_version ?? 0) !== pub.data.balance_version || !!now.balance_paid_at) {
      if (isPending) await undoQuoteBalanceSend(quoteId, pub.data.balance_version);
      quoteMoved();
      return null;
    }
    return { token: pub.data.token, version: pub.data.balance_version, pending: isPending };
  };

  const message = (token = link?.token) =>
    link && token
      ? balanceMessage({
          clientName: quote.clientName,
          event: snapshot.title,
          bandName,
          amount: buildClientBalance(plan, facts, settings ?? {}, lang, {
            ref: snapshot.ref,
          }).amountLabel,
          dueDate,
          url: quoteLinkUrl(token),
          lang,
          kind: sendKind,
          signer: settings?.signer_name,
        })
      : '';

  const sendEmail = async () => {
    if (!canSend || !plan.canEmail || busy) return;
    setBusy('email');
    try {
      // Round 6: the send is recorded before the email goes out (185), so
      // the client's page names the same balance as the email even when the
      // app closes right after the send. Codex r8: in the publish's own
      // transaction (264).
      const kindSent = plan.mode === 'remind' ? 'reminded' : 'sent';
      const done = await publishAndRecord('email', true);
      if (!done) return;
      const version = done.version;
      const recorded = { pending: done.pending };
      // Round 4: the email is for this balance; another admin's newer one: nothing is sent.
      const res = await sendQuoteBalanceEmail(quoteId, sendKind, version);
      if (!res.ok) {
        // It did not go out: the page shows again what it showed before.
        if (recorded.pending && res.code && BALANCE_EMAIL_NOT_SENT.has(res.code)) await undoQuoteBalanceSend(quoteId, version);
        const state = await getQuoteLinkState(quoteId);
        if (state.data?.link) setLink(state.data.link);
        say(
          res.code === 'balance_changed'
            ? t('Someone changed the balance meanwhile, so nothing was sent. Check the balance and send it again.')
            : res.code === 'email_not_configured'
            ? t('Email is not set up on the server yet. Share the link instead.')
            : res.code === 'too_soon'
            ? t('An email was just sent. Wait a minute and try again.')
            : res.code === 'no_client_email'
            ? t('Add the client’s email to the quote first.')
            : t('The email could not be sent. Share the link instead.'),
          'error',
        );
        return;
      }
      // Sent: the record made before it stays; the pending mark goes.
      if (recorded.pending) await markQuoteBalanceSent(quoteId, kindSent, 'email', version, false);
      const state = await getQuoteLinkState(quoteId);
      if (state.data?.link) setLink(state.data.link);
      // As it was at the tap: what was typed while it went out is still to send.
      setUntouched(typedNow);
      balanceMoved();
      say(
        plan.mode === 'remind'
          ? t('Reminder sent to {email}', { email: quote.clientEmail })
          : t('Balance request sent to {email}', { email: quote.clientEmail }),
      );
    } finally {
      setBusy(null);
    }
  };

  // WhatsApp and Copy run inside the tap (iOS blocks popups and the clipboard after an await).
  const sendVia = (channel: 'whatsapp' | 'copy') => {
    if (!canSend || !link || link.revoked_at || busy) return;
    // Codex r9 #7: one send at a time (a second tap would overwrite the pending one).
    setBusy(channel);
    // Codex r7 #4: published and recorded first; the clipboard or WhatsApp
    // gets the message only once that worked (started inside the tap, as the
    // share sheet does: iOS keeps the clipboard write and the window for it).
    // Codex r8 #7: the message carries the token the server returned.
    if (channel === 'copy') {
      // Codex r8 #8: recorded as pending; confirmed once the clipboard has
      // it, put back (185's send failed) when it doesn't.
      const job = publishAndRecord('copy', true);
      const ready = job.then((r) => {
        if (!r) throw new Error('not published');
        return message(r.token);
      });
      const copied = (() => {
        try {
          if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
            return navigator.clipboard.write([new ClipboardItem({ 'text/plain': ready.then((v) => new Blob([v], { type: 'text/plain' })) })]);
          }
        } catch {
          /* the fallback below */
        }
        return ready.then((v) => navigator.clipboard.writeText(v));
      })();
      void copied
        .then(
        async () => {
          const r = await job;
          if (r?.pending) await markQuoteBalanceSent(quoteId, plan.mode === 'remind' ? 'reminded' : 'sent', 'copy', r.version, false);
          setUntouched(typedNow);
          balanceMoved();
          say(t('Balance link copied'));
        },
        async () => {
          const r = await job;
          // Not published: that step said why already.
          if (!r) return;
          if (r.pending) {
            await undoQuoteBalanceSend(quoteId, r.version);
            const state = await getQuoteLinkState(quoteId);
            if (state.data?.link) setLink(state.data.link);
          }
          say(t('Could not copy the link.'), 'error');
        },
      )
        .finally(() => setBusy(null));
      return;
    }
    // Codex r9 #6: pending until the message is handed over, so a link that moved meanwhile can be put back.
    const job = publishAndRecord('whatsapp', true);
    // On the web the window opens in the tap and gets its address after the publish (closed if nothing went out).
    const pending = !Capacitor.isNativePlatform() ? window.open('', '_blank') : null;
    void job.then(async (r) => {
      if (!r) {
        pending?.close();
        return;
      }
      if (r.pending) {
        // Codex r10 #4: confirmed before the message is handed over; refused (another balance meanwhile) or
        // failed, nothing opens and the pending send is not left as sent.
        const confirmed = await markQuoteBalanceSent(quoteId, plan.mode === 'remind' ? 'reminded' : 'sent', 'whatsapp', r.version, false);
        if (confirmed.error) {
          pending?.close();
          if (!isBalanceChangedError(confirmed.error)) await undoQuoteBalanceSend(quoteId, r.version);
          const state = await getQuoteLinkState(quoteId);
          if (state.data?.link) setLink(state.data.link);
          say(
            isBalanceChangedError(confirmed.error)
              ? t('Someone changed the balance meanwhile, so this send was not recorded. Check the balance and send it again.')
              : t('The client page could not be updated. Try again.'),
            'error',
          );
          return;
        }
      }
      const url = whatsappUrl(quote.clientPhone, message(r.token), bandId);
      if (pending) {
        try {
          pending.opener = null;
        } catch {
          /* cross-origin */
        }
        pending.location.href = url;
      } else await openExternal(url);
      setUntouched(typedNow);
      balanceMoved();
      say(plan.mode === 'remind' ? t('Reminder sent') : t('Balance request shared'));
    }).finally(() => setBusy(null));
  };

  // 08 #8: the preview shows the draft with its own key; nothing reaches the
  // client until a send (the page shows the balance sent, 185/187).
  const preview = async () => {
    if (!link || busy) return;
    let key: string | null = null;
    if (ready) {
      setBusy('preview');
      const res = await previewQuoteBalance(quoteId, clientBalance(knownInvoice(), true));
      setBusy(null);
      if (res.error) {
        say(t('The preview could not be opened. Try again.'), 'error');
        return;
      }
      key = res.data;
    }
    void openExternal(quoteLinkUrl(link.token, { preview: true, previewKey: key }));
  };

  const clientMoney = gig ? { ...paidGigOf(gig as unknown as Record<string, unknown>, link?.deposit_received_amount), cancelled: String(gig.status || '').toLowerCase() === 'cancelled' } : null;
  // The invoice (or, once paid, the receipt) of the balance the client has, as a PDF.
  const isPaid = !!link?.balance_paid_at || String(gig?.payment_status ?? '').toLowerCase() === 'paid';
  const docKind = isPaid ? 'receipt' : 'invoice';
  const docNumber = invoiceNumber(docKind, sentInvoice, lang);
  const sameCurrency = !gig?.currency || !prev || gig.currency.toUpperCase() === prev.currency.toUpperCase();
  const receipt = isPaid && prev && clientMoney ? receiptMoney(prev.total, clientMoney, sameCurrency) : null;
  const noReceipt = receipt && 'none' in receipt ? receipt.none : null;
  /** What came in on top of the deposit and the other payments (F13): the lines above "Paid" add up to what was paid. */
  const cameInAll = !isPaid || noReceipt ? null : receipt && 'paid' in receipt ? receipt.paid : ((clientMoney && paidCents(clientMoney)) ?? 0) / 100 || total;
  const balanceIn = cameInAll === null ? 0 : roundCents(cameInAll - (gig?.deposit_paid ? deposit : 0) - otherNum);
  // Marked paid at a price under the balance asked, and never said how much came in: asked before a receipt leaves.
  const askWhatCame = isPaid && prev && clientMoney && sameCurrency ? unsaidUnder(prev.total, clientMoney) : null;
  const noReceiptWhy =
    noReceipt === 'calledOff' ? t('The gig was canceled and the client got money back, so there’s no receipt.')
    : noReceipt === 'currency' ? t('The gig and this balance are in different currencies, so a receipt can’t say how much was paid.')
    : noReceipt ? t('Say how much the client paid first: the receipt says it too.')
    : null;
  const downloadDoc = async () => {
    if (!prev || busy || noReceipt) return;
    setBusy('pdf');
    try {
      const [{ buildInvoicePdfReady, invoiceFileName }, { shareFile }] = await Promise.all([import('@/lib/services/invoicePdf'), import('@/lib/nativeFiles')]);
      const blob = await buildInvoicePdfReady({
        kind: docKind,
        bandName,
        // A deposit recorded since it went out is on the paper too, as on the client's page (F1).
        balance: isPaid || !gig?.deposit_paid ? prev : balanceWithDeposit(prev, deposit, gig.currency || currency, translate(lang, 'Deposit received')),
        eventTitle: snapshot.title,
        eventDate: gigDate,
        venue: [snapshot.venue, snapshot.city].filter(Boolean).join(', ') || null,
        paidOn: link?.balance_paid_at ?? null,
        money: receipt && 'total' in receipt ? receipt : null,
        lang,
      });
      await shareFile(blob, invoiceFileName(docKind, sentInvoice, snapshot.title, lang), { title: docKind === 'receipt' ? t('Receipt') : t('Invoice') });
    } catch {
      say(t('The PDF could not be made. Try again.'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const depositBeforePaid = useRef<boolean | null>(null);
  const setPaid = async (paid: boolean) => {
    if (busy || !link) return;
    setBusy(paid ? 'paid' : 'undo');
    // What came in is the deposit and the balance the client was asked, whatever the gig's price says (deposits that
    // came after it was sent are part of it). The difference is then asked about, as on any payment.
    const inAlready = gig?.deposit_paid ? deposit : 0;
    const came = !prev || !sameCurrency || (gig?.currency && gig.currency.toUpperCase() !== currency.toUpperCase())
      ? // No balance was asked (the money came another way): what the gig says is its price.
        null
      : Math.max(inAlready, Math.min(Number(prev.total) || 0, roundCents(inAlready + previousOtherReceived(prev) + (Number(prev.amount) || 0))));
    // The gig is read again first: another admin may have said what came in since this opened.
    const res = await keepSaid(gig ? [gig.id] : [], paid ? 'paid' : 'notPaid', () => markQuoteBalancePaid(quoteId, paid), paid ? came : null);
    setBusy(null);
    if (res.error) {
      say(t('Could not save. Try again.'), 'error');
      return;
    }
    const [state, g] = await Promise.all([getQuoteLinkState(quoteId), getBalanceGig(quoteId, gig?.id ?? eventId ?? null)]);
    if (state.data) setLink(state.data.link);
    if (g.data) setGig(g.data);
    else if (gig) {
      // 08 #7: Undo gives back the deposit as it was before "Mark as paid".
      const deposit = paid ? true : depositBeforePaid.current ?? gig.deposit_paid;
      if (paid) depositBeforePaid.current = !!gig.deposit_paid;
      setGig({ ...gig, payment_status: paid ? 'paid' : deposit ? 'partial' : 'pending', deposit_paid: deposit });
    }
    balanceMoved();
    window.dispatchEvent(new Event(GIG_PAID_CHANGED));
    say(paid ? t('Balance marked as received') : t('Balance open again'));
  };

  // The price changed after it was paid (338): the same words and answers as on the gig.
  const paid = clientMoney && clientPaidOf(clientMoney);
  // A deposit over the price of now is asked about first, before any balance.
  const gap = (plan.mode === 'paid' ? paid?.gap?.owed || paid?.gap?.unsettled : plan.mode !== 'blocked' && paid?.gap?.onlyDeposit) ? paid!.gap! : plan.mode === 'paid' ? askWhatCame : null;
  const gigMoney = (n: number) => formatQuoteMoney(n, currencySymbol(gig?.currency || currency), intlLocale());
  const [howMuch, setHowMuch] = useState(false);
  const readGig = async () => {
    const g = await getBalanceGig(quoteId, gig?.id ?? eventId ?? null);
    if (alive.current && g.data) setGig(g.data);
    onChanged?.();
  };
  const payment = useMarkPaid(readGig);

  // "Deposit received" opens its own sheet (method, amount, gig confirmed).
  const [depositOpen, setDepositOpen] = useState(false);

  const toggleWay = (w: BalanceWay, on: boolean) => {
    touch();
    setWays((prevWays) => (on ? [...new Set([...prevWays, w])] : prevWays.filter((x) => x !== w)));
  };
  // Changed and not sent: every way out asks first (a notification closes this sheet too).
  const dirty = loaded && !loadError && !changed && !gap && plan.mode !== 'paid' && plan.mode !== 'blocked' && untouched !== null && untouched !== typedNow;
  const sending = busy === 'email' || busy === 'whatsapp' || busy === 'copy';

  // ── Issues as the admin reads them, each with its action.
  const has = (code: BalanceIssue['code']) => plan.issues.some((i) => i.code === code);
  const issueText = (i: BalanceIssue): { text: string; action?: React.ReactNode } | null => {
    switch (i.code) {
      case 'not_accepted':
        return {
          text: t('The client has not accepted this quote yet: the balance comes after the yes.'),
        };
      case 'gig_cancelled':
        // The deposit stays received after Undo: given back too, it is taken off in its own sheet.
        return gig?.deposit_paid
          ? {
              text: t('The gig is canceled: there is no balance to ask. The deposit still counts as received: if you gave it back, tap Change.'),
              action: (
                <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => setDepositOpen(true)}>
                  {t('Change')}
                </PillButton>
              ),
            }
          : { text: t('The gig is canceled: there is no balance to ask.') };
      case 'deposit_not_recorded':
        return {
          text: t('The deposit of {amount} is not recorded as received, so the whole total is asked.', { amount: money(deposit) }),
          action: gig ? (
            <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => setDepositOpen(true)}>
              {t('Mark deposit received')}
            </PillButton>
          ) : undefined,
        };
      case 'accepted_other':
        return {
          text: t('The client accepted {client}. This balance is worked out from {quote}.', { client: otherPrice?.client ?? '', quote: otherPrice?.quote ?? '' }),
          action: onAskClient ? (
            <PillButton size="md" variant="outline" fullWidth={false} className="h-auto min-h-11 py-2 whitespace-normal" onClick={onAskClient}>
              {t('Ask the client about the change')}
            </PillButton>
          ) : undefined,
        };
      case 'accepted_unread':
        return {
          text: t('Couldn’t check what the client accepted. Check the amount before you send it.'),
          action: (
            <PillButton size="md" variant="outline" fullWidth={false} onClick={theirYes.retry}>
              {t('Try again')}
            </PillButton>
          ),
        };
      case 'fee_mismatch':
        return {
          text:
            basis === 'gig'
              ? t('Asking from the gig fee ({fee}), not the accepted quote ({total}).', { fee: money(gigFee ?? 0), total: money(snapshot.total) })
              : t('The gig fee ({fee}) is not the accepted quote total ({total}).', { fee: money(gigFee ?? 0), total: money(snapshot.total) }),
          // Already paid: nothing is asked any more, so there is no amount to choose.
          action:
            gigFee != null && plan.mode !== 'paid' ? (
              <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => { touch(); setBasis(basis === 'gig' ? 'quote' : 'gig'); }}>
                {basis === 'gig' ? t('Use the quote total') : t('Use the gig fee')}
              </PillButton>
            ) : undefined,
        };
      case 'currency_mismatch':
        return {
          text: t('The gig is in {gig}, the quote in {quote}: the balance is asked in {quote}.', {
            gig: String(gig?.currency || '').toUpperCase(),
            quote: currency,
          }),
        };
      case 'no_setup':
        return {
          text: t('No bank details or Stripe link yet. The client can only pay in cash.'),
          action: goPricing ? (
            <PillButton size="sm" variant="outline" fullWidth={false} onClick={goPricing}>
              {t('Set up payments')}
            </PillButton>
          ) : undefined,
        };
      case 'no_way':
        return { text: t('Pick at least one way to pay.') };
      case 'due_past':
        return { text: t('The due date is already past.') };
      case 'stripe_amount':
        return {
          text: t('A Stripe payment link often has a fixed price. Check that yours asks for {amount}, or lets the client type the amount.', {
            amount: money(plan.due),
          }),
        };
      case 'no_email':
        return {
          text: t('No client email: share the link on WhatsApp or copy it.'),
        };
      case 'already_requested':
        return {
          text:
            plan.mode === 'remind'
              ? t('Asked on {date}. Sending it again is a reminder.', {
                  date: shortDate(link?.balance_sent_at),
                })
              : t('Asked on {date}. Your changes update the client’s page.', {
                  date: shortDate(link?.balance_sent_at),
                }),
        };
      default:
        return null;
    }
  };

  const asking = !gap && (plan.mode === 'send' || plan.mode === 'update' || plan.mode === 'remind');
  // Most serious first: what stops the send, then what to check, then notes.
  const LEVEL = { block: 0, warn: 1, info: 2 } as const;
  const theirs: BalanceIssue | null = !asking
    ? null
    : theirYes.status === 'error'
      ? { code: 'accepted_unread', level: 'warn' }
      : otherPrice && basis === 'quote'
        ? { code: 'accepted_other', level: 'warn' }
        : null;
  const issues = (gap?.onlyDeposit ? [] : theirs ? [...plan.issues, theirs] : plan.issues)
    .filter((i) => i.code !== 'paid' && i.code !== 'nothing_due')
    .slice()
    .sort((a, b) => LEVEL[a.level] - LEVEL[b.level])
    .map((i) => ({ issue: i, view: issueText(i) }))
    .filter(
      (
        x,
      ): x is {
        issue: BalanceIssue;
        view: { text: string; action?: React.ReactNode };
      } => !!x.view,
    );

  const langName = languageName(lang);
  const primaryLabel = plan.mode === 'remind' ? t('Remind client') : plan.mode === 'update' ? t('Send the update') : t('Send by email');

  const undo = (
    <PillButton variant="outline" size={gap ? 'md' : undefined} fullWidth={!gap} loading={busy === 'undo'} icon={<RotateCcw className="w-4 h-4" />} onClick={() => void setPaid(false)}>
      {t('Undo')}
    </PillButton>
  );
  const footer =
    !loaded || loadError || changed ? undefined : gap && gig ? (
      <PillButton spoken={gap.owed ? t('Mark the rest as paid') : undefined}
        variant="primary"
        loading={payment.busy === gig.id}
        disabled={!payment.online || !!busy}
        onClick={() => (gap.owed ? void payment.rest(gig.id) : setHowMuch(true))}
      >
        {gap.owed ? t('Mark as paid') : t('Enter amount')}
      </PillButton>
    ) : plan.mode === 'paid' ? (
      undo
    ) : plan.mode === 'settle' ? (
      <PillButton variant="primary" loading={busy === 'paid'} disabled={otherFar} icon={<Check className="w-4 h-4" />} onClick={() => void setPaid(true)}>
        {t('Mark as paid')}
      </PillButton>
    ) : asking && plan.canEmail ? (
      <BottomAction tells words={plan.mode === 'remind' ? t('Remind') : t('Send')} about={t('By email to {name}', { name: quote.clientEmail || '' })} spoken={primaryLabel} variant="primary" loading={busy === 'email'} disabled={!canSend} icon={<Mail className="w-4 h-4" />} onClick={() => void sendEmail()} />
    ) : asking ? (
      <BottomAction tells words={t('Share')} about={t('On WhatsApp')} spoken={t('Share on WhatsApp')} variant="primary" loading={busy === 'whatsapp'} disabled={!canSend} icon={<MessageCircle className="w-4 h-4" />} onClick={() => sendVia('whatsapp')} />
    ) : undefined;

  return (
    <>
      <BwSheet
        open={open}
        onClose={onClose}
        closeLabel={t('Close sheet')}
        zIndex={zIndex}
        appear={appear}
        // Changes made while a send runs wait for it; without changes the sheet closes as before.
        leaveGuard={{ dirty, busy: dirty && sending }}
        overline={t('Admin only')}
        title={t('Final balance')}
        footer={footer}
      >
        <div className="flex flex-col gap-4" aria-busy={!loaded}>
          {!loaded ? (
            <SkeletonRows look="plain" count={3} />
          ) : loadError ? (
            <LoadFailed
              message={t('Couldn’t load the balance')}
              onRetry={() => {
                setLoaded(false);
                void load();
              }}
            />
          ) : changed ? (
            <p role="alert" className="bw-body-sm text-destructive">
              {t('This quote changed meanwhile (another client, or another admin). Close this and open the quote again.')}
            </p>
          ) : (
            <>
              {/* The amount */}
              {gap ? (
                <section className="rounded-[20px] bg-card p-4 flex flex-col gap-3" data-testid="balance-gap">
                  <span className="bw-label-sm text-muted-foreground">{gap.owed ? t('Still to collect') : t('Not settled')}</span>
                  {gap.owed > 0 && <span className="text-[40px] leading-none font-bold tracking-[-0.02em] tabular-nums break-all">{gigMoney(gap.owed)}</span>}
                  <p className="bw-body-md">{t('{paid} was marked as paid, the price is now {price}.', { paid: gigMoney(gap.paid), price: gigMoney(gap.price) })}</p>
                  {!payment.online && <p className="bw-body-sm text-muted-foreground">{t('Needs internet: you’re offline.')}</p>}
                </section>
              ) : (
              <section className="rounded-[20px] bg-card p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="bw-label-sm text-muted-foreground">{t('Balance due', { context: 'toCollect' })}</span>
                  {plan.mode === 'paid' ? <span className="bw-label-sm">{paid ? paidWords(paid, gigMoney, t) : t('Paid')}</span> : link?.balance_sent_at ? <span className="bw-label-sm">{t('Asked')}</span> : null}
                </div>
                <span className="text-[40px] leading-none font-bold tracking-[-0.02em] tabular-nums break-all">
                  {money(plan.mode === 'paid' ? 0 : plan.due)}
                </span>
                <dl className="flex flex-col gap-2 bw-body-sm">
                  <Row label={basis === 'gig' ? t('Gig fee') : t('Agreed total')} value={money(total)} />
                  {deposit > 0 && (gig?.deposit_paid || plan.mode !== 'paid') && (
                    <Row
                      label={gig?.deposit_paid ? t('Deposit received') : t('Deposit not received yet')}
                      value={gig?.deposit_paid ? `−${money(deposit)}` : money(deposit)}
                      muted={!gig?.deposit_paid}
                    />
                  )}
                  {otherNum > 0 && <Row label={t('Other payments received')} value={`−${money(otherNum)}`} />}
                  {balanceIn > 0 && <Row label={t('Balance received')} value={`−${money(balanceIn)}`} />}
                </dl>
                {plan.mode !== 'paid' && plan.mode !== 'blocked' && (
                  <PillField
                    label={t('Other payments received')}
                    inputMode="decimal"
                    placeholder="0"
                    value={other}
                    onChange={(e) => { touch(); setOther(amountKeys(e.target.value)); }}
                    error={otherField.invalid ? t('Enter an amount, like {example}.', { example: localDecimal('1250.50') }) : otherFar ? t('That’s far more than the price. Check the amount.') : undefined}
                    trailing={<span className="bw-label-sm text-muted-foreground">{currency}</span>}
                  />
                )}
              </section>
              )}

              {/* 211: the balance as a numbered invoice, its receipt once paid */}
              {prev ? (
                <section className="rounded-[20px] bg-card p-4 flex flex-wrap items-center justify-between gap-3" data-testid="balance-invoice">
                  <div className="min-w-0 flex flex-col gap-1">
                    <span className="bw-body-sm font-semibold break-words">
                      {docNumber
                        ? docKind === 'receipt'
                          ? t('Receipt {number}', { number: docNumber })
                          : t('Invoice {number}', { number: docNumber })
                        : docKind === 'receipt'
                          ? t('Receipt')
                          : t('Invoice')}
                    </span>
                    <span className="bw-label-sm text-muted-foreground">
                      {noReceiptWhy ?? (sentInvoice?.issuedOn
                        ? t('Issued on {date}', { date: longDate(sentInvoice.issuedOn) })
                        : t('Sent before invoices had numbers. It gets one the next time you send it.'))}
                    </span>
                  </div>
                  {!noReceipt && (
                    <PillButton
                      size="sm"
                      variant="outline"
                      fullWidth={false}
                      loading={busy === 'pdf'}
                      icon={<Download className="w-4 h-4" />}
                      onClick={() => void downloadDoc()}
                    >
                      {docKind === 'receipt' ? t('Receipt PDF') : t('Invoice PDF')}
                    </PillButton>
                  )}
                </section>
              ) : asking ? (
                <p className="bw-body-sm text-muted-foreground" data-testid="balance-invoice-hint">
                  {t('Sending it makes it an invoice with the next number of your band’s own series.')}
                </p>
              ) : null}

              {plan.mode === 'paid' && !gap && (
                <p role="status" className="flex items-center gap-2 bw-body-sm">
                  {(!paid || isSettled(paid)) && <Check className="w-4 h-4 shrink-0" aria-hidden />}
                  {link?.balance_paid_at
                    ? t('Balance received on {date}. The gig is marked paid.', {
                        date: shortDate(link.balance_paid_at),
                      })
                    : t('Balance received. The gig is marked paid.')}
                </p>
              )}
              {gap && plan.mode === 'paid' && undo}
              {!gap && plan.mode === 'settle' && (
                <p role="status" className="bw-body-sm">
                  {t('Nothing left to pay. Mark the balance as received to mark the gig paid.')}
                </p>
              )}

              {/* What to check */}
              {issues.length > 0 && (
                <ul className="flex flex-col gap-2" aria-label={t('Before you send')}>
                  {issues.map(({ issue, view }) => (
                    <li
                      key={issue.code}
                      className={cn(
                        'rounded-[16px] px-4 py-3 flex flex-col gap-2 bw-body-sm',
                        issue.level === 'block' ? 'bg-destructive/15' : issue.level === 'warn' ? 'bg-accent/15' : 'bg-foreground/[0.06]',
                      )}
                    >
                      <span className="flex items-start gap-2">
                        {issue.level === 'info' ? (
                          <Info className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
                        ) : (
                          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
                        )}
                        <span>{view.text}</span>
                      </span>
                      {view.action && <span className="flex flex-wrap gap-2">{view.action}</span>}
                    </li>
                  ))}
                </ul>
              )}

              {asking && (
                <>
                  {/* Due date */}
                  <section className="flex flex-col gap-2">
                    <span className="bw-label-sm text-muted-foreground">{t('Due date')}</span>
                    <div className="flex flex-wrap gap-2" role="group" aria-label={t('Due date')}>
                      {gigDate && (
                        <>
                          <Selector size="md" selected={rule === 'event'} onClick={() => { touch(); setRule('event'); }}>
                            {t('On the gig day')}
                          </Selector>
                          <Selector size="md" selected={rule === 'after7'} onClick={() => { touch(); setRule('after7'); }}>
                            {t('7 days after')}
                          </Selector>
                          <Selector size="md" selected={rule === 'after14'} onClick={() => { touch(); setRule('after14'); }}>
                            {t('14 days after')}
                          </Selector>
                        </>
                      )}
                      <Selector
                        size="md"
                        selected={rule === 'custom'}
                        onClick={() => {
                          touch();
                          setRule('custom');
                          if (!customDate) setCustomDate(dueDate);
                        }}
                      >
                        {t('Pick a date')}
                      </Selector>
                    </div>
                    {rule === 'custom' ? (
                      <PillField label={t('Pay by')} type="date" value={customDate} onChange={(e) => { touch(); setCustomDate(e.target.value); }} />
                    ) : (
                      <span className="bw-body-sm">{t('Pay by {date}', { date: longDate(dueDate) })}</span>
                    )}
                  </section>

                  {/* Ways to pay */}
                  <section className="flex flex-col gap-2">
                    <span className="bw-label-sm text-muted-foreground">{t('Ways to pay')}</span>
                    <WayRow
                      label={t('Bank transfer')}
                      detail={setup.bank ? maskedBankAccount(settings ?? {}) || '' : t('Not set up')}
                      checked={ways.includes('bank') && setup.bank}
                      disabled={!setup.bank}
                      onChange={(on) => toggleWay('bank', on)}
                    />
                    <WayRow
                      label={t('Card · Stripe link')}
                      detail={setup.stripe ? t('Your Stripe payment link') : t('Not set up')}
                      checked={ways.includes('stripe') && setup.stripe}
                      disabled={!setup.stripe}
                      onChange={(on) => toggleWay('stripe', on)}
                    />
                    <WayRow
                      label={t('Cash')}
                      detail={t('On the day, or as you agree')}
                      checked={ways.includes('cash')}
                      onChange={(on) => toggleWay('cash', on)}
                    />
                    {ways.includes('cash') && (
                      <PillField
                        label={t('Cash note (optional)')}
                        placeholder={t('e.g. To the band leader after the soundcheck')}
                        maxLength={300}
                        value={cashNote}
                        onChange={(e) => { touch(); setCashNote(e.target.value); }}
                      />
                    )}
                    {(!setup.bank || !setup.stripe) && goPricing && !has('no_setup') && (
                      <PillButton size="sm" variant="outline" fullWidth={false} className="self-start" onClick={goPricing}>
                        {t('Set up payments')}
                      </PillButton>
                    )}
                  </section>

                  <PillField label={t('Note to the client (optional)')} maxLength={1000} value={note} onChange={(e) => { touch(); setNote(e.target.value); }} />

                  <p className="bw-body-sm text-muted-foreground">
                    {t('The client gets the same quote page, in {language}, with the balance and how to pay it. BandWith never takes payments.', {
                      language: langName,
                    })}
                  </p>

                  {/* Other ways to send */}
                  <div className="grid grid-cols-1 @min-[420px]:grid-cols-3 gap-2">
                    {plan.canEmail && (
                      <PillButton
                        size="md"
                        variant="outline"
                        loading={busy === 'whatsapp'}
                        disabled={!canSend}
                        icon={<MessageCircle className="w-4 h-4" />}
                        onClick={() => sendVia('whatsapp')}
                      >
                        {t('WhatsApp')}
                      </PillButton>
                    )}
                    <PillButton
                      size="md"
                      variant="outline"
                      loading={busy === 'copy'}
                      disabled={!canSend || !link}
                      icon={<Copy className="w-4 h-4" />}
                      onClick={() => sendVia('copy')}
                    >
                      {t('Copy link')}
                    </PillButton>
                    <PillButton
                      size="md"
                      variant="outline"
                      disabled={!link}
                      loading={busy === 'preview'}
                      icon={<Eye className="w-4 h-4" />}
                      onClick={() => void preview()}
                    >
                      {t('Preview')}
                    </PillButton>
                  </div>
                </>
              )}

              {(asking || plan.mode === 'blocked') && plan.mode !== 'blocked' && (
                <div className="flex flex-col gap-2 pt-2 border-t border-foreground/10">
                  <span className="bw-body-sm text-muted-foreground">{t('Got the money another way?')}</span>
                  <PillButton size="md" variant="outline" loading={busy === 'paid'} disabled={otherFar} icon={<Wallet className="w-4 h-4" />} onClick={() => void setPaid(true)}>
                    {t('Mark as paid')}
                  </PillButton>
                </div>
              )}

              {flash && (
                <p
                  role={flash.tone === 'error' ? 'alert' : 'status'}
                  className={cn('bw-body-sm', flash.tone === 'error' ? 'text-destructive' : 'text-foreground')}
                >
                  {flash.text}
                </p>
              )}
            </>
          )}
        </div>
      </BwSheet>
      {gap?.unsettled && gig && (
        <PaidPriceSheet key={`${gap.paid}/${gap.price}`} eventId={gig.id} gap={gap} title={snapshot.title} open={howMuch} onClose={() => setHowMuch(false)} money={gigMoney} onChanged={() => void readGig()} />
      )}
      <DepositReceivedSheet
        open={depositOpen}
        onClose={() => setDepositOpen(false)}
        quote={quote}
        zIndex={zIndex + 10}
        onOpenGig={onOpenGig}
        onChanged={(r) => {
          if (gig || r.eventId) {
            setGig((g) => ({
              ...(g ?? {
                id: r.eventId || '',
                status: 'confirmed',
                currency: null,
                event_date: null,
                fee: null,
                payment_status: null,
                deposit_amount: null,
                deposit_paid: false,
              }),
              id: r.eventId || g?.id || '',
              deposit_paid: r.received,
              deposit_amount: r.received && r.amount ? r.amount : g?.deposit_amount ?? null,
              payment_status: g?.payment_status === 'paid' ? 'paid' : r.received ? 'partial' : 'pending',
            }));
          }
          onChanged?.();
          // Not confirmed: the deposit step stays open, with its Try again / Open gig (it used to vanish with the message).
          // A lineup error stays on screen: its message would vanish with the step.
          if (r.received && r.confirmed && !r.lineupError) setDepositOpen(false);
        }}
      />
    </>
  );
};

function shortDate(iso?: string | null): string {
  if (!iso) return '';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? parseLocalDate(iso) : new Date(iso);
  return isNaN(d.getTime())
    ? ''
    : dateName(d, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
}
function longDate(ymd: string): string {
  const d = parseLocalDate(ymd);
  return isNaN(d.getTime())
    ? ymd
    : d.toLocaleDateString(intlLocale(), {
        weekday: 'short',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
}

const Row: React.FC<{ label: string; value: string; muted?: boolean }> = ({ label, value, muted }) => (
  <div className={cn('flex items-baseline justify-between gap-3', muted && 'text-muted-foreground')}>
    <dt className="min-w-0">{label}</dt>
    <dd className="tabular-nums shrink-0">{value}</dd>
  </div>
);

const WayRow: React.FC<{
  label: string;
  detail: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}> = ({ label, detail, checked, disabled, onChange }) => {
  const id = React.useId();
  return (
    <div className={cn('flex items-center justify-between gap-3 rounded-[16px] bg-card px-4 py-3', disabled && 'opacity-60')}>
      <label htmlFor={id} className="flex flex-col min-w-0 cursor-pointer">
        <span className="bw-label-sm">{label}</span>
        {detail && <span className="bw-body-sm text-muted-foreground truncate">{detail}</span>}
      </label>
      <Toggle id={id} checked={checked} disabled={disabled} onCheckedChange={(v) => onChange(!!v)} aria-label={label} />
    </div>
  );
};
