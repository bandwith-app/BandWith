import React from 'react';
import { AlertTriangle, Plus } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { t as translateNow, intlLocale, useT } from '@/lib/i18n';
import { formatContractDate } from '@/lib/services/contracts';
import { placeNamed, saysAmount, saysDeposit, saysPlace, saysSomeAmount, type GigChange } from '@/lib/contractFacts';
import type { QuoteTerms } from '@/lib/contractForm';
import { FACT_LABEL, FACT_ROW, FACT_VALUE } from './ContractDocument';

/**
 * Dec 22: what the client gets, in view before Send: the fee, the date, the venue and the address it goes to.
 * It is read from the document's text, so it never says something the client won't find in it.
 */

type T = ReturnType<typeof useT>;

export interface Gets {
  fee: { value: string; missing: boolean };
  date: { value: string; missing: boolean };
  venue: { value: string; missing: boolean };
  /** With a quote. */
  deposit?: { value: string; missing: boolean };
  /** With a quote, when the text has its clause. */
  cancellation?: string;
}

export const whatClientGets = (t: T, d: { text: string; date: string; venue: string; terms: QuoteTerms | null | undefined }): Gets => {
  const none = { value: t('Not in the text'), missing: true };
  const fee = d.terms
    ? saysAmount(d.text, d.terms.fee)
      ? { value: d.terms.fee, missing: false }
      : { value: t('{value} in the quote, not in the text', { value: d.terms.fee }), missing: true }
    : saysSomeAmount(d.text)
      ? { value: t('As written in the text'), missing: false }
      : none;
  const named = placeNamed(d.text);
  const venue = d.venue
    ? saysPlace(d.text, d.venue)
      ? { value: d.venue, missing: false }
      : { value: t('{value}, not in the text', { value: d.venue }), missing: true }
    : named
      ? { value: named, missing: false }
      : none;
  const date = d.date ? { value: formatContractDate(d.date, intlLocale()), missing: false } : { value: t('Not set'), missing: true };
  const { deposit, cancellation, cancelClause } = d.terms ?? {};
  return {
    fee,
    date,
    venue,
    ...(deposit ? { deposit: saysDeposit(d.text, deposit) ? { value: deposit, missing: false } : { value: t('{value} in the quote, not in the text', { value: deposit }), missing: true } } : {}),
    ...(cancellation && cancelClause && d.text.includes(cancelClause) ? { cancellation } : {}),
  };
};

/** On the send screen: one line, over the ways to send it. */
export const getsLine = (t: T, g: Gets): string =>
  [g.fee.missing || g.fee.value === t('As written in the text') ? `${t('Fee')}: ${g.fee.value}` : g.fee.value, g.date.missing ? `${t('Date')}: ${g.date.value}` : g.date.value, g.venue.missing ? `${t('Venue')}: ${g.venue.value}` : g.venue.value].join(' · ');

