/**
 * One amount per gig (plan F1, decision D5): a gig made from a quote the
 * client accepted is worth the quote total. The band can still set another
 * amount (an agency's cut, a cash discount), but must say why; the reason
 * stays with the gig in its internal notes (admins only, 078), so the next
 * admin reading "$3,200" next to a "$3,600" quote knows what happened.
 */
import { roundCents } from '@/lib/services/quoteMath';

export interface AgreedAmount {
  /** The accepted quote's total. */
  total: number;
  currency?: string;
  /** The quote's number ("BW-2026-0042"), shown next to the amount. */
  ref?: string;
}

interface QuoteLike {
  status?: string | null;
  total?: number | null;
  currency?: string | null;
  quoteNumber?: string | null;
}

/** The amount the client agreed to: only an accepted quote with a total. */
export function agreedFromQuote(quote: QuoteLike | null | undefined): AgreedAmount | null {
  if (!quote || String(quote.status || '').toUpperCase() !== 'ACCEPTED') return null;
  const total = Number(quote.total);
  if (!Number.isFinite(total) || total <= 0) return null;
  return {
    total: roundCents(total),
    ...(quote.currency ? { currency: quote.currency } : {}),
    ...(quote.quoteNumber ? { ref: quote.quoteNumber } : {}),
  };
}

/** The gig amount is not what the client agreed (a cent of rounding is not). */
export function differsFromAgreed(total: number, agreed: AgreedAmount | null | undefined): boolean {
  if (!agreed) return false;
  return Math.abs(roundCents(Number(total) || 0) - agreed.total) >= 0.01;
}

/**
 * "Match the quote": the extra band fee that brings the gig to the quote
 * total with the musicians' fees as they are. Null when the musicians
 * already cost more than the client pays (their fees have to change).
 */
export function extraToMatch(memberFees: number[], agreedTotal: number): number | null {
  const musicians = memberFees.reduce((a, b) => a + (Number(b) || 0), 0);
  const extra = roundCents(agreedTotal - musicians);
  return extra >= 0 ? extra : null;
}

/** The marker of the reason's line in events.internal_notes (not translated: it is data). */
const PREFIX = 'Fee vs quote: ';

/** The reason the gig amount differs from the quote, if one was given. */
export function feeNoteOf(notes: string | null | undefined): string | null {
  const line = String(notes || '')
    .split('\n')
    .reverse()
    .find((l) => l.startsWith(PREFIX));
  const reason = line?.slice(PREFIX.length).trim();
  return reason ? reason : null;
}

/**
 * The internal notes with this reason (null: none, back to the quote
 * total). Only one reason is kept; the other notes stay as they were.
 */
export function withFeeNote(notes: string | null | undefined, reason: string | null | undefined): string {
  const kept = String(notes || '')
    .split('\n')
    .filter((l) => !l.startsWith(PREFIX))
    .join('\n')
    .trimEnd();
  const r = String(reason || '').trim().replace(/\s*\n\s*/g, ' ');
  if (!r) return kept;
  return kept ? `${kept}\n${PREFIX}${r}` : `${PREFIX}${r}`;
}
