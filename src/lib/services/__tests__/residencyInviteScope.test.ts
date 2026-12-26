import { describe, it, expect, vi, beforeEach } from 'vitest';

// Codex delta 12-17 H10: an invite's answer names the nights it covers, and
// goes to 263's bw_answer_gig_series_invite, which changes only those nights.
// (250's whole-series answer confirmed every other waiting night of the series.)
const db = vi.hoisted(() => ({ rpc: vi.fn(), markRead: vi.fn(), nights: null as unknown[] | null }));
vi.mock('@/lib/supabase', () => {
  // My rows on the residency's nights; null: they can't be read.
  const q = { select: () => q, eq: () => q, gte: () => Promise.resolve({ data: db.nights, error: db.nights ? null : { message: 'no' } }) };
  return { supabase: { rpc: (...a: unknown[]) => db.rpc(...a), from: () => q } };
});
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'u1' }));
vi.mock('@/lib/services/notifications', () => ({ markAsRead: (...a: unknown[]) => db.markRead(...a) }));

import { respondToOwnResidencyInvite, InviteResponseError } from '../inviteResponse';

beforeEach(() => { db.nights = null; db.rpc.mockReset(); db.markRead.mockReset(); db.markRead.mockResolvedValue({ error: null }); });

describe("a residency invite's answer covers the invite's nights only", () => {
  it('declining "2 more nights" sends those 2 nights as the scope and as out', async () => {
    db.rpc.mockResolvedValue({ data: { nights: 2, in: 0, out: 2 }, error: null });
    await respondToOwnResidencyInvite('s1', ['n7', 'n8'], ['n7', 'n8'], '2026-12-17');
    expect(db.rpc).toHaveBeenCalledTimes(1);
    expect(db.rpc).toHaveBeenCalledWith('bw_answer_gig_series_invite', {
      p_series_id: 's1',
      p_event_ids: ['n7', 'n8'],
      p_cant: ['n7', 'n8'],
      p_today: '2026-12-17',
    });
  });

  // Codex re-review 12-17 (#701 rev 2): the invite's nights were cancelled
  // before the answer: 263 refuses it, and the sheet says why.
  it('an invite with no nights left says so instead of a false success', async () => {
    db.rpc.mockResolvedValue({ data: null, error: { message: 'residency_invite_gone' } });
    await expect(respondToOwnResidencyInvite('s1', ['n9'], ['n9'], '2026-12-17')).rejects.toThrow(
      'This invite has no nights left to answer: they were canceled or changed.',
    );
  });

  it('a refused answer throws, so the sheet says nothing was saved', async () => {
    db.rpc.mockResolvedValue({ data: null, error: { message: 'residency_not_member' } });
    await expect(respondToOwnResidencyInvite('s1', ['n1'], [], '2026-12-17', 'notif-1')).rejects.toBeInstanceOf(InviteResponseError);
  });

  // Codex round 4 (#701): an invite with nothing left to answer is closed
  // (read), or the launch pop-up asks for it again forever.
  it('an invite with no nights left is marked read; any other refusal leaves it to answer', async () => {
    db.rpc.mockResolvedValue({ data: null, error: { message: 'residency_invite_gone' } });
    await expect(respondToOwnResidencyInvite('s1', ['n9'], [], '2026-12-17', 'notif-9')).rejects.toBeInstanceOf(InviteResponseError);
    expect(db.markRead).toHaveBeenCalledWith('notif-9');
    db.markRead.mockClear();
    db.rpc.mockResolvedValue({ data: null, error: { message: 'Failed to fetch' } });
    await expect(respondToOwnResidencyInvite('s1', ['n1'], [], '2026-12-17', 'notif-1')).rejects.toBeInstanceOf(InviteResponseError);
    expect(db.markRead).not.toHaveBeenCalled();
  });

  // Final total audit 12-18 #5: 263 confirms only nights still waiting. A Going for nights the
  // member had all declined changed nothing: said so, never a silent success.
  it('Going that confirms no night throws with the reason; a partial one returns the counts', async () => {
    db.rpc.mockResolvedValue({ data: { nights: 3, in: 0, out: 3 }, error: null });
    await expect(respondToOwnResidencyInvite('s1', ['n1', 'n2', 'n3'], [], '2026-12-17')).rejects.toThrow(
      'You said you can’t make these nights, so Going isn’t available here. Ask an admin to add you back.',
    );
    db.rpc.mockResolvedValue({ data: { nights: 3, in: 2, out: 1 }, error: null });
    await expect(respondToOwnResidencyInvite('s1', ['n1', 'n2', 'n3'], [], '2026-12-17')).resolves.toEqual({ nights: 3, in: 2, out: 1 });
  });
});

