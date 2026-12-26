/**
 * Shared, pure quote arithmetic.
 *
 * Every place that shows or stores quote money (wizard, detail modal, PDF, DB insert)
 * goes through `calculateQuoteTotals` so screen, PDF and database always agree.
 *
 * Rules:
 * - Amounts are rounded to cents with round-half-up (away from zero): first each line
 *   total (amount x quantity), then subtotal, discount, net, VAT and total.
 * - Percentage discount is clamped to [0, 100]; fixed discount to [0, subtotal].
 * - VAT rate below 0 (or not a number) counts as 0; VAT is 0 when exempt / reverse charge.
 * - Non-finite inputs count as 0 and the subtotal never goes below 0.
 */

/**
 * Fallbacks when neither the quote nor the band's pricing settings have a
 * value, shared by the PDF and the client's page so both show the same.
 */
export const DEFAULT_VAT_RATE = 21;
export const DEFAULT_DEPOSIT_RATE = 20;
export const DEFAULT_SETS = 3;
export const DEFAULT_SET_MINUTES = 45;

export type QuoteDiscountType = 'none' | 'percentage' | 'fixed';

export interface QuoteMathLineItem {
  amount: number;
  quantity?: number;
}

export interface QuoteTotalsInput {
  lineItems: QuoteMathLineItem[];
  discountType?: QuoteDiscountType | string | null;
  discountValue?: number | null;
  vatRate?: number | null;
  vatExempt?: boolean;
  reverseCharge?: boolean;
}

export interface QuoteTotals {
  subtotal: number;
  discount: number;
  net: number;
  vat: number;
  total: number;
}

const finite = (n: unknown): number => {
  const v = typeof n === 'string' ? parseFloat(n) : (n as number);
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
};

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/**
 * Round to cents, half-up (away from zero). `toFixed(6)` first removes binary
 * representation noise so e.g. 1.005 (stored as 1.00499999...) rounds to 1.01.
 */
export const roundCents = (value: number): number => {
  const v = finite(value);
  if (v === 0) return 0;
  const sign = v < 0 ? -1 : 1;
  const cents = Math.round(Number((Math.abs(v) * 100).toFixed(6)));
  const result = (sign * cents) / 100;
  return result === 0 ? 0 : result; // normalise -0
};

/**
 * A percentage as the database keeps it (Codex r4 #4): round-half-up to
 * `places` decimals, so the screen, the client's page and the stored quote
 * compute from the same rate. Tax rates keep 3 (`quotes.vat_rate`
 * numeric(6,3), 8.875%), discounts and deposits 2 (numeric(…,2)).
 */
export const roundPercent = (value: number, places: 2 | 3): number => {
  const v = finite(value);
  if (v === 0) return 0;
  const f = places === 3 ? 1000 : 100;
  const sign = v < 0 ? -1 : 1;
  const r = (sign * Math.round(Number((Math.abs(v) * f).toFixed(6)))) / f;
  return r === 0 ? 0 : r;
};

export const calculateQuoteTotals = ({
  lineItems,
  discountType,
  discountValue,
  vatRate,
  vatExempt = false,
  reverseCharge = false,
}: QuoteTotalsInput): QuoteTotals => {
  const lineTotals = (lineItems || []).map(li =>
    roundCents(finite(li.amount) * (li.quantity === undefined || li.quantity === null ? 1 : finite(li.quantity)))
  );
  const subtotal = Math.max(0, roundCents(lineTotals.reduce((sum, t) => sum + t, 0)));

  const rawDiscount = finite(discountValue);
  let discount = 0;
  if (discountType === 'percentage') {
    discount = roundCents(subtotal * (clamp(roundPercent(rawDiscount, 2), 0, 100) / 100));
  } else if (discountType === 'fixed') {
    discount = roundCents(clamp(rawDiscount, 0, subtotal));
  }
  discount = clamp(discount, 0, subtotal);

  const net = roundCents(subtotal - discount);
  const rate = vatExempt || reverseCharge ? 0 : Math.max(0, roundPercent(finite(vatRate), 3));
  const vat = roundCents(net * (rate / 100));
  const total = roundCents(net + vat);

  return { subtotal, discount, net, vat, total };
};

/** The money of a package option, as kept with it. */
export interface QuoteOptionMoney {
  grossFee?: number;
  discountPercent?: number;
  vatRate?: number;
  depositPercentage?: number;
  discountAmount?: number;
  netSubtotal?: number;
  vatAmount?: number;
  totalWithVat?: number;
  depositAmount?: number;
}

/**
 * A package option with its rates as the quote keeps them and its amounts
 * computed from them (Codex loop r3 #2): the PDF, the client's page and the
 * stored quote show one price, also for an option saved before the rates were
 * rounded. An option with no price (no gross fee) is left as it is.
 */
export const normalizedQuoteOption = <T extends QuoteOptionMoney>(o: T): T => {
  if (!o || typeof o.grossFee !== 'number' || !Number.isFinite(o.grossFee)) return o;
  const gross = roundCents(o.grossFee);
  const pct = clamp(roundPercent(finite(o.discountPercent), 2), 0, 100);
  const vatRate = Math.max(0, roundPercent(finite(o.vatRate), 3));
  const t = calculateTotalsFromSubtotal(gross, { discountType: pct > 0 ? 'percentage' : 'none', discountValue: pct, vatRate });
  const dep = typeof o.depositPercentage === 'number' && Number.isFinite(o.depositPercentage)
    ? clamp(roundPercent(o.depositPercentage, 2), 0, 100)
    : undefined;
  return {
    ...o,
    grossFee: gross,
    discountPercent: pct,
    vatRate,
    discountAmount: t.discount,
    netSubtotal: t.net,
    vatAmount: t.vat,
    totalWithVat: t.total,
    ...(dep !== undefined ? { depositPercentage: dep, depositAmount: calculateDepositAmount(t.total, dep) } : {}),
  };
};

