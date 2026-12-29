import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { useT, intlLocale, dateName } from '@/lib/i18n';
import { changedAfterSending } from '@/lib/contractForm';
import { effectiveStatus, formatContractDate, isRider, riderDone, type Contract } from '@/lib/services/contracts';

/** Dec 22: where a document stands, in words, and the document itself as the client reads it. */

type T = ReturnType<typeof useT>;

/** "Nov 14": the day something happened, on this device's calendar. */
const day = (value?: string | null): string => {
  if (!value) return '';
  const d = new Date(value);
  return isNaN(d.getTime()) ? '' : dateName(d, { day: 'numeric', month: 'short' });
};

/** The list's line: what happened last and what is still missing. */
export const statusWords = (c: Contract, today: string, t: T): string => {
  if (changedAfterSending(c)) return t('Changed since you sent it');
  const rider = isRider(c);
  switch (effectiveStatus(c, today)) {
    case 'draft':
      return riderDone(c, today) ? t('This date has passed') : t('Not sent yet');
    case 'signed': {
      const on = day(c.signed_at);
      // The band's own word: BandWith doesn't collect the client's signature.
      const signed = on ? t('Marked as signed {date}', { date: on }) : t('Marked as signed');
      return rider ? signed : `${signed} · ${c.file_url ? t('signed copy saved') : t('no signed copy yet')}`;
    }
    case 'expired':
      return rider ? t('Expired') : `${t('Expired')} · ${t('never signed')}`;
    case 'viewed':
      // A rider sent as a PDF can't tell whether it was opened: it stays Sent.
      if (!rider) return `${day(c.viewed_at) ? t('Viewed {date}', { date: day(c.viewed_at) }) : t('Viewed')} · ${t('not signed yet')}`;
    // falls through
    default: {
      const on = day(c.sent_at);
      const sent = on ? t('Sent {date}', { date: on, context: rider ? 'rider' : 'contract' }) : t('Sent');
      return rider ? sent : `${sent} · ${t('not opened yet')}`;
    }
  }
};

/** The one thing to do next with it (the lime button), or nothing. */
export type NextStep = 'send' | 'sign' | 'attach' | 'edit' | null;
export const nextStep = (c: Contract, today: string): NextStep => {
  if (isRider(c)) return c.status === 'signed' || riderDone(c, today) ? null : 'send';
  const s = effectiveStatus(c, today);
  if (s === 'signed') return c.file_url ? null : 'attach';
  if (s === 'expired') return 'edit';
  if (s === 'draft') return 'send';
  // Dec 22: sent with its link (which records the opening) and not opened yet: not signed yet either, so send it
  // again. Without a link (sent before it had one), whether it was opened isn't known: as before.
  return s === 'sent' && c.view_token ? 'send' : 'sign';
};

