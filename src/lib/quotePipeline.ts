/**
 * 12-20 #155: one rule for the quotes' value, on Home's card and in the
 * Quotes list. Before, Home counted the tentative events in the calendar,
 * the list counted every quote not declined or expired (accepted ones too)
 * as "deals", and the Pipeline added dollars and euros under one sign.
 *
 * The pipeline is the quotes still open: a draft, or one out with the client
 * (sent, viewed, discussing) and not past its "valid until" (lib/quoteExpiry,
 * as the client's page shows it). Accepted, declined, expired and archived
 * quotes are settled. Its value is one total per currency, never added up.
 */
import { isQuoteExpired } from '@/lib/quoteExpiry';

const OPEN = new Set(['draft', 'sent', 'viewed', 'negotiating']);

export interface PipelineQuoteLike {
  status?: string | null;
  /** App quotes (camelCase) or `quotes` rows (snake_case). */
  validUntil?: string | null;
  valid_until?: string | null;
  total?: number | string | null;
  currency?: string | null;
}

export interface PipelineTotal {
  /** ISO code, upper case. */
  currency: string;
  /** Open quotes in this currency. */
  count: number;
  total: number;
}

/** The quote is in the pipeline: still open and not expired. */
export function isPipelineQuote(q: PipelineQuoteLike, today?: string): boolean {
  const status = String(q.status || '').toLowerCase();
  if (!OPEN.has(status)) return false;
  return !isQuoteExpired(status, q.validUntil ?? q.valid_until ?? null, today);
}

const currencyOf = (q: PipelineQuoteLike, fallback: string): string => {
  const c = String(q.currency || '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(c) ? c : fallback;
};

/**
 * The pipeline, one total per currency: the band's own currency first (when
 * given), then by number of quotes and by value.
 */
export function quotePipeline(
  quotes: readonly PipelineQuoteLike[] | null | undefined,
  opts: { fallbackCurrency?: string; firstCurrency?: string | null; today?: string } = {},
): PipelineTotal[] {
  const fallback = String(opts.fallbackCurrency || 'EUR').toUpperCase();
  const by = new Map<string, PipelineTotal>();
  for (const q of quotes || []) {
    if (!q || !isPipelineQuote(q, opts.today)) continue;
    const currency = currencyOf(q, fallback);
    const row = by.get(currency) || { currency, count: 0, total: 0 };
    row.count += 1;
    row.total += Number(q.total) || 0;
    by.set(currency, row);
  }
  const first = String(opts.firstCurrency || '').toUpperCase();
  return [...by.values()]
    .map((r) => ({ ...r, total: Math.round(r.total * 100) / 100 }))
    .sort((a, b) =>
      (a.currency === first ? -1 : 0) - (b.currency === first ? -1 : 0) || b.count - a.count || b.total - a.total || a.currency.localeCompare(b.currency),
    );
}

/** The number of open quotes, whatever their currency. */
export const pipelineCount = (pipeline: readonly PipelineTotal[]): number => pipeline.reduce((n, r) => n + r.count, 0);

/** The pipeline's value in one currency (0 when none is open in it). */
export const pipelineIn = (pipeline: readonly PipelineTotal[], currency: string | null | undefined): number =>
  pipeline.find((r) => r.currency === String(currency || '').toUpperCase())?.total ?? 0;
