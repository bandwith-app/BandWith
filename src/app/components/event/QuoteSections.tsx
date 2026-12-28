import { LinkedText } from '@/app/components/ui/LinkedText';
import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { dbQuoteToAppQuote, nameOldCustomLines } from '@/lib/services/quotes';
import type { Quote as AppQuote } from '@/app/data/quotes';
import { totalsForQuote, formatQuoteMoney } from '@/lib/services/quoteMath';
import { currencySymbol, getActiveSymbol } from '@/lib/currency';
import { cn } from '@/app/components/ui/utils';
import { KeyValueRow, SectionTitle } from './parts';
import { daysUntil, formatStampShort } from './format';
import { t, useT, intlLocale } from '@/lib/i18n';
import { userMessage } from '@/lib/userError';
import { builtinText } from '@/lib/i18n/builtins';
import { useBand } from '@/lib/BandContext';
import { useQuoteTaxLabel } from '@/app/components/quotes/useQuoteTaxLabel';

/**
 * The read behind useLinkedQuote, as a promise (177): the quote, null when
 * there is none, or the read's error thrown (a failed read is not "no quote").
 */
export async function fetchLinkedQuote(eventId: string | undefined, quoteId: string | undefined): Promise<AppQuote | null> {
  const base = supabase.from('quotes').select('*, musicians:quote_musicians(*)');
  const query = quoteId
    ? base.eq('id', quoteId).limit(1)
    : base.eq('converted_to_event_id', eventId as string).order('created_at', { ascending: false }).limit(1);
  const { data, error } = await query;
  if (error) throw error;
  // Review 12-20 (2) M1: old lines get their service's name (never fails the read).
  const [row] = data?.[0] ? await nameOldCustomLines([data[0] as any]) : [];
  return row ? dbQuoteToAppQuote(row as any) : null;
}

/**
 * The quote saved with an event: by events.quote_id when set, otherwise the
 * latest quote converted to this event (quotes.converted_to_event_id).
 */
