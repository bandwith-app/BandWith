import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Copy, Mail, MessageCircle } from '@/app/components/icons';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { PillButton } from '@/app/components/bw/Form';
import { BwSheet, Card } from '@/app/components/bw/Screen';
import { SendChannels, type SendChannel } from '@/app/components/bw/SendChannels';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import type { Quote } from '@/app/data/quotes';
import { dateName, intlLocale, loadLocale, useT } from '@/lib/i18n';
import { currencySymbol } from '@/lib/currency';
import { openExternal } from '@/lib/nativeFiles';
import { parseLocalDate } from '@/lib/dates';
import { quoteMoneyIn } from '@/lib/quoteMoneyIn';
import { useAlive } from '@/lib/useAlive';
import { whatsappUrl } from '@/lib/whatsapp';
import { formatQuoteMoney } from '@/lib/services/quoteMath';
import { readQuoteMoneyRows } from '@/lib/services/quoteMoneyRows';
import { clientLinkMessage, markQuoteLinkSent, quoteLinkUrl, sendQuoteEmail, type QuoteChannel, type QuoteLinkRow } from '@/lib/services/quoteLinks';
import { askQuoteChange, changeRow, findFirstQuote, refusalText, replaceFirstQuote, replaceRefusalText, settleQuoteChange, type FirstQuote, type PreparedChange } from '@/lib/services/quoteChange';
import { pageChanges, type PageChange } from '@/quote/changes';

/** What changes, a row each: what they accepted, then what it would be. */
export const ChangeRows: React.FC<{ changes: PageChange[]; currency: string }> = ({ changes, currency }) => {
  const t = useT();
  return (
    <dl className="flex flex-col" data-testid="quote-change-rows">
      {changes.map((c, i) => {
        const row = changeRow(c, t, currency);
        return (
          <div key={row.key} data-large-stack className={`flex items-baseline justify-between gap-3 py-2 min-w-0 ${i > 0 ? 'border-t border-border' : ''}`}>
            <dt className="bw-body-sm text-muted-foreground shrink-0">{row.name}</dt>
            {row.now === null ? (
              <dd className="bw-label-md text-right">{t('Changed')}</dd>
            ) : (
              <dd className="flex flex-wrap items-baseline justify-end gap-x-2 gap-y-0.5 text-right min-w-0">
                <span className="bw-body-md text-muted-foreground [overflow-wrap:anywhere]">{row.was}</span>
                <span className="inline-flex items-baseline gap-2 min-w-0">
                  <ArrowRight className="w-3.5 h-3.5 shrink-0 self-center" aria-label={t('now')} />
                  <span className="bw-label-md [overflow-wrap:anywhere]">{row.now}</span>
                </span>
              </dd>
            )}
          </div>
        );
      })}
    </dl>
  );
};

/** The email of the question, and its line in the history. False: it didn't go out. */
async function emailChange(quoteId: string, sent: { token?: string | null; version?: number | null }): Promise<boolean> {
  const { ok } = await sendQuoteEmail(quoteId, 'updated');
  if (ok) await markQuoteLinkSent(quoteId, 'sent', 'email', sent);
  return ok;
}

export type ChangeOutcome = { how: 'asked'; emailed: boolean | null } | { how: 'said' } | { how: 'moved' } | null;

/**
 * An accepted quote was changed in the editor: nothing is saved until the person has seen what the client will be
 * asked. The quote and its gig stay as accepted until they say yes.
 */