/** Totals for an already-known subtotal (e.g. a stored quote or a package option). */
export const calculateTotalsFromSubtotal = (
  subtotal: number,
  opts: Omit<QuoteTotalsInput, 'lineItems'>
): QuoteTotals => calculateQuoteTotals({ ...opts, lineItems: [{ amount: subtotal, quantity: 1 }] });

/** Minimal quote shape (camelCase app quote) needed to derive its totals. */
export interface QuoteLikeForTotals {
  subtotal?: number;
  lineItems?: Array<{ unitPrice: number; quantity: number }>;
  discountType?: QuoteDiscountType | string;
  discountValue?: number;
  discountAmount?: number;
  vatRate?: number;
  vatExempt?: boolean;
  reverseCharge?: boolean;
}

/**
 * Totals of a stored/app quote via the shared math. Uses `subtotal` when known
 * (else the legacy line items, else `fallbackSubtotal`). Legacy rows that only have
 * a discount amount and no discount type are treated as a fixed discount.
 */
export const totalsForQuote = (
  q: QuoteLikeForTotals,
  fallback: { subtotal?: number; vatRate?: number } = {}
): QuoteTotals => {
  const hasType = q.discountType === 'percentage' || q.discountType === 'fixed' || q.discountType === 'none';
  const legacyFixed = !hasType && finite(q.discountAmount) > 0;
  const opts = {
    discountType: legacyFixed ? 'fixed' : q.discountType,
    discountValue: legacyFixed ? q.discountAmount : q.discountValue,
    vatRate: q.vatRate ?? fallback.vatRate,
    vatExempt: q.vatExempt,
    reverseCharge: q.reverseCharge,
  };
  if (typeof q.subtotal === 'number' && Number.isFinite(q.subtotal) && q.subtotal > 0) {
    return calculateTotalsFromSubtotal(q.subtotal, opts);
  }
  if (q.lineItems && q.lineItems.length > 0) {
    return calculateQuoteTotals({
      ...opts,
      lineItems: q.lineItems.map(li => ({ amount: li.unitPrice, quantity: li.quantity })),
    });
  }
  return calculateTotalsFromSubtotal(finite(fallback.subtotal ?? q.subtotal), opts);
};

/**
 * The deposit percentage a quote asks for: 0 when it asks for none (no
 * deposit, or 0%), otherwise its own percentage, else `fallback` (the band's
 * default, else DEFAULT_DEPOSIT_RATE). Clamped to [0, 100].
 */
export const quoteDepositPercent = (
  q: { depositRequired?: boolean | null; depositPercentage?: number | null },
  fallback?: number | null,
): number => {
  if (q.depositRequired === false) return 0;
  return clamp(roundPercent(finite(q.depositPercentage ?? fallback ?? DEFAULT_DEPOSIT_RATE), 2), 0, 100);
};

/** Deposit amount (cents-rounded) for a total and a deposit percentage clamped to [0, 100]. */
export const calculateDepositAmount = (total: number, depositPercentage: number): number =>
  roundCents(finite(total) * (clamp(roundPercent(finite(depositPercentage), 2), 0, 100) / 100));

/** The deposit a quote asks for, in money: 0 when it asks for none. As on the PDF and the client's page. */
export const quoteDepositMoney = (q: QuoteLikeForTotals & { total?: number | null; subtotal?: number | null; depositRequired?: boolean | null; depositPercentage?: number | null }): number => {
  const pct = quoteDepositPercent(q);
  if (pct <= 0) return 0;
  return calculateDepositAmount(Number(q.total) > 0 ? Number(q.total) : totalsForQuote(q, { subtotal: q.subtotal || 0 }).total, pct);
};

/**
 * Money formatting shared by the wizard and the PDF: whole amounts without decimals,
 * otherwise two decimals (e.g. "€1,250" / "€1,250.50").
 */
export const formatQuoteMoney = (amount: number, sym = '€', tag: string | undefined = 'en-US'): string => {
  const v = roundCents(amount);
  const hasCents = Math.round(Math.abs(v) * 100) % 100 !== 0;
  return `${sym}${v.toLocaleString(tag, {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
};

/**
 * Money on a document that must add up line by line (invoice, receipt,
 * money overview, exports): always two decimals, rounded as roundCents.
 */
export const formatMoneyExact = (amount: number, sym = '€', tag: string | undefined = 'en-US'): string => {
  const v = roundCents(amount);
  const body = Math.abs(v).toLocaleString(tag, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${v < 0 ? '−' : ''}${sym}${body}`;
};

/**
 * A quote musician's fee as a number. The wizard stores it as `fee`; older
 * payloads used `rate` or `customFee`. Missing or invalid means 0.
 */
export const quoteMusicianFee = (m: { fee?: unknown; rate?: unknown; customFee?: unknown } | null | undefined): number => {
  if (!m) return 0;
  for (const v of [m.fee, m.rate, m.customFee]) {
    const n = Number(v);
    if (v != null && v !== '' && Number.isFinite(n) && n > 0) return n;
  }
  return 0;
};
