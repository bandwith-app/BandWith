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
 * Review 12-20 H2: a quote whose gig date is already past is not pipeline
 * (Home's old rule was `date >= today`), nor is a draft past its "valid until".
 */
import { isQuoteExpired, isValidityPast } from '@/lib/quoteExpiry';
import { todayLocal } from '@/lib/dates';

const OPEN = new Set(['draft', 'sent', 'viewed', 'negotiating']);

export interface PipelineQuoteLike {
  status?: string | null;
  /** App quotes (camelCase) or `quotes` rows (snake_case). */
  validUntil?: string | null;
  valid_until?: string | null;
  /** The gig's day (YYYY-MM-DD): none yet for a copy waiting for its date. */
  eventDate?: string | null;
  event_date?: string | null;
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
  const now = today ?? todayLocal();
  const validUntil = q.validUntil ?? q.valid_until ?? null;
  // Sent ones are Expired (quoteExpiry); a draft was never sent, but one past its date is stale too.
  if (isQuoteExpired(status, validUntil, now) || isValidityPast(validUntil, now)) return false;
  const day = String(q.eventDate ?? q.event_date ?? '').slice(0, 10);
  return !(/^\d{4}-\d{2}-\d{2}$/.test(day) && day < now);
}

const currencyOf = (q: PipelineQuoteLike, fallback: string): string => {
  const c = String(q.currency || '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(c) ? c : fallback;
};

type TotalsOptions = { fallbackCurrency?: string; firstCurrency?: string | null; today?: string };

/**
 * One total per currency of the quotes that pass `include`: the band's own
 * currency first (when given), then by number of quotes and by value. Never
 * adds dollars and euros together.
 */
export function quoteTotalsByCurrency(
  quotes: readonly PipelineQuoteLike[] | null | undefined,
  include: (q: PipelineQuoteLike) => boolean,
  opts: TotalsOptions = {},
): PipelineTotal[] {
  const fallback = String(opts.fallbackCurrency || opts.firstCurrency || 'EUR').toUpperCase();
  const by = new Map<string, PipelineTotal>();
  for (const q of quotes || []) {
    if (!q || !include(q)) continue;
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

/** The pipeline (open quotes, not expired), one total per currency. */
export const quotePipeline = (quotes: readonly PipelineQuoteLike[] | null | undefined, opts: TotalsOptions = {}): PipelineTotal[] =>
  quoteTotalsByCurrency(quotes, (q) => isPipelineQuote(q, opts.today), opts);

/** The accepted quotes' value, one total per currency (12-20 #155: never added up across currencies). */
export const acceptedQuoteTotals = (quotes: readonly PipelineQuoteLike[] | null | undefined, opts: TotalsOptions = {}): PipelineTotal[] =>
  quoteTotalsByCurrency(quotes, (q) => String(q.status || '').toLowerCase() === 'accepted', opts);

/** The number of open quotes, whatever their currency. */
export const pipelineCount = (pipeline: readonly PipelineTotal[]): number => pipeline.reduce((n, r) => n + r.count, 0);

/** The pipeline's value in one currency (0 when none is open in it). */
export const pipelineIn = (pipeline: readonly PipelineTotal[], currency: string | null | undefined): number =>
  pipeline.find((r) => r.currency === String(currency || '').toUpperCase())?.total ?? 0;

export interface HomeQuoteStats {
  totalQuotes: number;
  pendingQuotes: number;
  acceptedQuotes: number;
  /** In `currency` only. */
  totalPipeline: number;
  /** In `currency` only. */
  acceptedRevenue: number;
  pipeline?: PipelineTotal[];
  accepted?: PipelineTotal[];
}

/**
 * Home's quote figures (12-20 #155): the Quotes list's own rule, the values in
 * the band's currency only, the other currencies listed apart in `pipeline` and
 * `accepted`. Before the band's quotes load: the stats from the server, then the
 * quote holds in the calendar, each only in the band's currency.
 */
export function homeQuoteStats(input: {
  currency: string;
  /** Null until they are read the first time. Read again, the ones shown stay until the answer. */
  quotes?: readonly PipelineQuoteLike[] | null;
  stats?: (Partial<HomeQuoteStats> & { currency?: string | null }) | null;
  quoteEvents?: readonly { fee?: number | string | null; currency?: string | null }[];
  today?: string;
}): HomeQuoteStats {
  const currency = String(input.currency || '').toUpperCase();
  const sameCurrency = (c?: string | null) => !c || String(c).toUpperCase() === currency;
  const live = input.quotes ?? null;
  const opts = { firstCurrency: currency, fallbackCurrency: currency, today: input.today };
  const stats = input.stats || null;
  const pipeline = live ? quotePipeline(live, opts) : stats?.pipeline;
  const accepted = live ? acceptedQuoteTotals(live, opts) : stats?.accepted;
  const events = input.quoteEvents || [];
  const open = pipeline ? pipelineCount(pipeline) : events.length;
  const statsInCurrency = sameCurrency(stats?.currency);
  const eventsPipeline = events.filter((e) => sameCurrency(e.currency)).reduce((sum, e) => sum + (Number(e.fee) || 0), 0);
  return {
    totalQuotes: open,
    pendingQuotes: open,
    acceptedQuotes: accepted ? pipelineCount(accepted) : stats?.acceptedQuotes || 0,
    totalPipeline: pipeline ? pipelineIn(pipeline, currency) : eventsPipeline || (statsInCurrency ? stats?.totalPipeline || 0 : 0),
    acceptedRevenue: accepted ? pipelineIn(accepted, currency) : statsInCurrency ? stats?.acceptedRevenue || 0 : 0,
    pipeline,
    accepted,
  };
}
