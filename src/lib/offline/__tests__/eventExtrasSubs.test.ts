/** Rehearsal subs ticked offline (review of #743, H4): asked when the event is sent. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({ invite: vi.fn(), tell: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => ({}) } }));
vi.mock('@/lib/services/rehearsalSubs', () => ({ inviteRehearsalSubs: mocks.invite }));
vi.mock('@/lib/rehearsalTell', () => ({ openRehearsalTell: mocks.tell, rehearsalWhen: (d: string) => d }));

import { replayEventExtras, remainingExtras } from '../eventExtras';
import { refusedEventChange } from '../droppedEventChange';

const subs = { bandId: 'b1', gigId: 'g1', ids: ['d1', 'd2'], date: '2027-01-05', time: '19:00' };
const link = { channel: 'link', name: 'Sam', deputy_id: 'd2' };

beforeEach(() => {
  mocks.invite.mockReset().mockResolvedValue({ data: [{ channel: 'app', deputy_id: 'd1' }, link], error: null });
  mocks.tell.mockReset();
});

describe('subs ticked on a rehearsal saved offline', () => {
  it('asks them once and offers the message for who has no account', async () => {
    const failed = await replayEventExtras('r1', { subs } as never);
    expect(failed).toEqual([]);
    expect(mocks.invite).toHaveBeenCalledTimes(1);
    expect(mocks.invite).toHaveBeenCalledWith('r1', ['d1', 'd2']);
    expect(mocks.tell).toHaveBeenCalledWith({ what: 'invite', bandId: 'b1', gigId: 'g1', whenLabel: '2027-01-05', subs: [link] });
  });

  it('keeps them queued when asking fails, and names them if it is given up', async () => {
    mocks.invite.mockResolvedValue({ data: [], error: new Error('no') });
    const failed = await replayEventExtras('r1', { subs } as never);
    expect([...failed]).toEqual(['subs']);
    expect(remainingExtras({ subs } as never, failed)).toEqual({ subs });
    const t = (k: string) => k;
    const line = refusedEventChange({ mutation: { id: 'm', type: 'update_event', payload: { eventId: 'r1', updates: {}, extras: { subs } } } } as never, t, () => 'Rehearsal');
    expect(line.fields).toEqual(['subs not asked']);
  });
});
