// Audit of #760 (290 in the demo): cancel, move, put back is how a gig is postponed.
// Nobody is asked while it is off; back on another day, everyone is.
import { describe, expect, it } from 'vitest';
import { createDemoClient } from '../demoClient';
import { DEMO_USER } from '../seed';

const DAY = '2099-06-12';
const NEXT = '2099-06-19';

async function gig() {
  const c = createDemoClient() as any;
  const { data: admins } = await c.from('band_members').select('*').eq('role', 'admin').eq('user_id', DEMO_USER.id);
  const band = admins[0].band_id as string;
  const { data: mates } = await c.from('band_members').select('*').eq('band_id', band).neq('user_id', DEMO_USER.id);
  const mate = mates.find((m: { is_active?: boolean }) => m.is_active !== false).user_id as string;
  const { data } = await c.from('events').insert({ band_id: band, title: 'Rooftop Session', event_type: 'gig', status: 'confirmed', event_date: DAY, start_time: '20:00:00' }).select().single();
  const id = data.id as string;
  await c.from('event_members').insert({ event_id: id, user_id: mate, status: 'confirmed' });
  const change = (patch: Record<string, unknown>) => c.from('events').update(patch).eq('id', id);
  const answer = async () => (await c.from('event_members').select('status').eq('event_id', id).eq('user_id', mate).single()).data.status as string;
  return { change, answer };
}

describe('demo: a cancelled gig put back (290)', () => {
  it('moved while it was off: asked again only once it is back', async () => {
    const { change, answer } = await gig();
    await change({ status: 'cancelled' });
    await change({ event_date: NEXT });
    expect(await answer()).toBe('confirmed');
    await change({ status: 'confirmed' });
    expect(await answer()).toBe('pending');
  });
  it('put back on the new day in one save', async () => {
    const { change, answer } = await gig();
    await change({ status: 'cancelled' });
    await change({ status: 'confirmed', event_date: NEXT });
    expect(await answer()).toBe('pending');
  });
  it('as it was, or moved and moved back: the answers stay', async () => {
    const { change, answer } = await gig();
    await change({ status: 'cancelled' });
    await change({ status: 'confirmed' });
    expect(await answer()).toBe('confirmed');
    await change({ status: 'cancelled' });
    await change({ event_date: NEXT });
    await change({ event_date: DAY });
    await change({ status: 'confirmed' });
    expect(await answer()).toBe('confirmed');
  });
  it('a draft for a while before it is back on: asked for the new day', async () => {
    const { change, answer } = await gig();
    await change({ status: 'cancelled' });
    await change({ status: 'draft' });
    await change({ event_date: NEXT });
    expect(await answer()).toBe('confirmed');
    await change({ status: 'confirmed' });
    expect(await answer()).toBe('pending');
  });
  it('a gig that is on: asked at once, as before', async () => {
    const { change, answer } = await gig();
    await change({ start_time: '21:00:00' });
    expect(await answer()).toBe('pending');
  });
});
