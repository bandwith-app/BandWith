/**
 * The message that goes with the client's link says what their page says now: a quote to answer, the one they accepted
 * with what is paid and what is left, or a change that waits for their yes or no. Same rows as the page, the PDF and the email.
 */
import type { Quote } from '@/app/data/quotes';
import { currencySymbol } from '@/lib/currency';
import { parseLocalDate } from '@/lib/dates';
import { dateName, intlLocale, loadLocale, type Locale } from '@/lib/i18n';
import { quoteMoneyIn } from '@/lib/quoteMoneyIn';
import { clientLinkMessage, quoteLinkUrl, type AcceptedNow, type ClientQuoteSnapshot, type QuoteLinkRow } from './quoteLinks';
import { formatQuoteMoney } from './quoteMath';
import { readQuoteMoneyRows, type QuoteMoneyRows } from './quoteMoneyRows';

type From = { bandName: string; signer?: string | null };

const wordsOf = (snap: Partial<ClientQuoteSnapshot>, lang: Locale) => ({
  money: (n: number) => formatQuoteMoney(n, currencySymbol(snap.currency || 'USD'), intlLocale(lang)),
  day: (ymd: string) => dateName(parseLocalDate(ymd), { day: 'numeric', month: 'long', year: 'numeric' }, lang),
});

/** What they accepted (their page keeps it whatever was edited since) and the money on it. `rows` not read: no sum but the total. */
export function acceptedMessage(quote: Partial<Quote>, link: Pick<QuoteLinkRow, 'token' | 'accepted_snapshot'>, snapshot: ClientQuoteSnapshot, rows: QuoteMoneyRows | null | undefined, lang: Locale, from: From): string {
  const snap = { ...snapshot, ...(link.accepted_snapshot ?? {}) };
  const { money, day } = wordsOf(snap, lang);
  const came = rows ? quoteMoneyIn(snap.total, snap.currency, snap.deposit?.amount ?? 0, rows.gig, rows.link) : null;
  const now: AcceptedNow = {
    paid: came && came.deposit + came.other > 0 && came.state !== 'closed' ? money(came.deposit + came.other) : null,
    full: came?.state === 'paid',
    // A balance they were sent is what the page asks for; else the deposit, while nothing came in.
    left: came && (came.state === 'part' || (came.state === 'open' && came.bank !== undefined)) ? money(came.left) : null,
    leftBy: came?.dueDate ? day(came.dueDate) : null,
    deposit: came?.state === 'open' && came.bank === undefined && snap.deposit ? money(snap.deposit.amount) : null,
    depositBy: snap.deposit?.dueDate ? day(snap.deposit.dueDate) : null,
  };
  return clientLinkMessage({ ...quote, eventDate: snap.date ?? quote.eventDate }, { ...from, url: quoteLinkUrl(link.token), lang, kind: 'sent', total: money(snap.total), now });
}

/** The change they haven't answered. Its money not read: no sum but the total. */
export async function changeMessage(quote: Partial<Quote>, link: QuoteLinkRow, from: From): Promise<string> {
  await loadLocale(link.lang).catch(() => undefined);
  const [was, next] = [link.accepted_snapshot, link.change!.snapshot];
  const { money, day } = wordsOf(next, link.lang);
  const m = await readQuoteMoneyRows(quote).then((r) => quoteMoneyIn(next.total, next.currency || 'USD', next.deposit?.amount ?? 0, r.gig, r.link, true)).catch(() => null);
  const came = m && (m.state === 'part' || m.state === 'paid') ? m : null;
  return clientLinkMessage(
    { ...quote, eventDate: was?.date ?? quote.eventDate },
    {
      ...from, url: quoteLinkUrl(link.token), lang: link.lang, kind: 'updated', total: next.totalLabel,
      change: {
        samePrice: !!was && was.total === next.total,
        paid: came ? money(came.deposit + came.other) : null,
        left: came && came.left > 0 ? money(came.left) : null,
        day: next.date && next.date !== was?.date ? day(next.date) : null,
      },
    },
  );
}
