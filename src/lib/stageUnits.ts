/**
 * Units of the stage (rider & stage, plan R1 / decision D1): feet and
 * 20 A · 120 V circuits for US bands, meters and 16 A · 230 V everywhere else.
 *
 * Per band, not per device (unlike the km / miles setting in src/lib/units.ts):
 * the PDF and what the venue reads must say the same thing whoever opens it.
 * One rule, the same for every member and for the venue (362,
 * bw_stage_units_of): an admin's choice in Band settings › Travel & sound
 * (`bands.settings.stage_units`), else the band's country, else the place of
 * its time zone, else its currency. The country is admins only and the time
 * zone rule lives in the database: it says 'metric' or 'imperial' for each of
 * my bands (bw_my_stage_units, on the band as `stage_units_auto`). Without
 * 362: the country where it is known, else the currency.
 *
 * The plot always stores meters (event_stage.plots width_m / depth_m, one
 * decimal): only what people read and type is converted. One decimal of a
 * meter is a third of a foot, so a whole number of feet survives a save.
 */
import type { StagePlot } from './stagePlot';

export type StageUnits = 'metric' | 'imperial';

const FT_PER_M = 1 / 0.3048;
const MAX_M = 100;

const isUnits = (v: unknown): v is StageUnits => v === 'metric' || v === 'imperial';

export interface BandUnitsSource {
  /** bands.settings (jsonb): `stage_units` when an admin chose. */
  settings?: unknown;
  /** bands.pricing_currency, readable by every member. */
  pricing_currency?: string | null;
  /** pricing_settings.country (admins only). */
  country?: string | null;
  /** The server's answer (362), for who can't read the country. */
  stage_units_auto?: string | null;
}

/** The US and its territories: feet. Everybody else: meters. */
const FEET = ['US', 'PR', 'VI', 'GU', 'MP', 'AS'];

/** The fifty states and DC, by every name a device may give the zone. Territories have their own country. */
const US_ZONES = new Set([
  'America/New_York', 'America/Detroit', 'America/Chicago', 'America/Menominee', 'America/Denver', 'America/Boise',
  'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'America/Juneau', 'America/Sitka', 'America/Metlakatla',
  'America/Yakutat', 'America/Nome', 'America/Adak', 'America/Atka', 'America/Indianapolis', 'America/Fort_Wayne',
  'America/Louisville', 'America/Knox_IN', 'America/Shiprock', 'Navajo', 'Pacific/Honolulu',
]);
export function isAmericanTimeZone(zone: string | null | undefined): boolean {
  const z = String(zone ?? '').trim();
  return US_ZONES.has(z) || /^(US|America\/(Indiana|Kentucky|North_Dakota))\//.test(z);
}

/** The band's stage units: its choice, else its country, else the server's answer, else its currency. */
export function stageUnitsFor(band: BandUnitsSource | null | undefined): StageUnits {
  if (!band) return 'metric';
  const s = band.settings;
  const chosen = s && typeof s === 'object' ? (s as Record<string, unknown>).stage_units : undefined;
  if (isUnits(chosen)) return chosen;
  const country = String(band.country ?? '').trim().toUpperCase();
  if (country) return FEET.includes(country) ? 'imperial' : 'metric';
  if (isUnits(band.stage_units_auto)) return band.stage_units_auto;
  return String(band.pricing_currency ?? '').trim().toUpperCase() === 'USD' ? 'imperial' : 'metric';
}

/** bands.settings with the band's choice (null: back to automatic). */
export function withStageUnits(settings: unknown, units: StageUnits | null): Record<string, unknown> {
  const base = settings && typeof settings === 'object' && !Array.isArray(settings) ? { ...(settings as Record<string, unknown>) } : {};
  if (units) base.stage_units = units;
  else delete base.stage_units;
  return base;
}

/** Meters → what people read: whole feet, or meters to one decimal. */
export function toDisplayLength(meters: number | null | undefined, units: StageUnits): string {
  const n = Number(meters);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (units === 'imperial') return String(Math.round(n * FT_PER_M));
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/** What people typed → meters (null when empty or not a positive number). */
export function fromDisplayLength(value: string, units: StageUnits): number | null {
  const n = Number(String(value).trim().replace(',', '.'));
  if (!String(value).trim() || !Number.isFinite(n) || n <= 0) return null;
  const m = units === 'imperial' ? n / FT_PER_M : n;
  return Math.min(MAX_M, m);
}

/** A new plot's size: 24 × 16 ft for US bands (stored 7.3 × 4.9 m), else 6 × 4 m. */
export const defaultStageSize = (units: StageUnits): { widthM: number; depthM: number } =>
  units === 'imperial' ? { widthM: 7.3, depthM: 4.9 } : { widthM: 6, depthM: 4 };

/** Short unit after a number: "ft" / "m". */
export const lengthUnit = (units: StageUnits): string => (units === 'imperial' ? 'ft' : 'm');

/** "24 × 16 ft" / "6 × 4 m", or '' without both sides. */
export function stageSizeIn(plot: Pick<StagePlot, 'widthM' | 'depthM'> | undefined, units: StageUnits): string {
  const w = toDisplayLength(plot?.widthM, units);
  const d = toDisplayLength(plot?.depthM, units);
  return w && d ? `${w} × ${d} ${lengthUnit(units)}` : '';
}

/**
 * The venue page (no band settings there): the reader's own convention,
 * feet for a US reader. Only the first language with a region counts, as
 * in src/lib/units.ts.
 */
export function unitsFromLocale(langs: readonly string[]): StageUnits {
  for (const l of langs) {
    const region = /[-_]([A-Za-z]{2})\b/.exec(l || '')?.[1]?.toUpperCase();
    if (region) return region === 'US' ? 'imperial' : 'metric';
  }
  return 'metric';
}
