import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { isCancelledStatus } from '@/lib/eventStatus';
import { AlertTriangle, Check, Edit3, Info, RotateCcw } from '@/app/components/icons';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton, PillField, Selector } from '@/app/components/bw/Form';
import { dateName, useT, intlLocale, localDecimal } from '@/lib/i18n';
import { currencySymbol } from '@/lib/currency';
import { formatQuoteMoney, quoteDepositMoney, roundCents } from '@/lib/services/quoteMath';
import type { Quote } from '@/app/data/quotes';
import { getBalanceGig, getQuoteLinkState, type BalanceGigRow, type QuoteActivity } from '@/lib/services/quoteLinks';
import { useLoad } from '@/lib/loadState';
import { depositToCount } from '@/lib/paidAmount';
import { setKept } from '@/lib/services/gigPayment';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { amountKeys, parseAmount } from '@/lib/amount';
import { gigFromAcceptedQuote, recordQuoteDeposit, type DepositMethod, type QuoteDepositResult } from '@/lib/services/quotes';
import { ActionError } from '@/app/components/bw/SaveStatus';
import { clearQuoteConfirmFailed, markQuoteConfirmFailed } from '@/lib/quoteConfirmFailures';
import { useConfirm } from '@/app/components/bw/Sheets';
import { paymentOver } from '@/lib/paymentLimit';
import { quoteErrorText } from '@/lib/quoteSaveError';
import { SkeletonRows } from '@/app/components/ui/EmptyState';

/**
 * "Deposit received" of an accepted quote (migration 168, deposit tweaks).
 * Admins only. The admin says the deposit arrived and how (bank transfer,
 * cash, other): the gig records it (deposit_paid, amount, payment_status
 * 'partial', as payouts, readiness and analytics read it) and the shared
 * step confirms the gig when it can (the sheet says "confirmed" only when the
 * server does); a quote with no gig yet gets one first, with its lineup. The client's page then says the deposit was received. Undo puts
 * it back. BandWith never moves money.
 */
export interface DepositReceivedSheetProps {
  open: boolean;
  onClose: () => void;
  quote: Quote;
  /** The deposit changed: the caller refreshes (gig, quote list). */
  onChanged?: (result: QuoteDepositResult & { amount: number | null }) => void;
  /** Opens the gig as it is (a gig that cannot be confirmed from here: a retry would not help). */
  /** Opens the gig the sheet worked on: it passes the id it has (a retry may have made a new one). */
  onOpenGig?: (eventId: string) => void;
  zIndex?: number;
}


/** 306: when the deposit was last marked received (the quote's history), if it still is, and how it came. */
function depositReceived(activity: QuoteActivity[] | undefined): { at: string | null; method: DepositMethod | null } {
  let at: string | null = null;
  let method: DepositMethod | null = null;
  for (const a of activity ?? []) {
    if (a.kind === 'deposit_received') {
      at = a.created_at;
      method = a.body === 'transfer' || a.body === 'cash' || a.body === 'other' ? a.body : null;
    }
    if (a.kind === 'deposit_reopened') {
      at = null;
      method = null;
    }
  }
  return { at, method };
}

/** What came in of the deposit recorded: less than it when an admin said so. */
const cameIn = (g: BalanceGigRow | null): number => (g?.deposit_paid ? depositToCount(g.deposit_amount ?? 0, g) : g?.deposit_amount ?? 0);

/** M-1: confirmed, or already played. */
const isGigDone = (status: string | null | undefined): boolean => {
  const s = String(status || '').toLowerCase();
  return s === 'confirmed' || s === 'completed';
};