/** Sent, viewed, signed with their dates, and one sentence on what comes next. Contracts only. */
export const ContractProgress: React.FC<{ contract: Contract; today: string; light: boolean }> = ({ contract: c, today, light }) => {
  const t = useT();
  // A rider goes out and that's it: when it was sent, in words.
  if (isRider(c)) return <p className="bw-body-lg pb-2 [overflow-wrap:anywhere]" data-testid="contract-next">{statusWords(c, today, t)}</p>;
  const s = effectiveStatus(c, today);
  const signed = s === 'signed';
  const client = c.client_name?.trim() || t('Client');
  const action = t('Mark as signed');
  // Changed after sending has its own warning, right under.
  const next = changedAfterSending(c)
    ? null
    : signed
      ? c.file_url
        ? t('Marked as signed by the band on {date}. The signed copy is kept here, for the band’s admins only.', { date: day(c.signed_at) || '—' })
        : t('Marked as signed by the band on {date}. Attach the copy the client signed, to keep it here.', { date: day(c.signed_at) || '—' })
      : s === 'expired'
        ? t('It expired before it was signed. Edit its dates and send it again, or mark it as signed.')
        : s === 'draft'
          ? t('Read it, then send it to {client}.', { client })
          : s === 'viewed'
            ? t('{client} opened it. When it comes back signed, tap “{action}”.', { client, action })
            : t('{client} hasn’t opened it yet. When it comes back signed, tap “{action}”.', { client, action });
  const steps: [string, boolean, string][] = [
    [t('Sent'), !!c.sent_at || signed, day(c.sent_at)],
    [t('Viewed'), !!c.viewed_at || signed, day(c.viewed_at)],
    [signed ? t('Marked as signed') : t('Signed'), signed, signed ? day(c.signed_at) : ''],
  ];
  return (
    <div className="flex flex-col gap-4 min-w-0 pb-2">
      {(c.sent_at || signed) && !changedAfterSending(c) && (
        <ol className="grid grid-cols-3 gap-1.5" aria-label={t('Progress')} data-testid="contract-steps">
          {steps.map(([label, done, on]) => (
            <li key={label} className="flex flex-col gap-1.5 min-w-0">
              <span aria-hidden className={cn('h-1.5 rounded-full', done ? (light ? 'bg-foreground' : 'bg-sheet-foreground') : light ? 'bg-foreground/[0.15]' : 'bg-sheet-foreground/25')} />
              <span className={cn('bw-label-xs [overflow-wrap:anywhere]', !done && (light ? 'text-muted-foreground' : 'text-sheet-foreground/70'))}>
                {label}
                {on && <span className="block font-normal">{on}</span>}
                {!done && <span className="sr-only">{`: ${t('not yet')}`}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
      {next && <p className="bw-body-lg [overflow-wrap:anywhere]" data-testid="contract-next">{next}</p>}
    </div>
  );
};

export interface PaperProps {
  band: string | null;
  title: string;
  /** Label and value; the ones with no value are left out. */
  facts: [string, string | null | undefined][];
  text: string;
  /** Said where the text would be, when there is none. */
  empty?: React.ReactNode;
  /** The control over the text (Edit the text). */
  action?: React.ReactNode;
  headingLevel?: 'h2' | 'p';
}

/** The document as the client reads it: the same facts and the same text, character by character. */
/** A fact and its value side by side; with the text enlarged the value goes under it, so no amount is split in two. */
export const FACT_ROW = 'flex flex-wrap items-baseline gap-x-3 min-w-0';
export const FACT_LABEL = 'flex-[0_0_7em] min-w-0 [overflow-wrap:anywhere]';
export const FACT_VALUE = 'flex-[1_1_8em] min-w-0 [overflow-wrap:anywhere]';

export const ContractPaper: React.FC<PaperProps> = ({ band, title, facts, text, empty, action, headingLevel: Heading = 'h2' }) => {
  const rows = facts.filter(([, v]) => !!v?.trim());
  return (
    <article data-testid="contract-paper" className="bg-card text-card-foreground border border-border rounded-[24px] p-5 flex flex-col gap-4 min-w-0">
      <div className="flex flex-col gap-1 min-w-0">
        {band && <p className="bw-label-sm text-muted-foreground [overflow-wrap:anywhere]">{band}</p>}
        <Heading className="bw-h3 [overflow-wrap:anywhere]">{title || '—'}</Heading>
      </div>
      {rows.length > 0 && (
        <dl className="flex flex-col gap-y-1.5">
          {rows.map(([label, value]) => (
            <div key={label} className={FACT_ROW}>
              <dt className={cn(FACT_LABEL, 'bw-body-sm text-muted-foreground')}>{label}</dt>
              <dd className={cn(FACT_VALUE, 'bw-body-sm font-medium')}>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {(text.trim() || empty || action) && (
        <div className="flex flex-col gap-3 border-t border-border pt-4 min-w-0">
          {action}
          {text.trim() ? <p className="whitespace-pre-wrap bw-body-md [overflow-wrap:anywhere]">{text}</p> : empty}
        </div>
      )}
    </article>
  );
};

/** The facts every page shows, in the document's order. */
export const factsOf = (t: T, d: { client?: string | null; email?: string | null; event?: string | null; date?: string | null; until?: string | null; version?: number | null }): [string, string | null | undefined][] => [
  [t('Client'), d.client],
  [t('Email'), d.email],
  [t('Event'), d.event],
  [t('Date'), formatContractDate(d.date || null, intlLocale())],
  [t('Valid until'), formatContractDate(d.until || null, intlLocale())],
  [t('Version'), d.version ? `v${d.version}` : null],
];
