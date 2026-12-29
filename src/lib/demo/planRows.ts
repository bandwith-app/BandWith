/**
 * The demo's plan rows (paid plans L8, hub decision 2026-12-06): the public
 * limit values of bandwith.fun/pricing, read from the site's own source
 * (site/src/content/limits.ts, which holds no amounts), so the Academy
 * screenshots show what the pricing page says. The real rows live only in
 * the database. The plans stay off in the demo: platform_switches carries no
 * plans_* row, and the captures and the e2e turn them on for themselves.
 */
import { LIMITS } from '../../../site/src/content/limits';

type Row = Record<string, unknown>;

const mb = (s: string): number => {
  const m = /^(\d+)\s*(MB|GB)$/.exec(s);
  if (!m) throw new Error(`storage figure ${s}`);
  return Number(m[1]) * (m[2] === 'GB' ? 1024 : 1);
};

/** Pro's room, which Bandleader gives each band it covers; null = no number. */
const paid = (plan: 'pro' | 'bandleader'): Row[] => [
  { plan, key: 'client_events_month', value: null },
  { plan, key: 'admins', value: LIMITS.pro.admins },
  { plan, key: 'storage_mb', value: mb(LIMITS.pro.storage) },
  { plan, key: 'analytics_days', value: null },
  { plan, key: 'branding', value: null },
  { plan, key: 'bands_as_admin', value: null },
  { plan, key: 'click_track', value: null },
];

export const demoPlanLimits = (): Row[] => [
  { plan: 'free', key: 'client_events_month', value: LIMITS.free.clientEvents },
  { plan: 'free', key: 'admins', value: LIMITS.free.admins },
  { plan: 'free', key: 'storage_mb', value: mb(LIMITS.free.storage) },
  { plan: 'free', key: 'analytics_days', value: LIMITS.free.chartDays },
  { plan: 'free', key: 'branding', value: 0 },
  { plan: 'free', key: 'bands_as_admin', value: LIMITS.free.bandsAsAdmin },
  { plan: 'free', key: 'click_track', value: 0 },
  ...paid('pro'),
  ...paid('bandleader'),
];

export const demoPlanSettings = (): Row[] => [
  { key: 'trial_days', value: LIMITS.trialDays },
  { key: 'bandleader_band_cap', value: LIMITS.bandleaderBands },
];
