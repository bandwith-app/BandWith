import { describe, it, expect, vi, beforeEach } from 'vitest';

// Codex delta 12-17 H10: an invite's answer names the nights it covers, and
// goes to 263's bw_answer_gig_series_invite, which changes only those nights.
// (250's whole-series answer confirmed every other waiting night of the series.)
const db = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => db.rpc(...a) } }));

import { respondToOwnResidencyInvite, InviteResponseError } from '../inviteResponse';

beforeEach(() => db.rpc.mockReset());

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
      'This invite has no nights left to answer: they were cancelled or changed.',
    );
  });

  it('a refused answer throws, so the sheet says nothing was saved', async () => {
    db.rpc.mockResolvedValue({ data: null, error: { message: 'residency_not_member' } });
    await expect(respondToOwnResidencyInvite('s1', ['n1'], [], '2026-12-17')).rejects.toBeInstanceOf(InviteResponseError);
  });
});
