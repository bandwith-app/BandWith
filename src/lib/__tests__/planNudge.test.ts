import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Entitlements } from '@/lib/plans';

const invalidatePlan = vi.fn();
vi.mock('@/lib/usePlan', () => ({ invalidatePlan: (...a: unknown[]) => invalidatePlan(...a) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import { nearLimit, notePlanUse } from '../planNudge';
import { onPlanLimit, type PlanLimitHit } from '../planLimit';

const ent = (over: Partial<Entitlements> = {}): Entitlements => ({
  enforced: true,
  plan: 'free',
  source: null,
  status: null,
  trialEndsAt: null,
  grantUntil: null,
  isPayer: false,
  isAdmin: true,
  limits: { client_events_month: 1, storage_mb: 1024, admins: 1 },
  usage: { client_events_month: 1, storage_mb: 100, admins: 1 },
  checkout: true,
  notice: null,
  ...over,
});

/**
 * Upgrade nudges (owner 12-13, "Sì, costruisci gli avvisi di upgrade"): the
 * same limit sheet, once per band, limit and month, right after the action
 * that used the month's last client event or filled storage past 90%.
 * Admins of a Free band only, plans on only, never over Stage.
 */
describe('planNudge: when an admin is near a Free limit', () => {
  it('client events: right after the month’s last one is used', () => {
    expect(nearLimit(ent(), 'client_events_month')).toEqual({ used: 1, limit: 1 });
    expect(nearLimit(ent({ limits: { client_events_month: 3 }, usage: { client_events_month: 2 } }), 'client_events_month')).toBeNull();
  });

  it('storage: from 90% of the room, until it is full (then the block says it)', () => {
    expect(nearLimit(ent({ usage: { storage_mb: 922 } }), 'storage_mb')).toEqual({ used: 922, limit: 1024 });
    expect(nearLimit(ent({ usage: { storage_mb: 900 } }), 'storage_mb')).toBeNull();
    expect(nearLimit(ent({ usage: { storage_mb: 1024 } }), 'storage_mb')).toBeNull();
  });

  it('never for members, paid plans, plans off, or limits with no warning (admins)', () => {
    expect(nearLimit(ent({ isAdmin: false }), 'client_events_month')).toBeNull();
    expect(nearLimit(ent({ plan: 'pro' }), 'client_events_month')).toBeNull();
    expect(nearLimit(ent({ enforced: false }), 'client_events_month')).toBeNull();
    expect(nearLimit(ent(), 'admins')).toBeNull();
    expect(nearLimit(null, 'client_events_month')).toBeNull();
  });
});

describe('planNudge: notePlanUse shows the heads-up once per month', () => {
  let hits: PlanLimitHit[] = [];
  let off: () => void = () => {};
  beforeEach(() => {
    localStorage.clear();
    hits = [];
    off = onPlanLimit((h) => hits.push(h));
    invalidatePlan.mockReset();
    document.body.innerHTML = '';
  });
  afterEach(() => off());

  it('asks fresh numbers, then the sheet opens in its heads-up form', async () => {
    invalidatePlan.mockResolvedValue(ent());
    await notePlanUse('band-1', 'client_events_month', new Date(2026, 11, 13));
    expect(invalidatePlan).toHaveBeenCalledWith('band-1');
    expect(hits).toEqual([{ key: 'client_events_month', bandId: 'band-1', used: 1, limit: 1, near: true }]);
  });

  it('a second time in the same month: nothing; next month: once again', async () => {
    invalidatePlan.mockResolvedValue(ent());
    await notePlanUse('band-1', 'client_events_month', new Date(2026, 11, 13));
    await notePlanUse('band-1', 'client_events_month', new Date(2026, 11, 20));
    expect(hits).toHaveLength(1);
    await notePlanUse('band-1', 'client_events_month', new Date(2027, 0, 2));
    expect(hits).toHaveLength(2);
  });

  it('another band has its own heads-up', async () => {
    invalidatePlan.mockResolvedValue(ent());
    await notePlanUse('band-1', 'client_events_month', new Date(2026, 11, 13));
    await notePlanUse('band-2', 'client_events_month', new Date(2026, 11, 13));
    expect(hits.map((h) => h.bandId)).toEqual(['band-1', 'band-2']);
  });

  it('not near: nothing shown, nothing remembered', async () => {
    invalidatePlan.mockResolvedValue(ent({ usage: { client_events_month: 0 } }));
    await notePlanUse('band-1', 'client_events_month', new Date(2026, 11, 13));
    expect(hits).toHaveLength(0);
    invalidatePlan.mockResolvedValue(ent());
    await notePlanUse('band-1', 'client_events_month', new Date(2026, 11, 14));
    expect(hits).toHaveLength(1);
  });

  it('Stage / Live on screen: not shown, and kept for later', async () => {
    invalidatePlan.mockResolvedValue(ent());
    document.body.innerHTML = '<div class="bw-stage"></div>';
    await notePlanUse('band-1', 'client_events_month', new Date(2026, 11, 13));
    expect(hits).toHaveLength(0);
    document.body.innerHTML = '';
    await notePlanUse('band-1', 'client_events_month', new Date(2026, 11, 13));
    expect(hits).toHaveLength(1);
  });

  it('no band: nothing asked', async () => {
    await notePlanUse(null, 'client_events_month');
    expect(invalidatePlan).not.toHaveBeenCalled();
  });
});

describe('planNudge: where the heads-up and the plan sheet are asked', () => {
  const read = async (path: string) => {
    const NODE_FS = 'node:fs';
    const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (p: string, e: 'utf8') => string };
    const { process } = globalThis as unknown as { process: { cwd(): string } };
    return readFileSync(`${process.cwd()}/${path}`, 'utf8');
  };

  it('after a quote or contract reached the client, and after an upload', async () => {
    expect((await read('src/app/components/quotes/QuoteShareModal.tsx')).match(/notePlanUse\(bandId, 'client_events_month'\)/g)).toHaveLength(3);
    expect((await read('src/app/views/ContractsView.tsx')).match(/notePlanUse\(bandId, 'client_events_month'\)/g)).toHaveLength(2);
    expect(await read('src/lib/services/songFiles.ts')).toMatch(/void notePlanUse\(bandId, 'storage_mb'\);\s*return \{ ref:/);
  });

  it('no dead ends: Make admin over the limit, storage full on a suggestion, the Analytics window', async () => {
    expect(await read('src/app/views/BandMembersView.tsx')).toMatch(/label=\{t\('Make admin'\)\}[\s\S]{0,400}onClick=\{\(\) => showPlanLimit\(\{ key: 'admins'/);
    expect(await read('src/app/views/BandMembersView.tsx')).not.toMatch(/label=\{t\('Make admin'\)\}[^\n]*disabled/);
    expect(await read('src/lib/services/songSuggestions.ts')).toMatch(/storageFullError\(bandId\)/);
    expect(await read('src/app/views/SetlistManagerView.tsx')).toMatch(/storageFullError\(selectedBand\?\.id\)/);
    expect(await read('src/app/views/AnalyticsView.tsx')).toMatch(/isAdmin && \([\s\S]{0,200}onClick=\{openPlanScreen\}/);
  });
});
