// "I can't" on one date (355): kept on the device from the tap, sent once, behind an answer for all the dates, and dropped by one.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ calls: [] as Record<string, unknown>[], reply: { data: { result: 'saved' }, error: null } as { data: unknown; error: unknown }, read: { data: [], error: null } as { data: unknown; error: unknown }, waits: false }));
vi.mock('@/lib/supabase', () => {
  const q: any = { select: () => q, in: () => q, gte: () => q, eq: () => q, then: (ok: (r: unknown) => unknown) => Promise.resolve(server.read).then(ok) };
  return { supabase: { rpc: async (fn: string, args: Record<string, unknown>) => { server.calls.push({ fn, ...args }); return server.reply; }, from: () => q } };
});
vi.mock('@/lib/offline/rsvpQueue', async (orig) => ({ ...(await orig<typeof import('@/lib/offline/rsvpQueue')>()), answerWaits: async () => server.waits }));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'me' }));

import { setDeviceAccount } from '../deviceAccount';
import { hold } from '../heldWrites';
import { giveAnswer, givenAnswers, givenId, resetRowAnswers, undoAnswer } from '../rowAnswer';
import { nightKey } from '../oneNight';
import { dropNights, listNightAnswers, nightAnswer, nightOp, othersOpenText, refusedNightText, sendNight, waitingNights } from '../services/nightAnswers';
import { liveOutboxApi } from '../services/liveOutboxApi';

const said = nightAnswer({ eventId: 'e1', night: '2027-01-05', start: '19:00:00', answer: 'declined' });
beforeEach(() => {
  localStorage.clear();
  resetRowAnswers();
  setDeviceAccount('me');
  Object.assign(server, { calls: [], reply: { data: { result: 'saved' }, error: null }, read: { data: [], error: null }, waits: false });
});

describe('one night, from the tap to the server', () => {
  it('is on this device until it is sent, then the server has the night and time that were on screen', async () => {
    hold(nightOp(said));
    expect(waitingNights('me')).toEqual([{ event_id: 'e1', user_id: 'me', night: '2027-01-05', answer: 'declined', start_time: '19:00:00' }]);
    expect(await liveOutboxApi.night({ kind: 'night', key: 'x', night: said }, 'me')).toEqual({ error: null });
    expect(server.calls).toEqual([expect.objectContaining({ fn: 'bw_answer_night', p_event: 'e1', p_night: '2027-01-05', p_answer: 'declined', p_start: '19:00', p_user: 'me', p_said_at: said.saidAt })]);
  });
  it('waits behind an answer for all the dates, and with no signal', async () => {
    server.waits = true;
    expect((await sendNight(said, 'me')).unsent).toBeTruthy();
    expect(server.calls).toEqual([]);
    server.waits = false;
    server.reply = { data: null, error: { message: 'TypeError: Failed to fetch' } };
    expect((await sendNight(said, 'me')).unsent).toBeTruthy();
  });
  it('an answer for all its dates takes its place', () => {
    hold(nightOp(said));
    giveAnswer(nightKey('e1', '2027-01-12'), 'no', async () => {});
    dropNights('e1');
    expect(waitingNights('me')).toEqual([]);
    expect(givenAnswers()).toEqual({});
  });
  it('its row undoes it by the event', () => {
    giveAnswer(nightKey('e1', '2027-01-05'), 'no', async () => {});
    expect(givenAnswers()[givenId('e1')]).toMatchObject({ answer: 'no', night: '2027-01-05' });
    expect(undoAnswer('e1')).toBe(true);
    expect(givenAnswers()).toEqual({});
  });
  it('a rehearsal changed meanwhile is said, one answered since is not', () => {
    expect(refusedNightText('moved')).toBe('This rehearsal changed since. Check its date and answer again.');
    expect([refusedNightText('saved'), refusedNightText('unchanged'), refusedNightText('stale')]).toEqual([null, null, null]);
  });
  it('the series changed since they saw it: the no is saved, and they hear the other dates still wait for an answer', async () => {
    server.reply = { data: { result: 'saved', series_open: true }, error: null };
    expect(await sendNight(said, 'me')).toEqual({ result: 'saved', othersOpen: true });
    expect(othersOpenText()).toBe('This rehearsal changed since. Answer for its other dates too.');
    server.reply = { data: { result: 'saved', series_open: false }, error: null };
    expect(await sendNight(said, 'me')).toEqual({ result: 'saved' });
  });
  it('a server without the table has no nights; one that didn’t answer keeps what is here', async () => {
    server.read = { data: null, error: { code: 'PGRST205' } };
    expect(await listNightAnswers(['e1'], '2027-01-01')).toEqual({ data: [], error: null });
    server.read = { data: null, error: { code: '500' } };
    expect((await listNightAnswers(['e1'], '2027-01-01')).data).toBeNull();
  });
});