export const GetsCard: React.FC<{
  gets: Gets;
  email: string;
  terms: QuoteTerms | null;
  /** Puts the venue in the text; left out when there is nothing to add. */
  onAddPlace?: () => void;
  children?: React.ReactNode;
}> = ({ gets, email, terms, onAddPlace, children }) => {
  const t = useT();
  const rows: { label: string; value: string; missing?: boolean }[] = [
    { label: t('Fee'), ...gets.fee },
    ...(gets.deposit ? [{ label: t('Deposit'), ...gets.deposit }] : []),
    { label: t('Date'), ...gets.date },
    { label: t('Venue'), ...gets.venue },
    ...(gets.cancellation ? [{ label: t('Cancellation'), value: gets.cancellation }] : []),
    { label: t('Email'), value: email.trim() || t('No email yet. A link works too.') },
  ];
  return (
    <section aria-label={t('What the client gets')} data-testid="client-gets" className="flex flex-col gap-2 p-4 rounded-[24px] bg-card text-card-foreground min-w-0">
      <h2 className="bw-label-sm text-muted-foreground">
        {t('What the client gets')}
        {terms && ` · ${t('From the quote')}`}
      </h2>
      <dl className="flex flex-col gap-y-2" data-testid={terms ? 'from-quote' : undefined}>
        {rows.map((r) => (
          <div key={r.label} className={FACT_ROW}>
            <dt className={cn(FACT_LABEL, 'bw-body-sm text-muted-foreground')}>{r.label}</dt>
            <dd className={cn(FACT_VALUE, 'bw-body-md', r.missing && 'flex items-start gap-2')}>
              {r.missing && <AlertTriangle className="w-4 h-4 shrink-0 mt-1" aria-hidden />}
              <span className="min-w-0">{r.value}</span>
            </dd>
          </div>
        ))}
      </dl>
      {onAddPlace && (
        <button type="button" onClick={onAddPlace} className="self-start inline-flex items-center gap-2 min-h-11 px-4 rounded-full border border-foreground bw-button-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2">
          <Plus className="w-4 h-4 shrink-0" aria-hidden />
          {t('Add the venue to the text')}
        </button>
      )}
      {children}
    </section>
  );
};

/** "Venue: Bell House in the gig, Pier 17 Loft here". */
export const changeWords = (c: GigChange, t: T = translateNow as T): string => {
  const label = { date: t('Date'), venue: t('Venue'), client: t('Client'), email: t('Email') }[c.what];
  const show = (v: string) => (c.what === 'date' ? formatContractDate(v, intlLocale()) : v);
  return `${label}: ${c.was ? t('{now} in the gig, {here} here', { now: show(c.now), here: show(c.was) }) : t('{now} in the gig', { now: show(c.now) })}`;
};
/** "Fee: $4,000 in the quote, not in the text". */
export const moneyWords = (what: 'fee' | 'deposit', value: string, t: T = translateNow as T): string =>
  `${what === 'fee' ? t('Fee') : t('Deposit')}: ${t('{value} in the quote, not in the text', { value })}`;

/** The text is behind: paid since, or another gig's fee or date. On one already sent, only what is so. */
export const textStaleWords = (what: 'paid' | 'otherFee' | 'otherDate', value: string, sent: boolean, t: T = translateNow as T): string => {
  if (what === 'paid') return sent ? t('The client has paid it all. The text still says money is due.') : t('The client has paid it all. The text still says money is due. Change it before you send.');
  if (what === 'otherFee') return sent ? t('The text still has the fee of the other gig, {fee}.', { fee: value }) : t('The text still has the fee of the other gig, {fee}. Change it before you send.', { fee: value });
  return sent ? t('The text still says {date}, not the gig’s date.', { date: value }) : t('The text still says {date}, not the gig’s date. Change it before you send.', { date: value });
};

/** The gig (or its quote) says something else than the text: what, and what can be done about it. */
export const ChangedCard: React.FC<{ title: string; lines: string[]; note?: string; light: boolean; children?: React.ReactNode }> = ({ title, lines, note, light, children }) => (
  <section role="status" data-testid="gig-changed" className={cn('flex flex-col gap-3 p-4 rounded-[20px] min-w-0', light ? 'bg-card text-card-foreground' : 'bg-sheet-foreground/[0.08]')}>
    <p className="flex items-start gap-2 bw-body-md font-medium [overflow-wrap:anywhere]">
      <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
      <span className="min-w-0">{title}</span>
    </p>
    {lines.length > 0 && (
      <ul className="flex flex-col gap-1">
        {lines.map((line) => (
          <li key={line} className="bw-body-md [overflow-wrap:anywhere]">{line}</li>
        ))}
      </ul>
    )}
    {note && <p className={cn('bw-body-sm [overflow-wrap:anywhere]', light ? 'text-muted-foreground' : 'text-sheet-foreground/85')}>{note}</p>}
    {children && <div className="flex flex-wrap gap-2">{children}</div>}
  </section>
);