export function useLinkedQuote(eventId: string | undefined, quoteId: string | undefined, enabled: boolean) {
  const [quote, setQuote] = useState<AppQuote | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asked, setAsked] = useState(0);

  useEffect(() => {
    if (!enabled || (!eventId && !quoteId)) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchLinkedQuote(eventId, quoteId).then(
      (q) => {
        if (cancelled) return;
        setLoading(false);
        setQuote(q);
      },
      (e: unknown) => {
        if (cancelled) return;
        setLoading(false);
        // In words, never the server's own text (316).
        setError(userMessage(e, t('Couldn’t load the quote')));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [eventId, quoteId, enabled, asked]);

  /** Read it again: it was sent from here, or changed elsewhere. */
  const reload = useCallback(() => setAsked((n) => n + 1), []);
  return { quote, loading, error, reload };
}

interface QuoteMath {
  money: (n: number) => string;
  total: number;
  subtotal: number;
  discount: number;
  vat: number;
  vatRate: number;
  hasMath: boolean;
  itemRows: { id: string; label: string; detail?: string; amount: number }[];
}

/** Same math and line-item rules as QuoteDetailModal / the PDF. */
const quoteMath = (quote: AppQuote | null, fallbackTotal: number, t: ReturnType<typeof useT>): QuoteMath => {
  const sym = quote?.currency ? currencySymbol(quote.currency) : getActiveSymbol();
  const money = (n: number) => formatQuoteMoney(n, sym, intlLocale());
  if (!quote) {
    return { money, total: fallbackTotal, subtotal: fallbackTotal, discount: 0, vat: 0, vatRate: 0, hasMath: false, itemRows: [] };
  }
  const hasMath = (quote.subtotal || 0) > 0 || (quote.lineItems?.length || 0) > 0;
  const totals = totalsForQuote(quote);
  const total = hasMath ? totals.total : quote.total || fallbackTotal;
  const itemRows =
    quote.lineItems && quote.lineItems.length > 0
      ? quote.lineItems.map((li) => ({
          id: li.id,
          label: li.quantity > 1 ? `${builtinText(li.description)} × ${li.quantity}` : builtinText(li.description),
          amount: (li.unitPrice || 0) * (li.quantity || 1),
        }))
      : [
          ...(quote.selectedMoments || []).map((m) => ({ id: `m-${m.id}`, label: builtinText(m.name), amount: m.price || 0 })),
          ...(quote.customItems || []).map((c) => ({
            id: `c-${c.id}`,
            label: builtinText(c.name || c.description) || t('Custom item'),
            // The description under the name, only when it says more than the name (12-20 review L6).
            detail: c.name && c.description && c.description !== c.name ? builtinText(c.description) : undefined,
            amount: (c.amount ?? c.price ?? 0) * (c.quantity || 1),
          })),
        ];
  return {
    money,
    total,
    subtotal: hasMath ? totals.subtotal : total,
    discount: hasMath ? totals.discount : 0,
    vat: hasMath ? totals.vat : 0,
    vatRate: quote.vatExempt || quote.reverseCharge ? 0 : quote.vatRate || 0,
    hasMath,
    itemRows,
  };
};

/** Dark quote card (Figma 23:862): number, validity, total, sent / opened. */
export const QuoteSummaryCard: React.FC<{
  quote: AppQuote | null;
  loading: boolean;
  error: string | null;
  fallbackTotal: number;
}> = ({ quote, loading, error, fallbackTotal }) => {
  const t = useT();
  const m = quoteMath(quote, fallbackTotal, t);
  const validDays = daysUntil(quote?.validUntil);
  const validLabel =
    validDays == null
      ? null
      : validDays < 0
        ? t('EXPIRED')
        : validDays === 0
          ? t('VALID TODAY')
          : validDays === 1
            ? t('VALID {count} DAY', { count: validDays })
            : t('VALID {count} DAYS', { count: validDays });
  const sent = formatStampShort(quote?.sentAt);
  const opened = formatStampShort(quote?.viewedAt);
  const sentLine = sent
    ? quote?.clientEmail
      ? opened
        ? t('Sent to {email} on {date} · opened {opened}', { email: quote.clientEmail, date: sent, opened })
        : t('Sent to {email} on {date}', { email: quote.clientEmail, date: sent })
      : opened
        ? t('Sent on {date} · opened {opened}', { date: sent, opened })
        : t('Sent on {date}', { date: sent })
    : quote?.status === 'DRAFT'
      ? t('Draft · not sent yet')
      : null;

  return (
    <section className="bg-card rounded-[16px] p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <span className="bw-label-sm truncate">{quote?.quoteNumber ? t('QUOTE {number}', { number: quote.quoteNumber }) : t('QUOTE')}</span>
        {validLabel && <span className={cn('bw-label-sm shrink-0', validDays != null && validDays < 0 && 'text-muted-foreground')}>{validLabel}</span>}
      </div>
      <span className="bw-h1 tabular-nums">{m.money(m.total)}</span>
      {loading ? (
        <p className="bw-label-xs text-muted-foreground">{t('LOADING QUOTE…')}</p>
      ) : error ? (
        <p role="alert" className="bw-body-sm text-destructive">{error}</p>
      ) : sentLine ? (
        <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{sentLine}</p>
      ) : null}
    </section>
  );
};

/** LINE ITEMS: items, Subtotal, VAT, TOTAL. */
export const QuoteLineItems: React.FC<{ quote: AppQuote | null; fallbackTotal: number }> = ({ quote, fallbackTotal }) => {
  const t = useT();
  const { selectedBand } = useBand();
  const m = quoteMath(quote, fallbackTotal, t);
  // The band's own word for it: Sales tax in the US, VAT elsewhere, no row without tax (quoteTax.ts).
  const taxLabel = useQuoteTaxLabel(quote ? { ...quote, vatRate: m.vatRate } : null, quote?.bandId || selectedBand?.id);
  if (!quote && fallbackTotal <= 0) return null;
  return (
    <section className="flex flex-col gap-6">
      <SectionTitle title={t('LINE ITEMS')} />
      <div className="bg-card rounded-[16px] p-4 flex flex-col gap-3">
        {m.itemRows.map((row) => (
          <KeyValueRow
            key={row.id}
            label={
              row.detail ? (
                <span className="flex flex-col gap-0.5">
                  <span>{row.label}</span>
                  <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{row.detail}</span>
                </span>
              ) : (
                row.label
              )
            }
            value={m.money(row.amount)}
            muted
          />
        ))}
        {m.itemRows.length > 0 && <hr className="border-0 h-px bg-border" />}
        <KeyValueRow label={t('Subtotal')} value={m.money(m.subtotal)} muted />
        {m.discount > 0 && <KeyValueRow label={t('Discount')} value={`−${m.money(m.discount)}`} muted />}
        {m.hasMath && taxLabel && <KeyValueRow label={taxLabel} value={m.money(m.vat)} muted />}
        <KeyValueRow label={t('TOTAL')} value={m.money(m.total)} strong />
      </div>
    </section>
  );
};

/** CLIENT: Company / Contact / Guests (only what is known), then notes. */
export const QuoteClientSection: React.FC<{
  quote: AppQuote | null;
  fallback: { company?: string; contact?: string; guests?: number };
  notes?: string;
}> = ({ quote, fallback, notes }) => {
  const t = useT();
  const company = quote?.clientCompany || fallback.company;
  const contact = quote?.clientName || fallback.contact;
  const guests = quote?.guestCount || fallback.guests;
  const rows = [
    company ? { label: t('Company'), value: company } : null,
    contact ? { label: t('Contact'), value: contact } : null,
    guests ? { label: t('Guests'), value: `~${guests}` } : null,
  ].filter(Boolean) as { label: string; value: string }[];
  if (rows.length === 0 && !notes) return null;
  return (
    <section className="flex flex-col gap-6">
      <SectionTitle title={t('CLIENT')} />
      <div className="bg-card rounded-[16px] p-4 flex flex-col gap-3">
        {rows.map((r) => (
          <KeyValueRow key={r.label} label={r.label} value={r.value} muted />
        ))}
        {notes && <p className="bw-body-md whitespace-pre-wrap line-clamp-4 select-text [overflow-wrap:anywhere]"><LinkedText text={notes} /></p>}
      </div>
    </section>
  );
};
