import { describe, expect, it, vi } from 'vitest';

/** Dec 23: the demo answers like the server (313) before the plans start: the start day, and what the band gets. */
vi.mock('@/lib/supabase', async () => {
  const { createDemoClient } = await import('@/lib/demo/demoClient');
  return { supabase: createDemoClient() };
});

import { supabase } from '@/lib/supabase';
import { fetchBandPlan } from '@/lib/usePlan';
import { fetchFounderStatus } from '@/lib/founding';
import { planStart } from '@/lib/planText';

const db = supabase as any;

describe('demo: the Plan screen before the plans start', () => {
  it('the start day reaches the screen, and the promise follows the band’s rehearsals and gigs', async () => {
    await db.auth.signInWithPassword({ email: 'demo@bandwith.fun', password: 'demo' });
    const { data: me } = await db.auth.getUser();
    const { data: mine } = await db.from('band_members').select('band_id').eq('user_id', me.user.id).eq('role', 'admin');
    const band = mine[0].band_id as string;
    await db.from('plan_settings').upsert({ key: 'founding_rules', value: { launch_date: '2099-01-01', window_months: 3, free_months: 'all' } });
    expect(planStart(await fetchBandPlan(band, true))).toEqual({ date: '2099-01-01' });
    expect((await fetchFounderStatus(band))?.upcoming).toEqual({ founding: true, startsOn: '2099-01-01', freeUntil: '2099-03-31' });
    await db.from('events').delete().eq('band_id', band);
    expect((await fetchFounderStatus(band))?.upcoming).toEqual({ founding: false, startsOn: '2099-01-01', freeUntil: '2099-03-31' });
  });
});
