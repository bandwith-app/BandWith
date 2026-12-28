/**
 * Gig expenses (plan F2): mileage, a van, the agency's cut… recorded on the
 * gig as ledger rows (transactions with type 'expense' and the gig's
 * event_id, admins only since 071) and taken out of the band fund:
 * fee − musicians − expenses.
 *
 * Mileage keeps how far and at what rate (migration 204: distance,
 * distance_unit, distance_rate); `amount` is always the money that counts,
 * so the ledger and older apps keep working. For US bands the rate is
 * prefilled with the IRS business rate as of the expense date (a helper,
 * never tax advice: the band can change it).
 */
import { roundCents } from '@/lib/services/quoteMath';
import { stageUnitsFor, type BandUnitsSource } from '@/lib/stageUnits';

/** Saved ids (English, like the Finance card's); labels come from t(). */
export const GIG_EXPENSE_CATEGORIES = ['TRAVEL', 'RENTAL', 'COMMISSION', 'PARKING', 'FOOD', 'EQUIPMENT', 'OTHER'] as const;
export type GigExpenseCategory = (typeof GIG_EXPENSE_CATEGORIES)[number];

export type DistanceUnit = 'mi' | 'km';

/** An admin's band carries its country in the price list (bw_band_private). */
export type BandPlace = BandUnitsSource & { pricing_settings?: unknown };
export const bandCountry = (band: BandPlace | null | undefined): string => {
  const settings = band?.pricing_settings as { country?: unknown } | null | undefined;
  return String(band?.country ?? settings?.country ?? '').trim().toUpperCase();
};

/** Miles for a band that reads feet, kilometers for one that reads meters: one rule (stageUnitsFor, 362). */
export function distanceUnitFor(band: BandPlace | null | undefined): DistanceUnit {
  return band && stageUnitsFor({ ...band, country: bandCountry(band) }) === 'imperial' ? 'mi' : 'km';
}

/**
 * IRS business standard mileage rates, $ per mile, from the date each one
 * applies (irs.gov "Standard mileage rates"; 2026 revised from Jul 1,
 * Notice 2026-10 and its July revision). Update once a year.
 */
const IRS_RATES: [from: string, rate: number][] = [
  ['2024-01-01', 0.67],
  ['2025-01-01', 0.7],
  ['2026-01-01', 0.725],
  ['2026-07-01', 0.76],
];

/** The IRS rate for an expense on `date` (YYYY-MM-DD), null before the table. */
export function irsMileageRate(date: string): number | null {
  const d = String(date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  let rate: number | null = null;
  for (const [from, r] of IRS_RATES) if (d >= from) rate = r;
  return rate;
}

/** distance × rate, to the cent. */
export const mileageAmount = (distance: number, rate: number): number => roundCents((Number(distance) || 0) * (Number(rate) || 0));

/** Fee − musicians − expenses. Below zero when the gig lost money: shown as it is. */
export function gigBandFund(fee: number, payouts: number, expenses: { amount: number }[]): number {
  const spent = expenses.reduce((n, e) => n + (Number(e.amount) || 0), 0);
  return roundCents((Number(fee) || 0) - (Number(payouts) || 0) - spent);
}

export interface GigExpenseInput {
  bandId: string;
  eventId: string;
  date: string;
  category: GigExpenseCategory;
  title: string;
  /** Any expense but mileage. */
  amount?: number;
  /** Mileage: how far, in what, at what rate. */
  distance?: number;
  unit?: DistanceUnit;
  rate?: number;
}

/** The transactions row to insert. */
/** Their names, in English (t() translates them). */
export const EXPENSE_LABELS: Record<GigExpenseCategory, string> = {
  TRAVEL: 'Mileage',
  RENTAL: 'Rental',
  COMMISSION: 'Commission',
  PARKING: 'Parking & tolls',
  FOOD: 'Food',
  EQUIPMENT: 'Gear',
  OTHER: 'Other',
};

export function expenseRow(x: GigExpenseInput): Record<string, unknown> {
  const base = { band_id: x.bandId, event_id: x.eventId, date: x.date, type: 'expense', category: x.category, title: x.title.trim() };
  if (x.distance && x.distance > 0 && x.unit && x.rate != null) {
    const distance = Math.round(x.distance * 10) / 10;
    return {
      ...base,
      amount: mileageAmount(distance, x.rate),
      distance,
      distance_unit: x.unit,
      distance_rate: x.rate,
      // Read by people (and by apps before 204, which drop the columns).
      description: `${distance} ${x.unit} × ${x.rate}`,
    };
  }
  return { ...base, amount: roundCents(Number(x.amount) || 0) };
}

/**
 * "$1,900" for whole amounts, "$91.20" when there are cents (mileage, a
 * percent commission): the band fund then adds up to the cent. `always`: next to an amount that has cents (lib/moneyTogether).
 */
export function moneyWithCents(amount: number, symbol: string, locale?: string, always = false): string {
  const cents = Math.round(amount * 100);
  const whole = !always && cents % 100 === 0;
  return `${symbol}${(cents / 100).toLocaleString(locale, whole ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