export const QuoteChangeSheet: React.FC<{ change: PreparedChange | null; onDone: (outcome: ChangeOutcome) => void }> = ({ change, onDone }) => {
  const t = useT();
  const alive = useAlive();
  const [busy, setBusy] = useState<'ask' | 'said' | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The words stay while the sheet closes.
  const last = useRef(change);
  if (change) last.current = change;
  const c = change ?? last.current;
  useEffect(() => setError(null), [change]);
  if (!c) return null;
  const email = String(c.next.clientEmail || '').trim();
  const run = async (how: 'ask' | 'said') => {
    if (busy) return;
    setBusy(how);
    setError(null);
    const r = await askQuoteChange(c, how === 'said');
    if (!r.ok) {
      if (alive.current) setBusy(null);
      if (r.why === 'moved') return onDone({ how: 'moved' });
      setError(refusalText(r.why ?? 'failed', t));
      return;
    }
    const emailed = how === 'ask' && email ? await emailChange(String(c.base.id), r) : null;
    if (alive.current) setBusy(null);
    onDone(how === 'said' ? { how: 'said' } : { how: 'asked', emailed });
  };
  return (
    <BwSheet
      open={!!change}
      onClose={() => !busy && onDone(null)}
      title={c.linkOff ? t('Did the client say yes to the change?') : t('Ask the client about the change?')}
      closeLabel={t('Cancel')}
      tone="light"
      zIndex={180}
      portal
      footer={
        <div className="flex flex-col gap-2">
          {!c.linkOff && (
            <BottomAction
              words={t('Ask')}
              tells
              about={email ? t('By email, to {email}', { email }) : t('On their page: you send them the link next')}
              spoken={t('Ask the client about the change')}
              loading={busy === 'ask'}
              disabled={!!busy}
              onClick={() => void run('ask')}
            />
          )}
          <PillButton variant={c.linkOff ? 'primary' : 'outline'} loading={busy === 'said'} disabled={!!busy} onClick={() => void run('said')} className="h-auto min-h-14 py-3 whitespace-normal leading-tight">
            {t('Already agreed')}
          </PillButton>
        </div>
      }
    >
      <div className="flex flex-col gap-3" data-testid="quote-change-sheet">
        <ChangeRows changes={c.changes} currency={String(c.snapshot.currency || c.base.currency || 'USD')} />
        <p className="bw-body-md text-muted-foreground">{t('Until they say yes, the quote and the gig stay as they accepted them. The money received stays counted.')}</p>
        {c.waiting && <p className="bw-body-md">{t('This takes the place of the change they haven’t answered yet.')}</p>}
        {c.linkOff && <p className="bw-body-md">{t('The client’s link is turned off, so you can’t ask them there. If the change matters to them, tell them yourself.')}</p>}
        {error && <p role="alert" className="bw-body-md font-bold">{error}</p>}
      </div>
    </BwSheet>
  );
};