// Case 103 (Dec 20 feedback): the night shown goes with the answer (289); moved since, nothing is
// saved and the member is asked again. A database before 289 is answered as before.
describe('a residency answer for the night as it was shown', () => {
  it('sends the day shown; a moved night comes back as "the date changed"', async () => {
    db.rpc.mockResolvedValue({ data: { nights: 0, in: 0, out: 0, moved: [{ id: 'n1', date: '2027-01-16', was: '2027-01-15' }] }, error: null });
    await expect(respondToOwnResidencyInvite('s1', ['n1', 'n2'], [], '2026-12-17', 'notif-1', { n1: '2027-01-15' })).rejects.toThrow(
      'The date changed. Check it and answer again.',
    );
    expect(db.rpc).toHaveBeenCalledWith('bw_answer_gig_series_seen', {
      p_series_id: 's1', p_event_ids: ['n1', 'n2'], p_cant: [], p_today: '2026-12-17', p_seen: { n1: '2027-01-15' },
    });
    expect(db.markRead).not.toHaveBeenCalled();
  });

  it('the days as shown: saved', async () => {
    db.rpc.mockResolvedValue({ data: { nights: 2, in: 2, out: 0 }, error: null });
    await expect(respondToOwnResidencyInvite('s1', ['n1', 'n2'], [], '2026-12-17', undefined, { n1: '2027-01-16' })).resolves.toEqual({ nights: 2, in: 2, out: 0 });
  });

  it('no 289 on the database (PGRST202): answered as before', async () => {
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'no function' } });
    db.rpc.mockResolvedValueOnce({ data: { nights: 2, in: 2, out: 0 }, error: null });
    await expect(respondToOwnResidencyInvite('s1', ['n1', 'n2'], [], '2026-12-17', undefined, { n1: '2027-01-16' })).resolves.toEqual({ nights: 2, in: 2, out: 0 });
    expect(db.rpc).toHaveBeenLastCalledWith('bw_answer_gig_series_invite', { p_series_id: 's1', p_event_ids: ['n1', 'n2'], p_cant: [], p_today: '2026-12-17' });
  });
});

describe('answered, and the app closed before it heard so (Dec 26)', () => {
  const night = (event_id: string, status: string, over = {}) => ({ event_id, status, events: { event_date: '2027-01-08', status: 'confirmed', ...over } });

  it('the same answer again: nothing is sent, so the admins are not told twice', async () => {
    db.nights = [night('n1', 'confirmed'), night('n2', 'declined'), night('n3', 'pending')];
    await expect(respondToOwnResidencyInvite('s1', ['n1', 'n2'], ['n2'], '2026-12-26')).resolves.toEqual({ nights: 2, in: 1, out: 1 });
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['one still to answer', [night('n1', 'confirmed'), night('n2', 'pending')], ['n2'], undefined],
    ['another answer', [night('n1', 'confirmed'), night('n2', 'confirmed')], ['n2'], undefined],
    ['a night on another day since', [night('n1', 'confirmed'), night('n2', 'declined')], ['n2'], { n1: '2027-01-07' }],
    ['Going on nights all declined before', [night('n1', 'declined'), night('n2', 'declined')], [], undefined],
    ['none left', [night('n1', 'confirmed', { status: 'cancelled' })], ['n2'], undefined],
  ])('%s: it goes to the server', async (_what, nights, cant, seen) => {
    db.nights = nights;
    db.rpc.mockResolvedValue({ data: { nights: 2, in: 1, out: 1 }, error: null });
    await respondToOwnResidencyInvite('s1', ['n1', 'n2'], cant, '2026-12-26', undefined, seen);
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });
});