export const DepositReceivedSheet: React.FC<DepositReceivedSheetProps> = ({ open, onClose, quote, onChanged, onOpenGig, zIndex = 140 }) => {
  const t = useT();
  const [gig, setGig] = useState<BalanceGigRow | null>(null);
  const [receivedAt, setReceivedAt] = useState<string | null>(null);
  // 306: a recorded deposit opens as it is; Change opens the amount and the way it arrived.
  const [changing, setChanging] = useState(false);
  const [method, setMethod] = useState<DepositMethod>('transfer');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState<'save' | 'undo' | null>(null);
  const [flash, setFlash] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  // 142: the deposit is recorded but the gig is not confirmed: Try again confirms it.
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // H-1: the gig is not tentative (cancelled, say): Try again cannot fix it, Open gig can show it.
  const [unconfirmedOpen, setUnconfirmedOpen] = useState<string | null>(null);

  // Round 5: the deposit is recorded in the quote's currency (the RPC), so
  // the sheet names that one; the gig's only for a quote without one.
  const currency = (quote.currency || gig?.currency || 'EUR').toUpperCase();
  const money = useMemo(() => {
    const sym = currencySymbol(currency);
    return (v: number) => formatQuoteMoney(v, sym, intlLocale());
  }, [currency]);

  // The deposit the quote asks for (as the PDF and the client's page).
  const quoteDeposit = useMemo(() => quoteDepositMoney(quote), [quote]);

  // 182: the gig as it is, or "couldn't check": never a guess (not received, the quote's
  // share, "the gig is created") from a read that failed.
  const load = useLoad(
    async () => {
      const id = String(quote.id);
      const [g, history] = await Promise.all([
        getBalanceGig(id),
        // The day it was received is only a detail: without it the sheet still works.
        (async () => {
          try {
            return await getQuoteLinkState(id);
          } catch {
            return null;
          }
        })(),
      ]);
      if (g.error) throw g.error;
      const rec = depositReceived(history?.data?.activity);
      return { gig: g.data ?? null, receivedAt: rec.at, method: rec.method };
    },
    [open, quote.id],
    { enabled: open },
  );
  const loaded = load.status === 'ready';
  useEffect(() => {
    if (open) {
      setFlash(null);
      setUnconfirmed(false);
      setUnconfirmedOpen(null);
      setChanging(false);
    }
  }, [open, quote.id]);
  // Before the paint: the amount field shows up with its value in it, so what is typed at once stays.
  useLayoutEffect(() => {
    if (load.status !== 'ready') return;
    const g = load.data.gig;
    setGig(g);
    setReceivedAt(load.data.receivedAt);
    // Review L4: Change keeps the way it arrived (the sheet doesn't offer to change it).
    if (load.data.method) setMethod(load.data.method);
    const start = g?.deposit_amount && g.deposit_amount > 0 ? cameIn(g) : quoteDeposit;
    setAmount(start > 0 ? localDecimal(String(roundCents(start))) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load.status === 'ready' ? load.data : null]);

  const received = !!gig?.deposit_paid;
  const cancelled = isCancelledStatus(gig?.status);
  // The whole fee counts as received, whatever the deposit says: the balance is undone first.
  const paidInFull = (gig?.payment_status || '').toLowerCase() === 'paid';
  const value = parseAmount(amount);
  const total = Number(quote.total) || 0;
  const over = paymentOver(total, value);
  const tooMuch = t('That’s far more than the quote’s total. Check the amount.');
  const [confirmSheet, confirm] = useConfirm();

  const withoutLineup = (created: boolean) =>
    created
      ? t('Deposit recorded. The gig was created, but its lineup was not added: add the musicians in the gig.')
      : t('Deposit recorded. The gig is confirmed, but its lineup was not added: add the musicians in the gig.');

  const save = async (on: boolean) => {
    if (busy) return;
    // F11: more than the whole price is asked about first (tips, extra hours); far more is a slip.
    if (on && over && value !== cameIn(gig)) {
      if (over === 'far' || value == null) return;
      const sure = await confirm({
        title: t('More than the total?'),
        body: t('{amount} is more than the {total} of the quote. Save it if tips or extra hours are in it.', { amount: money(value), total: money(total) }),
        confirmLabel: t('Save anyway'),
        cancelLabel: t('Change the amount'),
        zIndex: zIndex + 20,
      });
      if (!sure) return;
    }
    setBusy(on ? 'save' : 'undo');
    setFlash(null);
    setUnconfirmed(false);
    setUnconfirmedOpen(null);
    const { data, error } = await recordQuoteDeposit(String(quote.id), { method, amount: on ? value : null, received: on });
    setBusy(null);
    if (error || !data) {
      const msg = (error as { message?: string } | null)?.message || '';
      setFlash({
        text: (error as { hint?: string } | null)?.hint === 'BW_PAYMENT_TOO_HIGH' ? quoteErrorText(error, '', t) : /cancelled/i.test(msg) ? t('The gig is canceled: there is no deposit to record.') : t('Could not save. Try again.'),
        tone: 'error',
      });
      return;
    }
    // The amount on record typed again over a smaller answer: for the database nothing changed, so the answer is said too.
    const answered = on && gig?.id && gig.kept_amount != null && value === gig.deposit_amount && cameIn(gig) !== value;
    if (answered && (await setKept(gig.id, value)).error) return setFlash({ text: t('Could not save. Try again.'), tone: 'error' });
    setChanging(false);
    if (on && !received) setReceivedAt(new Date().toISOString());
    if (!on) setReceivedAt(null);
    setGig((g) => ({
      ...(g ?? { id: data.eventId || '', status: 'confirmed', currency, event_date: quote.eventDate || null, fee: null, deposit_amount: null, payment_status: null }),
      id: data.eventId || g?.id || '',
      status: data.confirmed === true ? 'confirmed' : g?.status ?? null,
      deposit_paid: data.received,
      deposit_amount: on && value ? value : g?.deposit_amount ?? null,
      kept_amount: null,
      payment_status: g?.payment_status === 'paid' ? 'paid' : data.received ? 'partial' : 'pending',
    }));
    // A gig already played counts as confirmed for the caller too (it closes on that).
    onChanged?.({ ...data, confirmed: data.confirmed === true || isGigDone(gig?.status), amount: on ? value : null });
    if (!on) {
      setFlash({ text: t('Deposit marked as not received.'), tone: 'ok' });
      return;
    }
    if (data.lineupError) {
      if (data.confirmed === true) clearQuoteConfirmFailed(quote.id);
      setFlash({ text: withoutLineup(data.created), tone: 'error' });
      return;
    }
    // 142: "confirmed" only when the server says the gig is. M-1: a gig already played
    // (completed) counts as confirmed, as on the quote's Next steps.
    if (data.confirmed !== true && !isGigDone(gig?.status)) {
      setUnconfirmed(true);
      markQuoteConfirmFailed(quote.id);
      return;
    }
    clearQuoteConfirmFailed(quote.id);
    if (data.inviteError) return setFlash({ text: t('The gig is confirmed, but its lineup wasn’t told. Open the gig to try again.'), tone: 'error' });
    setFlash({
      text: data.created ? t('Deposit recorded. The gig was created from the quote and is confirmed.') : t('Deposit recorded. The gig is confirmed.'),
      tone: 'ok',
    });
  };

  // 142: Try again confirms the quote's gig (the shared step), and says so only once it is.
  const confirmGig = async () => {
    if (confirming) return;
    setConfirming(true);
    setFlash(null);
    const res = await gigFromAcceptedQuote(String(quote.id));
    setConfirming(false);
    // L-1: a failed Try again says so (it used to do nothing visible).
    if (res.error || !res.data) {
      setFlash({ text: t('Could not confirm the gig. Try again.'), tone: 'error' });
      return;
    }
    // H-1: only the server's "confirmed" counts (or a gig already played).
    if (res.data.confirmed !== true && !isGigDone(gig?.status)) {
      markQuoteConfirmFailed(quote.id, 'open');
      setUnconfirmedOpen(res.data.eventId || gig?.id || '');
      return;
    }
    setUnconfirmedOpen(null);
    clearQuoteConfirmFailed(quote.id);
    setUnconfirmed(false);
    setGig((g) => (g ? { ...g, id: res.data!.eventId || g.id, status: 'confirmed' } : g));
    onChanged?.({ eventId: res.data.eventId, received: true, confirmed: true, created: res.data.created, lineupError: res.data.lineupError, amount: gig?.deposit_amount ?? value });
    setFlash(
      res.data.lineupError
        ? { text: withoutLineup(res.data.created), tone: 'error' }
        : res.data.inviteError
        ? { text: t('The gig is confirmed, but its lineup wasn’t told. Open the gig to try again.'), tone: 'error' }
        : { text: t('Deposit recorded. The gig is confirmed.'), tone: 'ok' },
    );
  };

  const footer = !loaded ? undefined : received && changing ? (
    <div className="flex flex-col gap-2">
      <PillButton variant="primary" loading={busy === 'save'} disabled={value == null || over === 'far'} icon={<Check className="w-4 h-4" />} onClick={() => void save(true)}>
        {t('Save')}
      </PillButton>
      <PillButton variant="outline" loading={busy === 'undo'} icon={<RotateCcw className="w-4 h-4" />} onClick={() => void save(false)}>
        {t('Mark as not received')}
      </PillButton>
    </div>
  ) : received && cancelled ? paidInFull ? undefined : (
    // Given back after the gig was cancelled (302): it comes off; no amount is recorded on it.
    <PillButton variant="outline" loading={busy === 'undo'} icon={<RotateCcw className="w-4 h-4" />} onClick={() => void save(false)}>
      {t('Mark as not received')}
    </PillButton>
  ) : received && paidInFull && cameIn(gig) !== gig?.deposit_amount ? undefined : received ? (
    <PillButton variant="outline" icon={<Edit3 className="w-4 h-4" />} onClick={() => setChanging(true)}>
      {t('Change')}
    </PillButton>
  ) : cancelled ? undefined : (
    <BottomAction words={t('Mark received')} spoken={t('Mark deposit received')} loading={busy === 'save'} disabled={value == null || over === 'far'} icon={<Check />} onClick={() => void save(true)} />
  );

  return (
    <BwSheet open={open} onClose={onClose} closeLabel={t('Close sheet')} zIndex={zIndex} overline={t('Admin only')} title={received ? t('Deposit received') : t('Deposit')} footer={footer}>
      <div className="flex flex-col gap-4" aria-busy={!loaded}>
        {load.status === 'error' ? (
          <LoadFailed message={t('Couldn’t check the deposit')} onRetry={load.retry} />
        ) : !loaded ? (
          <SkeletonRows look="plain" count={3} />
        ) : (
          <>
            <section className="rounded-[20px] bg-card p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <span className="bw-label-sm text-muted-foreground">{t('Deposit')}</span>
              </div>
              <span className="text-[40px] leading-none font-bold tracking-[-0.02em] tabular-nums break-all">
                {money(received && !changing ? cameIn(gig) : value || 0)}
              </span>
              {received && !changing && (
                <span className="bw-label-md">
                  {receivedAt
                    ? t('Received · {date}', {
                        date: dateName(new Date(receivedAt), { month: 'short', day: 'numeric' }),
                      })
                    : t('Received')}
                </span>
              )}
              {quoteDeposit > 0 && !received && (
                <span className="bw-body-sm text-muted-foreground">{t('The quote asks for {amount}.', { amount: money(quoteDeposit) })}</span>
              )}
            </section>

            {cancelled && received ? (
              <p className="flex gap-2 bw-body-sm">
                <Info className="w-4 h-4 shrink-0 mt-0.5" />
                {paidInFull
                  ? t('The gig is canceled, and its balance is marked as paid. If you gave the money back, open Balance on the quote and tap Undo first.')
                  : t('The gig is canceled. If you gave the deposit back, mark it as not received: it leaves your money received.')}
              </p>
            ) : cancelled ? (
              <p role="alert" className="flex gap-2 bw-body-sm">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                {t('The gig is canceled: there is no deposit to record.')}
              </p>
            ) : received && !changing ? (
              <p className="bw-body-sm">{t(footer ? 'The client’s page says the deposit was received. Change it if the amount is different or it did not arrive.' : 'The client’s page says the deposit was received.')}</p>
            ) : (
              <>
                <PillField
                  label={t('Amount received')}
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(amountKeys(e.target.value))}
                  error={amount.trim() && value == null ? t('Enter an amount, like {example}.', { example: localDecimal('1250.50') }) : over === 'far' ? tooMuch : undefined}
                  trailing={<span className="bw-label-sm text-muted-foreground">{currency}</span>}
                />
                {!changing && (
                  <section className="flex flex-col gap-2">
                    <span className="bw-label-sm text-muted-foreground">{t('How it arrived')}</span>
                    <div className="flex flex-wrap gap-2">
                      <Selector size="md" selected={method === 'transfer'} onClick={() => setMethod('transfer')}>{t('Bank transfer')}</Selector>
                      <Selector size="md" selected={method === 'cash'} onClick={() => setMethod('cash')}>{t('Cash')}</Selector>
                      <Selector size="md" selected={method === 'other'} onClick={() => setMethod('other')}>{t('Other')}</Selector>
                    </div>
                  </section>
                )}
                <p className="flex gap-2 bw-body-sm text-muted-foreground">
                  <Info className="w-4 h-4 shrink-0 mt-0.5" />
                  {gig
                    ? t('The deposit shows as received in payouts, readiness and on the client’s page.')
                    : t('The gig is created from the quote, with its lineup. The client’s page says the deposit was received.')}
                  {/* Said before, not only after: money in is what makes the gig sure. */}
                  {!changing && !isGigDone(gig?.status) && <> <span data-testid="deposit-confirms" className="text-foreground">{t('This also confirms the gig.')}</span></>}
                </p>
              </>
            )}

            {unconfirmed && unconfirmedOpen === null && (
              <ActionError message={t('Deposit recorded. The gig is not confirmed yet.')} onRetry={() => void confirmGig()} retrying={confirming} />
            )}
            {unconfirmed && unconfirmedOpen !== null && (
              <ActionError
                // Never point at a button that is not there.
                message={onOpenGig && unconfirmedOpen ? t('Deposit recorded. The gig was not confirmed: open it to see why.') : t('Deposit recorded. The gig was not confirmed.')}
                action={onOpenGig && unconfirmedOpen ? { label: t('Open gig'), onClick: () => onOpenGig(unconfirmedOpen) } : undefined}
              />
            )}

            {flash && (
              <p role={flash.tone === 'error' ? 'alert' : 'status'} className={flash.tone === 'error' ? 'bw-body-sm text-destructive' : 'bw-body-sm'}>
                {flash.text}
              </p>
            )}
          </>
        )}
      </div>
      {confirmSheet}
    </BwSheet>
  );
};
