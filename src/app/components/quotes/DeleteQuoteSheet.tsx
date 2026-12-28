import React, { useEffect, useState } from 'react';
import type { Quote } from '@/app/data/quotes';
import { ArrowUpRight } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { BwSheet } from '@/app/components/bw/Screen';
import { DeleteChatSheet } from '@/app/components/chat/DeleteChatSheet';
import { currencySymbol } from '@/lib/currency';
import { intlLocale, useT } from '@/lib/i18n';
import { formatQuoteMoney } from '@/lib/services/quoteMath';
import { quoteDeleteFacts, type QuoteDeleteFacts } from '@/lib/services/quoteDelete';

/** No answer by now: asked all the same, with what is always true. The server refuses a quote with money. */
const WAIT = 3000;

/**
 * "Delete this quote" says what goes with it: the client's page, the date it held. With money recorded it isn't
 * deleted (352), and the way out is said: the payment first, or the gig.
 */
export const DeleteQuoteSheet: React.FC<{
  quote: Quote | null;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  onOpenGig?: (eventId: string) => void;
}> = ({ quote, deleting, onCancel, onConfirm, onOpenGig }) => {
  const t = useT();
  const id = quote ? String(quote.id) : null;
  const [read, setRead] = useState<{ id: string; facts: QuoteDeleteFacts | null } | null>(null);
  useEffect(() => {
    setRead(null);
    if (!id) return;
    let on = true;
    const say = (facts: QuoteDeleteFacts | null) => {
      if (on) setRead((r) => r ?? { id, facts });
    };
    const late = setTimeout(() => say(null), WAIT);
    void quoteDeleteFacts(id).then(({ data }) => say(data), () => say(null));
    return () => {
      on = false;
      clearTimeout(late);
    };
  }, [id]);

  const facts = read?.id === id ? read.facts : null;
  const label = quote ? quote.quoteNumber || quote.eventTitle || quote.clientName || t('this quote') : '';
  const money = facts?.money ?? null;
  const client = quote?.clientName?.trim();
  const lines = !facts
    ? [t('The quote and its tentative date in the calendar are deleted. A gig already confirmed from it stays. The client’s link stops working.')]
    : [
        ...(facts.clientHasIt
          ? [client ? t('{name}’s link stops working: the quote, the answer and the messages go for them too.', { name: client }) : t('The client’s link stops working: the quote, the answer and the messages go for them too.')]
          : []),
        ...(facts.gig ? [facts.gig.stays ? t('The gig stays, without its quote.') : t('Its tentative date leaves the calendar.')] : []),
      ];
  return (
    <>
      <DeleteChatSheet
        open={!!quote && read?.id === id && !money}
        title={t('Delete {label}?', { label })}
        body={[...lines, t('This can’t be undone.')].join(' ')}
        confirmLabel={t('Delete quote')}
        deleting={deleting}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />
      <BwSheet
        open={!!quote && !!money}
        onClose={onCancel}
        closeLabel={t('Close')}
        zIndex={200}
        overline={label}
        title={t('This quote has money on it')}
        footer={
          onOpenGig && facts?.gig ? (
            <PillButton variant="outline" onClick={() => onOpenGig(facts.gig!.id)}>
              {t('Open gig')}
              <ArrowUpRight className="w-4 h-4" aria-hidden />
            </PillButton>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-3 bw-body-md" data-testid="quote-has-money">
          <p>
            {money && money.amount > 0
              ? t('{amount} is recorded as received, so the quote isn’t deleted.', { amount: formatQuoteMoney(money.amount, currencySymbol(money.currency || quote?.currency || 'USD'), intlLocale()) })
              : t('A payment is recorded, so the quote isn’t deleted.')}
          </p>
          <p>{t('If the money never came or went back, take the payment off the quote first.')}</p>
          <p>{t('If the night is off, cancel the gig: the quote and what came in stay on record.')}</p>
        </div>
      </BwSheet>
    </>
  );
};
