/** App 2.0: who is booked in my place (bw_event_booked_subs, 253/264), in the demo as on the server. */
import { describe, expect, it } from 'vitest';
import { createDemoClient } from '../demoClient';
import { DEMO_USER } from '../seed';

describe('demo: bw_event_booked_subs', () => {
  it('the sub who said yes, and whose place it is, even to someone who said no to the date', async () => {
    const c = createDemoClient() as any;
    const me = DEMO_USER.id as string;
    const { data: mine } = await c.from('band_members').select('*').eq('user_id', me);
    const band_id = mine[0].band_id;
    const { data: ev } = await c.from('events').insert({ band_id, title: 'Rooftop Session', event_type: 'gig', event_date: '2099-06-12' }).select().single();
    await c.from('event_members').insert({ event_id: ev.id, user_id: me, status: 'declined' });
    const read = async () => (await c.rpc('bw_event_booked_subs', { p_event_id: ev.id })).data.map((r: any) => [r.deputy_name, r.replaces_user_id]);
    await c.from('deputy_requests').insert({ band_id, event_id: ev.id, deputy_id: 'd1', deputy_name: 'Owen Park', replaces_user_id: me, status: 'pending' });
    expect(await read()).toEqual([]);
    await c.from('deputy_requests').update({ status: 'available' }).eq('event_id', ev.id);
    expect(await read()).toEqual([['Owen Park', me]]);
  });
});
