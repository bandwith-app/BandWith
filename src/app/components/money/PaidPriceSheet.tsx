import React, { useEffect, useRef, useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw';
import { useT } from '@/lib/i18n';
import { onAppResume } from '@/lib/appResume';
import { inLiveMode } from '@/lib/liveMode';
import { answeredGap, paidGap, PRICE_SAVED, type PaidGap } from '@/lib/paidAmount';
import { PAID_PRICE_PREFIX } from '@/lib/deviceAccount';
import { mostPaid } from '@/lib/paymentLimit';
import { isCancelledStatus } from '@/lib/eventStatus';
import { getEventPrivate } from '@/lib/services/eventPrivate';
import { clientMoneyOf, noteStillToCollect, settleOwed } from '@/lib/services/gigPayment';
import { AmountChoice, useAmountChoice } from './AmountChoice';
import { overviewMoney } from './MoneyOverviewCards';
import { useMarkPaid } from './useMarkPaid';

/** The same two amounts are asked about once on this device; the gig keeps saying it. */
const askedKey = (eventId: string) => `${PAID_PRICE_PREFIX}${eventId}`;
const amounts = (g: PaidGap) => `${g.paid}/${g.price}`;
const wasAsked = (eventId: string, g: PaidGap): boolean => {
  try {
    const last = localStorage.getItem(askedKey(eventId));
    if (!g.answered) return last === amounts(g);
    // Answered at this price, or at a lower one: only a price that goes further under it is a new question.
    const [paid, price] = (last ?? '').split('/').map(Number);
    return last !== null && paid === g.paid && g.price >= price;
  } catch {
    return false;
  }
};
const noteAsked = (eventId: string, g: PaidGap) => {
  try {
    localStorage.setItem(askedKey(eventId), amounts(g));
  } catch {
    /* asked again next time */
  }
};

interface AskProps {
  eventId: string;
  gap: PaidGap;
  /** The gig, said over the question: it can come from a save made earlier with no signal. */
  title?: string | null;
  open: boolean;
  onClose: () => void;
  money: (n: number) => string;
  onChanged?: () => void;
}

/**
 * The price of a gig already marked paid isn't what was paid (338). Raised: is the rest still to collect.
 * Lowered: how much did the client pay (the price was often typed wrong and put right), a deposit over the price too.
 */
export const PaidPriceSheet: React.FC<AskProps> = (props) => (props.gap.owed ? <RestSheet {...props} /> : <HowMuchSheet {...props} />);

const RestSheet: React.FC<AskProps> = ({ eventId, gap, title, open, onClose, money, onChanged }) => {
  const t = useT();
  const payment = useMarkPaid(onChanged);
  const busy = payment.busy === eventId;
  return (
    <BwSheet
      open={open}
      onClose={onClose}
      closeLabel={t('Close sheet')}
      zIndex={180}
      overline={title || undefined}
      title={t('{paid} was paid. Is the other {rest} still to collect?', { paid: money(gap.paid), rest: money(gap.owed) })}
      footer={
        <div className="flex flex-col gap-2">
          <PillButton
            variant="primary"
            disabled={busy}
            onClick={() => {
              void noteStillToCollect(eventId, gap.price).catch(() => undefined);
              onClose();
            }}
          >
            {t('Yes, still to collect')}
          </PillButton>
          <PillButton variant="outline" loading={busy} disabled={!payment.online} onClick={() => void payment.said(eventId, gap.price).then((ok) => ok && onClose())}>
            {t('No, it’s all paid')}
          </PillButton>
        </div>
      }
    >
      <p className="bw-body-md text-muted-foreground" data-testid="paid-price">
        {payment.online ? t('The price of this gig went up after the client paid.') : t('Needs internet: you’re offline.')}
      </p>
    </BwSheet>
  );
};

const HowMuchSheet: React.FC<AskProps> = ({ eventId, gap, title, open, onClose, money, onChanged }) => {
  const t = useT();
  const payment = useMarkPaid(onChanged);
  const choice = useAmountChoice({
    options: [
      { label: t('Its price now'), value: gap.price },
      { label: gap.answered ? t('The answer you have now') : t('What was marked as paid'), value: gap.paid },
    ],
    // Only a deposit came in: more than that is no answer.
    ...(gap.onlyDeposit ? { max: gap.most ?? gap.paid, tooMuch: t('The client had paid {amount}.', { amount: money(gap.most ?? gap.paid) }) }
      : gap.price > 0 ? { max: Math.max(mostPaid(gap.price)!, gap.paid), tooMuch: t('That’s far more than the price. Check the amount.') } : {}),
  });
  return (
    <BwSheet
      open={open}
      onClose={onClose}
      closeLabel={t('Close sheet')}
      zIndex={180}
      overline={title || undefined}
      title={t('How much did the client pay?')}
      footer={
        <PillButton
          variant="primary"
          loading={payment.busy === eventId}
          disabled={choice.value == null || !payment.online}
          onClick={() => void payment.said(eventId, choice.value!).then((ok) => {
            if (!ok) return;
            noteAsked(eventId, { ...gap, paid: choice.value! });
            onClose();
          })}
        >
          {t('Save')}
        </PillButton>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="bw-body-md text-muted-foreground" data-testid="paid-price">
          {t(gap.answered ? 'The client had paid {paid}, the price is now {price}.' : '{paid} was marked as paid, the price is now {price}.', { paid: money(gap.paid), price: money(gap.price) })}
        </p>
        <AmountChoice label={t('How much did the client pay?')} choice={choice} money={money} />
        {!payment.online && <p className="bw-body-sm text-muted-foreground">{t('Needs internet: you’re offline.')}</p>}
      </div>
    </BwSheet>
  );
};

/** Asks right after a price was saved, from any screen. Closed without an answer, the gig and Money keep saying it. */
export const PaidPriceHost: React.FC<{ gigOf?: (eventId: string) => { title?: string | null; currency?: string | null; status?: string | null } | undefined }> = ({ gigOf }) => {
  const [ask, setAsk] = useState<{ eventId: string; gap: PaidGap } | null>(null);
  const [open, setOpen] = useState(false);
  const last = useRef(0);
  const gigs = useRef(gigOf);
  gigs.current = gigOf;
  // An answer that couldn't be written again (a gig marked paid, called off) goes as soon as it can: now, with the
  // signal, and when the app comes back to the front.
  useEffect(() => {
    const settle = () => void settleOwed().catch(() => undefined);
    settle();
    window.addEventListener('online', settle);
    const off = onAppResume(settle);
    return () => {
      window.removeEventListener('online', settle);
      off();
    };
  }, []);
  useEffect(() => {
    const saved = (e: Event) => {
      const eventId = (e as CustomEvent<{ eventId?: string }>).detail?.eventId;
      if (!eventId) return;
      const turn = ++last.current;
      void getEventPrivate([eventId]).then(async ({ data }) => {
        const row = data[0]?.private;
        // A member's own save, no signal, or a database before 338: nothing to ask.
        if (!row || row.paid_amount === undefined) return;
        const client = { ...(await clientMoneyOf(eventId, row)), cancelled: isCancelledStatus(gigs.current?.(eventId)?.status) };
        // An answer stays until another one is saved: here it is only asked about.
        const gap = answeredGap(client) ?? paidGap(client);
        if (turn !== last.current) return;
        // Said already at this price, on any device.
        if (gap?.owed && client.saidAt === gap.price) return;
        // Nothing opens over a gig being played; its page says it.
        if (!gap || !(gap.owed || gap.unsettled) || wasAsked(eventId, gap) || inLiveMode()) return;
        noteAsked(eventId, gap);
        setAsk({ eventId, gap });
        setOpen(true);
      }, () => undefined);
    };
    window.addEventListener(PRICE_SAVED, saved);
    return () => window.removeEventListener(PRICE_SAVED, saved);
  }, []);
  if (!ask) return null;
  return (
    <PaidPriceSheet
      key={`${ask.eventId}:${amounts(ask.gap)}`}
      {...ask}
      title={gigOf?.(ask.eventId)?.title}
      open={open}
      onClose={() => setOpen(false)}
      money={(n) => overviewMoney(n, gigOf?.(ask.eventId)?.currency ?? null)}
    />
  );
};
