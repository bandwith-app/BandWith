/**
 * 2.0 (the quote journey, Q5): the admin pressed Send and the app was closed before the end. At
 * the next opening the same send goes on from where it was: never a second version (the publish
 * names the version it read, and the same content is no new one), never a second email (the
 * server's own time of the last email tells whether it went).
 *
 * It sends only what was pressed: a quote changed since, answered, expired, given to another
 * client, or one the share sheet would refuse is left as it is, and its state says so.
 */
import { docLanguageFor } from '@/lib/i18n/docLanguage';
import { isSurelyOver } from '@/lib/gigTiming';
import { onDeviceAccountLeaves, sameAccount } from '@/lib/deviceAccount';
import { isQuoteExpired } from '@/lib/quoteExpiry';
import { outdatedProposalOption, unpricedProposalOption } from '@/lib/quoteOptionFloor';
import { signalsOf } from '@/lib/quoteTurn';
import { forgetSend, noteSendAsked, sendFacts, unfinishedSends, type UnfinishedSend } from '@/lib/unfinishedSends';
import {
  awaitingNewRecipient,
  getQuoteEmailWait,
  getQuoteLinkState,
  lastQuoteEmailAt,
  markQuoteLinkSent,
  publishClientVersion,
  QUOTE_EMAIL_NOT_SENT,
  sendQuoteEmail,
  undoQuoteLinkEmailSend,
} from '@/lib/services/quoteLinks';
import { dbQuoteToAppQuote, getQuote } from '@/lib/services/quotes';

/** Longer ago, the state on the quote is enough: nobody expects an email of last week. */
const TOO_OLD_MS = 3 * 24 * 60 * 60 * 1000;

export type FinishedSend =
  /** It went now. */
  | { result: 'sent'; quoteId: string; name: string }
  /** It didn't: the quote reads "Not sent yet" or "Changed, client not told". */
  | { result: 'failed'; quoteId: string; name: string }
  /** Nothing to say: it had gone, or it is not to be sent any more. */
  | { result: 'nothing'; quoteId: string }
  /** No signal: it is tried again. */
  | { result: 'later'; quoteId: string };

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

async function finish(send: UnfinishedSend, bandName: string): Promise<FinishedSend> {
  const { quoteId, bandId } = send;
  const done = (r: FinishedSend) => {
    if (r.result !== 'later') forgetSend(quoteId);
    return r;
  };
  const nothing = () => done({ result: 'nothing', quoteId });
  if (Date.now() - send.at > TOO_OLD_MS) return nothing();
  const read = await getQuote(quoteId);
  if (!read.data) return (read.error as { code?: string } | null)?.code === 'PGRST116' ? nothing() : { result: 'later', quoteId };
  const quote = dbQuoteToAppQuote(read.data);
  const name = quote.clientName || quote.clientEmail || '';
  if (sendFacts(quote) !== send.facts || ['ACCEPTED', 'DECLINED', 'ARCHIVED'].includes(quote.status)) return nothing();
  if (isQuoteExpired(quote.status, quote.validUntil) || isSurelyOver({ date: quote.eventDate, start: quote.eventTimeStart, end: quote.eventTimeEnd, band: bandId })) return nothing();
  if (unpricedProposalOption(quote) >= 0 || outdatedProposalOption(quote) >= 0) return nothing();
  const state = await getQuoteLinkState(quoteId);
  if (!state.data) return { result: 'later', quoteId };
  const { link, activity } = state.data;
  if (link && (link.revoked_at || link.status === 'accepted' || link.status === 'declined')) return nothing();
  if (send.asked) {
    // Asked for already: the server's own time says whether it went.
    if ((await lastQuoteEmailAt(quoteId)) !== send.asked.emailedBefore) return nothing();
  }
  // Sent from somewhere else since: that is the send. Told by what the client has, never by the time: this phone's clock can be off.
  const out = !send.asked && !!link && link.status !== 'draft' && !awaitingNewRecipient(link, activity);
  if (out && send.kind === 'sent') return nothing();
  const pub = await publishClientVersion(quote, bandId, bandName, link && link.status !== 'draft' ? link.lang : docLanguageFor(quote.clientEmail || quote.clientName), link?.token ?? null, link?.version ?? 0);
  if (!pub.data) return navigator.onLine === false ? { result: 'later', quoteId } : done({ result: 'failed', quoteId, name });
  if (out && pub.data.version === link!.version && !signalsOf(link, activity, null, null).changed && activity.some((a) => (a.kind === 'sent' || a.kind === 'resent') && a.version === link!.version)) return nothing();
  const linkId = link?.token === pub.data.token ? link.id : undefined;
  const wait = await getQuoteEmailWait(quoteId, linkId);
  if (wait > 0) await pause(wait);
  // Recorded before the app was closed: not twice.
  const version = pub.data.version;
  if (send.asked?.version !== version || !activity.some((a) => (a.kind === 'sent' || a.kind === 'resent') && a.version === version)) {
    noteSendAsked(quoteId, { version, emailedBefore: await lastQuoteEmailAt(quoteId) });
    const recorded = await markQuoteLinkSent(quoteId, 'sent', 'email', { token: pub.data.token, version });
    if (recorded.error) return done({ result: 'failed', quoteId, name });
  }
  let sent = await sendQuoteEmail(quoteId, send.kind, linkId);
  if (!sent.ok && sent.code === 'too_soon') {
    await pause((sent.retryAfter || 60) * 1000);
    sent = await sendQuoteEmail(quoteId, send.kind, linkId);
  }
  if (sent.ok) return done({ result: 'sent', quoteId, name });
  // Nothing went out: the send recorded for it is taken back, as on the share sheet.
  if (QUOTE_EMAIL_NOT_SENT.has(sent.code ?? '')) {
    await undoQuoteLinkEmailSend(quoteId, version);
    return done({ result: 'failed', quoteId, name });
  }
  // No answer that says so: asked again at the next opening, if the server says it never went.
  return { result: 'later', quoteId };
}

let running: Promise<FinishedSend[]> | null = null;
// The next account finishes its own, and is told nothing of this one's.
onDeviceAccountLeaves(() => {
  running = null;
});
/** Every send an earlier opening left, one after the other. A call while it runs gets the same answer. */
export function finishQuoteSends(bandNames: Record<string, string>): Promise<FinishedSend[]> {
  if (running) return running;
  const same = sameAccount();
  const run = (async () => {
    const out: FinishedSend[] = [];
    for (const send of unfinishedSends()) {
      if (!same()) break;
      // Only for the bands this account runs.
      if (!bandNames[send.bandId]) continue;
      out.push(await finish(send, bandNames[send.bandId]).catch((): FinishedSend => ({ result: 'later', quoteId: send.quoteId })));
    }
    return out;
  })().finally(() => {
    if (running === run) running = null;
  });
  running = run;
  return run;
}
