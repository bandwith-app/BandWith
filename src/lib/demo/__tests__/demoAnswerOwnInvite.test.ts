// Codex rev2 of #703 #14: the app answers its own invites through bw_answer_own_invite (265), and
// the demo (the e2e suite runs on it) did not know it: data null, no error, so every RSVP from
// the sheet, Event Detail or the queue ended as "no longer on this event". The demo answers as 265.
import { describe, expect, it } from 'vitest';
import { createDemoClient } from '../demoClient';
import { DEMO_USER } from '../seed';

async function setup(event: Record<string, unknown> = {}) {
  const c = createDemoClient() as any;
  const uid = DEMO_USER.id as string;
  const { data: mine } = await c.from('band_members').select('*').eq('user_id', uid);
  const band = mine[0].band_id as string;
  const { data: ev } = await c.from('events')
    .insert({ band_id: band, title: 'Rooftop Session', event_type: 'gig', event_date: '2099-06-12', date: '2099-06-12', start_time: '21:00', ...event })
    .select().single();
  const { data: row } = await c.from('event_members').insert({ event_id: ev.id, user_id: uid, status: 'pending' }).select().single();
  const answer = (status: string, extra: Record<string, unknown> = {}) =>
    c.rpc('bw_answer_own_invite', { p_event: ev.id, p_status: status, p_day: '2099-06-12', p_start: '21:00', p_check_start: true, ...extra });
  const status = async () => (await c.from('event_members').select('status, responded_at').eq('id', row.id).single()).data;
  return { c, ev, row, answer, status };
}

