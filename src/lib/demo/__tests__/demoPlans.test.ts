import { describe, it, expect } from 'vitest';
import { buildSeed } from '../seed';
import { FIGURES } from '../../../../site/src/content/pricing';

/**
 * Paid plans L8 (hub decision 2026-12-06, option A): the demo's plan rows are
 * the public figures of bandwith.fun/pricing, read from the site's own source,
 * so the Academy screenshots show what the pricing page says. No price ever
 * enters the demo or the app, and the public demo keeps the plans off.
 */
const DEMO_SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**', '!/src/**/*.test.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const mb = (s: string) => {
  const m = /^(\d+)\s*(MB|GB)$/.exec(s);
  if (!m) throw new Error(`storage figure ${s}`);
  return Number(m[1]) * (m[2] === 'GB' ? 1024 : 1);
};

describe('demo plans: the public figures, plans off', () => {
  const seed = buildSeed();
  const limit = (plan: string, key: string) => seed.plan_limits?.find((r) => r.plan === plan && r.key === key)?.value;
  const setting = (key: string) => seed.plan_settings?.find((r) => r.key === key)?.value;

  it('Free has the limits the pricing page shows', () => {
    expect(limit('free', 'client_events_month')).toBe(FIGURES.free.clientEvents);
    expect(limit('free', 'admins')).toBe(FIGURES.free.admins);
    expect(limit('free', 'storage_mb')).toBe(mb(FIGURES.free.storage));
    expect(limit('free', 'analytics_days')).toBe(FIGURES.free.chartDays);
    expect(limit('free', 'bands_as_admin')).toBe(FIGURES.free.bandsAsAdmin);
    expect(limit('free', 'branding')).toBe(0);
  });

  it('Pro and Bandleader have the same room, as the page says', () => {
    for (const plan of ['pro', 'bandleader']) {
      expect(limit(plan, 'admins')).toBe(FIGURES.pro_.admins);
      expect(limit(plan, 'storage_mb')).toBe(mb(FIGURES.pro_.storage));
      expect(limit(plan, 'client_events_month')).toBeNull();
      expect(limit(plan, 'analytics_days')).toBeNull();
    }
  });

  it('the trial and the Bandleader cap are the page’s', () => {
    expect(setting('trial_days')).toBe(FIGURES.trialDays);
    expect(setting('bandleader_band_cap')).toBe(FIGURES.bandleader.bands);
  });

  it('the public demo keeps the plans off', () => {
    const on = (seed.platform_switches ?? []).filter((r) => String(r.key).startsWith('plans_') && r.enabled === true);
    expect(on).toEqual([]);
  });

  it('no plan price in the demo data (only limits and settings)', () => {
    const plans = JSON.stringify([seed.plan_limits, seed.plan_settings]);
    expect(plans).not.toMatch(/\$|€|USD|EUR|price/i);
    expect(DEMO_SOURCES['/src/lib/demo/planRows.ts']).not.toMatch(/\$\s?\d/);
  });

  it('the app reads the limits file, never the prices file', () => {
    const bad = Object.entries(DEMO_SOURCES)
      .filter(([, text]) => /content\/pricing['"]/.test(text))
      .map(([f]) => f);
    expect(bad).toEqual([]);
    const limits = Object.entries(DEMO_SOURCES).filter(([, text]) => /site\/src\/content\/limits['"]/.test(text));
    expect(limits.map(([f]) => f).sort()).toEqual(['/src/lib/demo/planRows.ts', '/src/lib/planText.ts']);
  });
});
