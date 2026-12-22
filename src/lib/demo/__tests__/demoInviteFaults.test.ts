// The demo (the e2e suite runs on it) answers as the server: a link that isn't valid any more is
// no row, not a server error (204), and a refused write refuses an invite's answer too (271).
import { afterEach, describe, expect, it } from 'vitest';
import { createDemoClient } from '../demoClient';
import { DEMO_USER } from '../seed';

const w = window as unknown as { __bwDemoWrites?: Record<string, string> };
afterEach(() => { delete w.__bwDemoWrites; });

describe('demo: invites answer as the server', () => {
  it('204: an invite link nobody made gives no row and no error', async () => {
    const c = createDemoClient() as any;
    const r = await c.rpc('bw_preview_invitation', { p_token: '3f2b6c1e-8a4d-4c2e-9b7a-0d1e2f3a4b5c' });
    expect(r.error).toBeNull();
    expect(r.data).toEqual([]);
  });

  it('271: with event_members refused, the answer is refused and nothing is written', async () => {
    const c = createDemoClient() as any;
    const uid = DEMO_USER.id as string;
    const { data: mine } = await c.from('band_members').select('*').eq('user_id', uid);
    const { data: ev } = await c.from('events')
      .insert({ band_id: mine[0].band_id, title: 'Rooftop Session', event_type: 'gig', event_date: '2099-06-12', date: '2099-06-12', start_time: '21:00' })
      .select().single();
    const { data: row } = await c.from('event_members').insert({ event_id: ev.id, user_id: uid, status: 'pending' }).select().single();
    const answer = () => c.rpc('bw_answer_own_invite', { p_event: ev.id, p_status: 'confirmed', p_day: '2099-06-12', p_start: '21:00', p_check_start: true });
    const status = async () => (await c.from('event_members').select('status').eq('id', row.id).single()).data.status;

    w.__bwDemoWrites = { event_members: 'refuse' };
    expect((await answer()).error).toMatchObject({ code: '42501' });
    w.__bwDemoWrites = { event_members: 'fail' };
    expect((await answer()).error).toMatchObject({ code: '500' });
    w.__bwDemoWrites = { event_members: 'zero' };
    expect((await answer()).data).toEqual({ result: 'not_on_event' });
    expect(await status()).toBe('pending');

    delete w.__bwDemoWrites;
    expect((await answer()).data.result).toBe('saved');
    expect(await status()).toBe('confirmed');
  });
});
