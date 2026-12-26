/**
 * 2.0 (the quote journey, Q5): a quote on its way to the client by email, kept on this device
 * from the tap on Send until the email has gone or the app has said why it didn't. An app closed
 * in between finishes it at the next opening (services/finishQuoteSend), once.
 *
 * One entry per account and quote: ids and facts of the quote, never the message.
 */
import type { Quote } from '@/app/data/quotes';

export interface UnfinishedSend {
  quoteId: string;
  bandId: string;
  kind: 'sent' | 'updated';
  /** The facts sent: a quote changed since is not sent in their place. */
  facts: string;
  /** When Send was tapped (this device's clock). */
  at: number;
  /**
   * Set right before the email is asked for: the version recorded as sent, and when the link's
   * last email went as the server had it. Another time there since: the email went.
   */
  asked?: { version: number; emailedBefore: string | null };
}

export const UNFINISHED_SENDS_PREFIX = 'bw:quote-sends:';
let owner = 'me';
export const setUnfinishedSendsOwner = (userId: string): void => {
  owner = userId;
};
const key = () => `${UNFINISHED_SENDS_PREFIX}${owner}`;

/** On window, once an earlier opening's sends are over: what waits on Home is read again. */
export const QUOTE_SENDS_FINISHED = 'bw:quote-sends-finished';

const read = (): Record<string, UnfinishedSend> => {
  try {
    const kept = JSON.parse(localStorage.getItem(key()) || '{}') as unknown;
    return kept && typeof kept === 'object' ? (kept as Record<string, UnfinishedSend>) : {};
  } catch {
    return {};
  }
};
const write = (kept: Record<string, UnfinishedSend>) => {
  try {
    if (Object.keys(kept).length) localStorage.setItem(key(), JSON.stringify(kept));
    else localStorage.removeItem(key());
  } catch {
    /* storage unavailable: as before, the quote says "Changed, client not told" */
  }
};

/** Sends started since the app opened: their own screen finishes them. */
const live = new Set<string>();

const word = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
/** What the client reads first. The same before and after a trip through the database. */
export const sendFacts = (q: Partial<Quote>): string =>
  JSON.stringify([
    word(q.eventDate).slice(0, 10), word(q.eventTimeStart).slice(0, 5), word(q.eventTimeEnd).slice(0, 5), word(q.venueName), word(q.venueCity),
    Math.round((Number(q.total) || 0) * 100), word(q.currency).toUpperCase(), word(q.clientEmail).toLowerCase(),
    word(q.validUntil).slice(0, 10), word(q.specialTerms), word(q.clientNotes),
  ]);

export function rememberSend(quote: Partial<Quote>, bandId: string | null | undefined, kind: UnfinishedSend['kind']): void {
  const quoteId = String(quote.id || '');
  if (!quoteId || !bandId || !word(quote.clientEmail)) return;
  live.add(quoteId);
  const kept = read();
  // The same send a step further (the save, then the sheet): what was asked already stays.
  const before = kept[quoteId];
  const facts = sendFacts(quote);
  kept[quoteId] = { quoteId, bandId, kind, facts, at: Date.now(), ...(before?.facts === facts && before.asked ? { asked: before.asked } : {}) };
  write(kept);
}
export function noteSendAsked(quoteId: string, asked: NonNullable<UnfinishedSend['asked']>): void {
  const kept = read();
  if (!kept[quoteId]) return;
  kept[quoteId] = { ...kept[quoteId], asked };
  write(kept);
}
export function forgetSend(quoteId: string | null | undefined): void {
  const kept = read();
  if (!quoteId || !kept[quoteId]) return;
  delete kept[quoteId];
  write(kept);
}
/** Left by an earlier opening of the app. */
export const unfinishedSends = (): UnfinishedSend[] => Object.values(read()).filter((s) => s?.quoteId && s.bandId && !live.has(s.quoteId));

/** Tests: the app opened again. */
export const reopenUnfinishedSends = (): void => live.clear();
