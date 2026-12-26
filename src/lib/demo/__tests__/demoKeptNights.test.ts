// 339 in the demo: the nights a member played stay in their numbers when their answer, the series or
// their place in the band changes, through the demo's own writes.
import { describe, expect, it } from 'vitest';
import { createDemoClient } from '../demoClient';
import { DEMO_USER } from '../seed';
import { toLocalDateString } from '@/lib/dates';

const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return toLocalDateString(d); };

async function weekly() {
  const c = createDemoClient() as any;
  const { data: admins } = await c.from('band_members').select('*').eq('role', 'admin').eq('user_id', DEMO_USER.id);
  const band = admins[0].band_id as string;
  const { data: mates } = await c.from('band_members').select('*').eq('band_id', band).neq('user_id', DEMO_USER.id);
  const mate = mates.find((m: { is_active?: boolean }) => m.is_active !== false);
  const leo = mate.user_id as string;
  await c.from('band_members').update({ joined_at: '2024-01-01T12:00:00Z' }).eq('id', mate.id);
  const count = async () => {
    const { data } = await c.rpc('bw_member_stats', { p_band_id: band, p_from: day(-300), p_to: day(60), p_today: day(0) });
    return data.find((r: { user_id: string }) => r.user_id === leo)?.rehearsals as number;
  };
  const others = await count();
  const { data } = await c.from('events').insert({ band_id: band, title: 'Rehearsal', event_type: 'rehearsal', status: 'confirmed', event_date: day(-206), start_time: '20:00:00', is_recurring: true, recurrence_rule: { freq: 'weekly', interval: 1 }, created_at: new Date(Date.now() - 207 * 86_400_000).toISOString() }).select().single();
  await c.from('event_members').insert({ event_id: data.id, user_id: leo, status: 'confirmed' });
  return {
    c, band, leo, mate, id: data.id as string,
    nights: async () => (await count()) - others,
    series: (patch: Record<string, unknown>) => c.from('events').update(patch).eq('id', data.id),
    answer: (status: string) => c.from('event_members').update({ status }).eq('event_id', data.id).eq('user_id', leo),
    status: async () => (await c.from('event_members').select('status').eq('event_id', data.id).eq('user_id', leo).single()).data.status,
  };
}

describe('demo: what was played stays played (339)', () => {
  it('a new time after 30 nights', async () => {
    const s = await weekly();
    expect(await s.nights()).toBe(30);
    await s.series({ start_time: '19:00:00' });
    expect([await s.status(), await s.nights()]).toEqual(['pending', 30]);
    await s.answer('confirmed');
    expect(await s.nights()).toBe(30);
  });
  it('a no, and the series called off', async () => {
    const s = await weekly();
    await s.answer('declined');
    expect(await s.nights()).toBe(30);
    await s.answer('confirmed');
    await s.series({ status: 'cancelled' });
    expect(await s.nights()).toBe(30);
  });
  it('left the band and came back', async () => {
    const s = await weekly();
    await s.c.from('band_members').delete().eq('id', s.mate.id);
    expect(await s.status()).toBe('declined');
    await s.c.from('band_members').insert({ ...s.mate, joined_at: new Date().toISOString() });
    expect(await s.nights()).toBe(30);
  });
  it('the series deleted: its nights go with it', async () => {
    const s = await weekly();
    await s.answer('declined');
    await s.c.from('events').delete().eq('id', s.id);
    expect(await s.nights()).toBe(0);
  });
});