describe('demo: bw_answer_own_invite (265)', () => {
  it('saves the answer for the day and time seen; again: unchanged, the time moves on', async () => {
    const { row, answer, status } = await setup();
    const r = await answer('confirmed');
    expect(r.error).toBeNull();
    expect(r.data).toMatchObject({ result: 'saved', previous: 'pending', member: { id: row.id, status: 'confirmed' } });
    const first = (await status()).responded_at;
    expect((await answer('confirmed')).data.result).toBe('unchanged');
    expect((await status()).responded_at > first).toBe(true);
  });

  it('moved: another day or time, or no day: nothing written', async () => {
    const { answer, status } = await setup();
    expect((await answer('confirmed', { p_day: '2099-06-13' })).data.result).toBe('moved');
    expect((await answer('confirmed', { p_start: '20:00' })).data.result).toBe('moved');
    expect((await answer('confirmed', { p_day: null })).data.result).toBe('moved');
    expect((await status()).status).toBe('pending');
  });

  it('a repeating rehearsal: any of its dates, not a skipped one', async () => {
    const { answer } = await setup({ event_type: 'rehearsal', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: ['2099-06-19'] } });
    expect((await answer('confirmed', { p_day: '2099-06-26' })).data.result).toBe('saved');
    expect((await answer('declined', { p_day: '2099-06-19' })).data.result).toBe('moved');
  });

  it('stale and replaced: written over nothing newer, never on another invitation', async () => {
    const { row, answer, status } = await setup();
    await answer('confirmed');
    expect((await answer('declined', { p_check_seen: true, p_seen_at: null })).data.result).toBe('stale');
    const seen = (await status()).responded_at;
    expect((await answer('declined', { p_check_seen: true, p_seen_at: seen })).data.result).toBe('saved');
    expect((await answer('confirmed', { p_member: 'another-row' })).data.result).toBe('replaced');
    expect((await answer('confirmed', { p_invited_at: '2000-01-01T00:00:00Z' })).data.result).toBe('replaced');
    expect((await status()).status).toBe('declined');
    expect(row.id).toBeTruthy();
  });

  it('a request sent again gets its first reply', async () => {
    const { answer } = await setup();
    const req = '11111111-1111-4111-8111-111111111111';
    expect((await answer('confirmed', { p_request: req })).data).toMatchObject({ result: 'saved', previous: 'pending' });
    expect((await answer('confirmed', { p_request: req })).data).toMatchObject({ result: 'saved', previous: 'pending', retry: true });
  });

  it('rev3 #3: the series as seen; another cadence is moved', async () => {
    const rule = { frequency: 'weekly', interval: 1 };
    const { c, ev, answer } = await setup({ event_type: 'rehearsal', is_recurring: true, recurrence_rule: rule });
    const seen = { repeats: true, anchor: '2099-06-12', rule: { interval: 1, frequency: 'weekly' } };
    expect((await answer('confirmed', { p_day: '2099-06-26', p_series: seen })).data.result).toBe('saved');
    await c.from('events').update({ recurrence_rule: { frequency: 'weekly', interval: 2 } }).eq('id', ev.id);
    expect((await answer('declined', { p_day: '2099-06-26', p_series: seen })).data.result).toBe('moved');
    expect((await answer('declined', { p_series: { repeats: false } })).data.result).toBe('moved');
  });

  it('rev3 #10: given by another account: other_user, nothing written', async () => {
    const { answer, status } = await setup();
    expect((await answer('confirmed', { p_user: 'someone-else' })).data.result).toBe('other_user');
    expect((await status()).status).toBe('pending');
    expect((await answer('confirmed', { p_user: DEMO_USER.id })).data.result).toBe('saved');
  });

  // Codex rev5 of #703 #11: a request id sent for another row never takes over that row's receipt.
  it('rev5 #11: a request id is its row\'s: sent for another row, the first keeps its reply', async () => {
    const { c, answer } = await setup();
    const uid = DEMO_USER.id as string;
    const band = (await c.from('band_members').select('*').eq('user_id', uid)).data[0].band_id;
    const { data: ev2 } = await c.from('events')
      .insert({ band_id: band, title: 'Late Set', event_type: 'gig', event_date: '2099-06-12', date: '2099-06-12', start_time: '21:00' })
      .select().single();
    await c.from('event_members').insert({ event_id: ev2.id, user_id: uid, status: 'pending' });
    expect((await answer('confirmed', { p_request: 'r-1' })).data.result).toBe('saved');
    await c.rpc('bw_answer_own_invite', { p_event: ev2.id, p_status: 'declined', p_day: '2099-06-12', p_start: '21:00', p_check_start: true, p_request: 'r-1' });
    const again = await answer('confirmed', { p_request: 'r-1', p_check_seen: true, p_seen_at: null });
    expect(again.data).toMatchObject({ result: 'saved', retry: true });
  });

  it('not on the event: not_on_event', async () => {
    const { c, ev } = await setup();
    await c.from('event_members').delete().eq('event_id', ev.id);
    const r = await c.rpc('bw_answer_own_invite', { p_event: ev.id, p_status: 'confirmed', p_day: '2099-06-12', p_start: '21:00' });
    expect(r.data.result).toBe('not_on_event');
  });

  it('rev4 #4 #5: moved and replaced say the row as it is now', async () => {
    const { row, answer } = await setup();
    expect((await answer('confirmed', { p_day: '2099-06-13' })).data).toMatchObject({ result: 'moved', member: { id: row.id, status: 'pending' } });
    expect((await answer('confirmed', { p_member: 'another-row' })).data).toMatchObject({ result: 'replaced', member: { id: row.id, status: 'pending' } });
  });
});

// Codex rev4 of #703 #7: 265's notifications_answer_request_once in the demo.
describe('demo: an answer\'s notice, once per admin and request', () => {
  it('a second copy for the same admin and request is refused (23505); another request is not', async () => {
    const c = createDemoClient() as any;
    const notice = (user_id: string, answer_request: string) =>
      c.from('notifications').insert({ user_id, type: 'event_confirmed', title: 'Carol confirmed', data: { event_id: 'ev-1', answer_request } });
    expect((await notice('bob', 'req-1')).error).toBeNull();
    expect((await notice('bob', 'req-1')).error).toMatchObject({ code: '23505' });
    expect((await notice('dana', 'req-1')).error).toBeNull();
    expect((await notice('bob', 'req-2')).error).toBeNull();
    const { data } = await c.from('notifications').select('*').eq('user_id', 'bob');
    expect(data.filter((n: any) => n.data?.answer_request === 'req-1')).toHaveLength(1);
  });
});