/** On the quote: the change the client hasn't answered, and the ways on. */
export const PendingChange: React.FC<{
  quote: Quote;
  link: QuoteLinkRow;
  /** It went out since it was asked (email, message, copied link). */
  sent: boolean;
  bandName: string;
  signer?: string | null;
  /** Answered, taken back or sent: the page is read again. */
  onChanged: (settled: boolean) => void;
  notify?: (text: string, tone?: 'ok' | 'error') => void;
}> = ({ quote, link, sent, bandName, signer, onChanged, notify }) => {
  const t = useT();
  const alive = useAlive();
  const [busy, setBusy] = useState<string | null>(null);
  const change = link.change!;
  const changes = useMemo(() => pageChanges(link.accepted_snapshot ?? {}, change.snapshot), [link.accepted_snapshot, change.snapshot]);
  const client = (quote.clientName || '').trim();
  const email = (quote.clientEmail || '').trim();
  const at = { token: link.token, version: link.version };

  const words = async () => {
    await loadLocale(link.lang).catch(() => undefined);
    const [was, next] = [link.accepted_snapshot, change.snapshot];
    const currency = next.currency || quote.currency || 'USD';
    // As the change's PDF, page and email say it. Not read: no sum is named.
    const m = await readQuoteMoneyRows(quote).then((r) => quoteMoneyIn(next.total, currency, next.deposit?.amount ?? 0, r.gig, r.link, true)).catch(() => null);
    const sum = (n: number) => formatQuoteMoney(n, currencySymbol(currency), intlLocale(link.lang));
    const came = m && (m.state === 'part' || m.state === 'paid') ? m : null;
    const day = next.date && next.date !== was?.date ? next.date : null;
    return clientLinkMessage(
      { ...quote, eventDate: was?.date ?? quote.eventDate },
      {
        bandName, url: quoteLinkUrl(link.token), lang: link.lang, kind: 'updated', total: next.totalLabel, signer,
        change: {
          samePrice: !!was && was.total === next.total,
          paid: came ? sum(came.deposit + came.other) : null,
          left: came && came.left > 0 ? sum(came.left) : null,
          day: day ? dateName(parseLocalDate(day), { day: 'numeric', month: 'long', year: 'numeric' }, link.lang) : null,
        },
      },
    );
  };
  const send = async (channel: QuoteChannel) => {
    if (busy) return;
    setBusy(channel);
    try {
      if (channel === 'email') {
        const ok = await emailChange(quote.id, at);
        notify?.(ok ? t('Email sent.') : t('The email didn’t go out. Try again, or send the link another way.'), ok ? 'ok' : 'error');
        if (!ok) return;
      } else {
        if (channel === 'whatsapp') await openExternal(whatsappUrl(quote.clientPhone || '', await words(), quote.bandId));
        else {
          await navigator.clipboard.writeText(quoteLinkUrl(link.token));
          notify?.(t('Link copied.'));
        }
        await markQuoteLinkSent(quote.id, 'sent', channel, at);
      }
      onChanged(false);
    } catch {
      notify?.(channel === 'copy' ? t('Could not copy the link.') : t('Could not open WhatsApp.'), 'error');
    } finally {
      if (alive.current) setBusy(null);
    }
  };
  const settle = async (how: 'accept' | 'decline' | 'withdraw') => {
    if (busy) return;
    setBusy(how);
    const r = await settleQuoteChange(quote.id, how, change.version);
    if (alive.current) setBusy(null);
    if (!r.done) {
      notify?.(r.reason === 'stale' ? t('The quote or the gig changed since you asked, so the change can’t go in. Take it back and change the quote again.') : r.reason === 'changed' ? t('The client answered meanwhile.') : t('That was not saved. Try again.'), 'error');
      if (r.reason === 'changed') onChanged(true);
      return;
    }
    notify?.(how === 'accept' ? t('The quote and the gig say the change now.') : how === 'decline' ? t('Saved. The quote stays as they accepted it.') : t('Taken back. The quote stays as they accepted it.'));
    onChanged(true);
  };
  const channels: SendChannel[] = [
    ...(email ? [{ id: 'email', label: t('Email', { context: 'channel' }), icon: <Mail />, onClick: () => void send('email'), loading: busy === 'email' }] : []),
    { id: 'whatsapp', label: 'WhatsApp', icon: <MessageCircle />, onClick: () => void send('whatsapp'), loading: busy === 'whatsapp' },
    { id: 'copy', label: t('Copy link'), icon: <Copy />, onClick: () => void send('copy'), loading: busy === 'copy' },
  ].map((c) => ({ ...c, disabled: !!busy }));
  return (
    <Card className="gap-3" data-testid="quote-change-pending">
      <h3 className={ROW_TITLE}>{client ? t('Waiting for {name} to accept the change', { name: client }) : t('Waiting for the client to accept the change')}</h3>
      <ChangeRows changes={changes} currency={change.snapshot.currency || quote.currency || 'USD'} />
      <p className="bw-body-md text-muted-foreground">
        {sent
          ? t('Asked on {date}. Until they say yes, the quote and the gig stay as they accepted them.', { date: dateName(new Date(change.at), { month: 'short', day: 'numeric' }) })
          : t('Not sent yet: it’s on their page, but they don’t know. Until they say yes, the quote and the gig stay as they accepted them.')}
      </p>
      <span className="bw-label-sm text-muted-foreground">{sent ? t('Send it again') : t('Send it to the client')}</span>
      <SendChannels label={sent ? t('Send it again') : t('Send it to the client')} channels={channels} />
      <span className="bw-label-sm text-muted-foreground">{t('Client answered by phone or in person?')}</span>
      <div className="grid grid-cols-2 gap-2">
        <PillButton variant="outline" size="md" loading={busy === 'accept'} disabled={!!busy} onClick={() => void settle('accept')}>{t('They said yes')}</PillButton>
        <PillButton variant="outline" size="md" loading={busy === 'decline'} disabled={!!busy} onClick={() => void settle('decline')}>{t('They said no')}</PillButton>
      </div>
      <PillButton variant="ghost" size="md" fullWidth={false} className="self-start" loading={busy === 'withdraw'} disabled={!!busy} onClick={() => void settle('withdraw')}>
        {t('Take the change back')}
      </PillButton>
    </Card>
  );
};

