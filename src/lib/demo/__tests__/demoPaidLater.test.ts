// 338 in the demo: a later payment recorded with no day counts today. The demo crashed there.
import { describe, expect, it } from 'vitest';
import { createDemoClient } from '../demoClient';
import { DEMO_USER } from '../seed';
import { todayLocal } from '@/lib/dates';

describe('demo: the rest paid later (338)', () => {
  it('with no day given it is today', async () => {
    const c = createDemoClient() as any;
    const { data: admins } = await c.from('band_members').select('*').eq('role', 'admin').eq('user_id', DEMO_USER.id);
    const { data } = await c.from('events').insert({ band_id: admins[0].band_id, title: 'Rooftop Session', event_type: 'gig', status: 'confirmed', event_date: '2026-10-09', fee: 600 }).select().single();
    const save = (patch: Record<string, unknown>) => c.from('events').update(patch).eq('id', data.id);
    const row = async () => (await c.from('events').select('*').eq('id', data.id).single()).data;
    await save({ payment_status: 'paid', paid_amount: 500 });
    const { error } = await save({ paid_amount: 600, paid_later_amount: 100 });
    expect(error).toBeNull();
    expect(await row()).toMatchObject({ paid_amount: 600, paid_later_amount: 100, paid_later_on: todayLocal() });
  });
});
