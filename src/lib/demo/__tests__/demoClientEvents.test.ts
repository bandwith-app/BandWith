// Paid plans L2/L3 (217, 218) in the demo: one limit for work with clients,
// client_events_month (a gig counts once, at its first send to the client),
// and no limits on deputies, band gear and the band's own templates.
import { describe, expect, it } from 'vitest';
import { createDemoClient } from '../demoClient';

async function setup() {
  const c = createDemoClient() as any;
  const { data: admins } = await c.from('band_members').select('*').eq('role', 'admin');
  const band = admins[0].band_id as string;
  await c.from('platform_switches').insert({ key: 'plans_enforced', enabled: true });
  const usage = async () => (await c.rpc('bw_band_entitlements', { p_band_id: band })).data?.usage ?? {};
  const gig = async (title: string) => (await c.from('events').insert({ band_id: band, title, date: '2026-12-20' }).select().single()).data.id as string;
  const quote = async (eventId: string) => {
    const { data: q } = await c.from('quotes').insert({ band_id: band, event_id: eventId, status: 'draft' }).select().single();
    await c.from('quote_links').insert({ quote_id: q.id, band_id: band, status: 'draft', version: 1, snapshot: {} });
    return q.id as string;
  };
  const send = async (q: string, kind = 'sent') => (await c.rpc('bw_quote_link_mark_sent', { p_quote_id: q, p_kind: kind })).error;
  return { c, band, usage, gig, quote, send };
}

describe('demo: client events a month (217)', () => {
  it('a gig counts once, at its first send; a second new gig this month is refused', async () => {
    const { c, band, usage, gig, quote, send } = await setup();
    const before = Number((await usage()).client_events_month ?? NaN);
    expect(Number.isFinite(before)).toBe(true);
    await c.from('plan_limits').insert({ plan: 'free', key: 'client_events_month', value: before + 1 });

    const gigA = await gig('Riverside Wedding');
    const qa = await quote(gigA);
    expect(await send(qa)).toBeNull();
    expect(Number((await usage()).client_events_month)).toBe(before + 1);
    expect(await send(qa, 'reminded')).toBeNull();
    expect(await send(qa)).toBeNull();
    const contract = await c.from('contracts').insert({ band_id: band, event_id: gigA, type: 'contract', sent_at: new Date().toISOString() });
    expect(contract.error).toBeNull();
    expect(Number((await usage()).client_events_month)).toBe(before + 1);

    const gigB = await gig('Harbor Gala');
    const err = await send(await quote(gigB));
    expect(String(err?.message)).toBe('BW_PLAN_LIMIT:client_events_month');
    const contractB = await c.from('contracts').insert({ band_id: band, event_id: gigB, type: 'contract', sent_at: new Date().toISOString() });
    expect(String(contractB.error?.message)).toBe('BW_PLAN_LIMIT:client_events_month');
    const rider = await c.from('contracts').insert({ band_id: band, event_id: gigB, type: 'rider', sent_at: new Date().toISOString() });
    expect(rider.error).toBeNull();
  });

  it('the counters are client events, admins and storage only (218)', async () => {
    const { usage } = await setup();
    expect(Object.keys(await usage()).sort()).toEqual(['admins', 'client_events_month', 'storage_mb']);
  });
});

describe('demo: people and tools have no limit (218)', () => {
  it('deputies, band gear and templates are added past an old limit row', async () => {
    const { c, band } = await setup();
    for (const key of ['deputies', 'gear_items', 'custom_templates']) await c.from('plan_limits').insert({ plan: 'free', key, value: 0 });
    expect((await c.from('band_deputies').insert({ band_id: band, name: 'Sam Rivera' })).error).toBeNull();
    expect((await c.from('inventory').insert({ band_id: band, name: 'Spare IEM pack', owner_id: null })).error).toBeNull();
    expect((await c.from('task_templates').insert({ band_id: band, name: 'Load-in', is_default: false })).error).toBeNull();
  });
});

describe('demo: the client-event limit holds (242, review 12-13)', () => {
  it('F11: a contract is checked before it goes out; the check records nothing', async () => {
    const { c, band, usage, gig, quote, send } = await setup();
    const before = Number((await usage()).client_events_month ?? 0);
    await c.from('plan_limits').insert({ plan: 'free', key: 'client_events_month', value: before + 1 });
    const gigA = await gig('Riverside Wedding');
    const draft = (await c.from('contracts').insert({ band_id: band, event_id: gigA, type: 'contract' }).select().single()).data;
    const ok = await c.rpc('bw_contract_send_check', { p_contract_id: draft.id });
    expect(ok.error).toBeNull();
    expect(Number((await usage()).client_events_month)).toBe(before);

    expect(await send(await quote(await gig('Harbor Gala')))).toBeNull();
    const over = await c.rpc('bw_contract_send_check', { p_contract_id: draft.id });
    expect(String(over.error?.message)).toBe('BW_PLAN_LIMIT:client_events_month');
    const rider = (await c.from('contracts').insert({ band_id: band, event_id: gigA, type: 'rider' }).select().single()).data;
    expect((await c.rpc('bw_contract_send_check', { p_contract_id: rider.id })).error).toBeNull();
  });

  it('F16: a resent contract keeps its first send date (riders apart)', async () => {
    const { c, band, gig } = await setup();
    await c.from('platform_switches').update({ enabled: false }).eq('key', 'plans_enforced');
    const first = '2026-10-02T15:00:00.000Z';
    const k = (await c.from('contracts').insert({ band_id: band, event_id: await gig('Old Mill'), type: 'contract', sent_at: first }).select().single()).data;
    const { data } = await c.from('contracts').update({ status: 'sent', sent_at: new Date().toISOString() }).eq('id', k.id).select().single();
    expect(data.sent_at).toBe(first);
    const r = (await c.from('contracts').insert({ band_id: band, type: 'rider', sent_at: first }).select().single()).data;
    const { data: rv } = await c.from('contracts').update({ status: 'draft', sent_at: null }).eq('id', r.id).select().single();
    expect(rv.sent_at).toBeNull();
  });
});