const KEPT = 'bw:two-quotes-kept';
const keptBoth = (pair: string): boolean => {
  try {
    return (JSON.parse(localStorage.getItem(KEPT) || '[]') as string[]).includes(pair);
  } catch {
    return false;
  }
};

/** A copy accepted while its first is still on: two gigs of one night, until the person says which. */
export const ReplaceFirst: React.FC<{ quote: Quote; onReplaced: (eventId: string | null) => void; notify?: (text: string, tone?: 'ok' | 'error') => void }> = ({ quote, onReplaced, notify }) => {
  const t = useT();
  const alive = useAlive();
  const [first, setFirst] = useState<FirstQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    setFirst(null);
    setError(null);
    findFirstQuote(quote, quote.bandId)
      .then((f) => current && setFirst(f && !keptBoth(`${quote.id}:${f.id}`) ? f : null))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [quote.id, quote.bandId, quote.eventDate, quote.clientEmail, quote.clientName, quote.convertedToEventId]);
  if (!first) return null;
  const replace = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await replaceFirstQuote(quote.id, first.id);
    if (!alive.current) return;
    setBusy(false);
    if (r.done) {
      setFirst(null);
      notify?.(t('Replaced. There is one gig, with this quote’s price and the money received.'));
      onReplaced(r.eventId ?? null);
      return;
    }
    setError(replaceRefusalText(r.reason, t));
  };
  const keep = () => {
    try {
      const all = JSON.parse(localStorage.getItem(KEPT) || '[]') as string[];
      localStorage.setItem(KEPT, JSON.stringify([...all.slice(-40), `${quote.id}:${first.id}`]));
    } catch {
      /* asked again next time */
    }
    setFirst(null);
  };
  const sum = formatQuoteMoney(first.total, currencySymbol(first.currency), intlLocale());
  return (
    <Card role="status" className="gap-3" data-testid="quote-replace-first">
      <h3 className={ROW_TITLE}>{t('Replace the first quote?')}</h3>
      <p className="bw-body-md">{t('This client also accepted {number} for the same day, {total}. Now there are two gigs.', { number: first.number || t('another quote'), total: sum })}</p>
      <p className="bw-body-md text-muted-foreground">{t('Replaced, one gig stays: the first one, with its lineup, its setlist and the money received. It takes this quote’s price, time and place. The first quote is archived and its link turned off.')}</p>
      {error && <p role="alert" className="bw-body-md font-bold">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <PillButton variant="outline" size="md" fullWidth={false} className="flex-[1_1_130px] min-w-fit" loading={busy} disabled={busy} onClick={() => void replace()}>{t('Replace the first')}</PillButton>
        <PillButton variant="ghost" size="md" fullWidth={false} className="flex-[1_1_130px] min-w-fit" disabled={busy} onClick={keep}>{t('Keep both')}</PillButton>
      </div>
    </Card>
  );
};
