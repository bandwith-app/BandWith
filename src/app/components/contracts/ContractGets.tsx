import React from 'react';
import { AlertTriangle, Plus } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { t as translateNow, intlLocale, useT } from '@/lib/i18n';
import { formatContractDate } from '@/lib/services/contracts';
import { placeNamed, saysAmount, saysPlace, saysSomeAmount, type GigChange } from '@/lib/contractFacts';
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
  return { fee, date, venue };
};

/** On the send screen: one line, over the ways to send it. */
export const getsLine = (t: T, g: Gets): string =>
  [g.fee.missing || g.fee.value === t('As written in the text') ? `${t('Fee')}: ${g.fee.value}` : g.fee.value, g.date.missing ? `${t('Date')}: ${g.date.value}` : g.date.value, g.venue.missing ? `${t('Venue')}: ${g.venue.value}` : g.venue.value].join(' · ');

export const GetsCard: React.FC<{
  gets: Gets;
  client: string;
  email: string;
  terms: QuoteTerms | null;
  /** Puts the venue in the text; left out when there is nothing to add. */
  onAddPlace?: () => void;
  children?: React.ReactNode;
}> = ({ gets, client, email, terms, onAddPlace, children }) => {
  const t = useT();
  const rows: { label: string; value: string; missing?: boolean }[] = [
    { label: t('Client'), value: client.trim() || t('Not set'), missing: !client.trim() },
    { label: t('Email'), value: email.trim() || t('No email yet. A link works too.') },
    { label: t('Fee'), ...gets.fee },
    ...(terms ? [{ label: t('Deposit'), value: terms.deposit }] : []),
    { label: t('Date'), ...gets.date },
    { label: t('Venue'), ...gets.venue },
    ...(terms ? [{ label: t('Cancellation'), value: terms.cancellation }] : []),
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

/** "Venue: Glenwood Manor (was Pier 17 Loft)". */
export const changeWords = (c: GigChange | { what: 'fee'; was: string; now: string }, t: T = translateNow as T): string => {
  const label = { date: t('Date'), venue: t('Venue'), client: t('Client'), email: t('Email'), fee: t('Fee') }[c.what];
  const show = (v: string) => (c.what === 'date' ? formatContractDate(v, intlLocale()) : v);
  const value = c.was ? t('{now} (was {was})', { now: show(c.now), was: show(c.was) }) : show(c.now);
  return `${label}: ${value}`;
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

const asIsKey = (id: string) => `bw-contract-as-is:${id}`;
/** "Keep it as it is" on a saved draft, for what the gig says now; the gig changing again says it again. */
export const keptAsIs = (id: string, lines: string[]): boolean => {
  try {
    return localStorage.getItem(asIsKey(id)) === JSON.stringify(lines);
  } catch {
    return false;
  }
};
export const keepAsIs = (id: string, lines: string[]): void => {
  try {
    localStorage.setItem(asIsKey(id), JSON.stringify(lines));
  } catch {
    /* said again next time */
  }
};
