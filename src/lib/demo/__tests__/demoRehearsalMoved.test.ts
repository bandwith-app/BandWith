// 284: the demo says "moved" for a date moved with "only this date", as the
// server does (291), and "off" for a date deleted.
import { describe, expect, it } from 'vitest';
import { createDemoClient } from '../demoClient';

const RULE = { frequency: 'weekly', weekdays: [2], skip_dates: [] as string[] };

async function series() {
  const c = createDemoClient() as any;
  const { data: ev } = await c.from('events').insert({ band_id: 'demo-band', title: 'Rehearsal', event_type: 'rehearsal', status: 'confirmed', event_date: '2027-01-05', start_time: '19:00', venue: 'Room 2', is_recurring: true, recurrence_rule: RULE }).select().single();
  const { data: dep } = await c.from('band_deputies').insert({ band_id: 'demo-band', name: 'Sam Rivera', user_id: null, email: null }).select().single();
  await c.rpc('bw_deputy_request_open', { p_event_id: ev.id, p_deputy_id: dep.id });
  const skip = (days: string[]) => c.from('events').update({ recurrence_rule: { ...RULE, skip_dates: days } }).eq('id', ev.id);
  // rehearsalSkip's steps without 195: the one-off, then the old date out.
  const move = async (from: string[], to: Record<string, unknown>) => {
    await c.from('events').insert({ band_id: 'demo-band', title: 'Rehearsal', event_type: 'rehearsal', status: 'confirmed', start_time: '19:00', venue: 'Room 2', parent_event_id: ev.id, is_recurring: false, ...to });
    await skip(from);
  };
  const toTell = async (day: string) => (await c.rpc('bw_rehearsal_date_to_tell', { p_event_id: ev.id, p_date: day })).data;
  const from = async () => ((await c.from('events').select('*').eq('parent_event_id', ev.id)).data as { moved_from?: string | null }[]).map((e) => e.moved_from ?? null);
  return { skip, move, toTell, from };
}

describe('demo: a gig moved after its sub said yes (walk B2)', () => {
  it('the sub is asked again on another day, and keeps the yes on another place', async () => {
    const c = createDemoClient() as any;
    const { data: ev } = await c.from('events').insert({ band_id: 'demo-band', title: 'Loft Party', event_type: 'gig', status: 'confirmed', event_date: '2027-01-09', start_time: '20:00', venue: 'Room 2' }).select().single();
    const { data: dep } = await c.from('band_deputies').insert({ band_id: 'demo-band', name: 'Sam Rivera', user_id: null, email: null }).select().single();
    const { data: open } = await c.rpc('bw_deputy_request_open', { p_event_id: ev.id, p_deputy_id: dep.id });
    await c.from('deputy_requests').update({ status: 'available', responded_at: '2027-01-01T10:00:00Z' }).eq('id', open[0].id);
    const now = async () => (await c.from('deputy_requests').select('*').eq('id', open[0].id).single()).data;
    await c.from('events').update({ venue: 'Pier Sound' }).eq('id', ev.id);
    expect((await now()).status).toBe('available');
    await c.from('events').update({ event_date: '2027-01-16' }).eq('id', ev.id);
    expect(await now()).toMatchObject({ status: 'pending', responded_at: null });
  });
});

describe('demo: whom to tell about a date', () => {
  it('moved: says where to (day and time, the place only if different)', async () => {
    const s = await series();
    await s.move(['2027-01-12'], { event_date: '2027-01-14', start_time: '18:30' });
    expect(await s.toTell('2027-01-12')).toMatchObject([{ name: 'Sam Rivera', off: true, moved_to: { day: '2027-01-14', time: '18:30' } }]);
    expect((await s.toTell('2027-01-12'))[0].moved_to.place).toBeUndefined();
  });

  it('a date deleted after a move is just off', async () => {
    const s = await series();
    await s.move(['2027-01-12'], { event_date: '2027-01-14', venue: 'Pier Sound' });
    await s.skip(['2027-01-12', '2027-01-19']);
    expect(await s.toTell('2027-01-19')).toMatchObject([{ off: true, moved_to: null }]);
    expect((await s.toTell('2027-01-12'))[0].moved_to).toMatchObject({ day: '2027-01-14', place: 'Pier Sound' });
  });

  // 357: as the server.
  it('the moved night knows its old date, until that date is put back in the series', async () => {
    const s = await series();
    await s.move(['2027-01-12'], { event_date: '2027-01-14' });
    expect(await s.from()).toEqual(['2027-01-12']);
    await s.skip([]);
    expect(await s.from()).toEqual([null]);
  });
});
