import { describe, expect, it, vi } from 'vitest';

// Codex 12-17 (#705, M8): the demo answered every join-request decision with
// nothing, so it never showed an ended or expired request, and an approved
// one stayed pending. It now answers like bw_decide_join_request (256).
vi.mock('@/lib/supabase', async () => {
  const { createDemoClient } = await import('@/lib/demo/demoClient');
  return { supabase: createDemoClient() };
});

import { supabase } from '@/lib/supabase';
import { askedToJoin, decideJoinRequest } from '@/lib/services/invitations';

const db = supabase as any;

const request = async (id: string, opts: { expires_at?: string | null; invitation?: 'pending' | 'accepted' | null } = {}) => {
  const { data: bands } = await db.from('bands').select('id');
  const band_id = (bands as any[])[0].id;
  if (opts.invitation !== null) {
    await db.from('band_invitations').insert({
      id: `inv-${id}`, band_id, email: 'sam.ortiz@example.com', role: 'member', status: opts.invitation ?? 'pending', token: `t-${id}`, expires_at: null,
    });
  }
  await db.from('band_join_requests').insert({
    id, invitation_id: `inv-${id}`, band_id, user_id: 'requester-1', invited_email: 'sam.ortiz@example.com',
    accepted_email: 'sam@example.com', status: 'pending', expires_at: opts.expires_at ?? null, created_at: '2026-11-15T18:00:00Z',
  });
  return band_id as string;
};
const status = async (id: string) => ((await db.from('band_join_requests').select('status').eq('id', id)).data as any[])[0].status;

describe('demo: deciding a join request', () => {
  it('approving adds the member and closes the request; asking again answers its status', async () => {
    const band = await request('jr-ok');
    expect(await decideJoinRequest('jr-ok', true)).toBe('approved');
    expect(await status('jr-ok')).toBe('approved');
    const { data: members } = await db.from('band_members').select('user_id, role').eq('band_id', band);
    expect((members as any[]).some((m) => m.user_id === 'requester-1' && m.role === 'member')).toBe(true);
    expect(await decideJoinRequest('jr-ok', false)).toBe('approved');
  });

  it('declining closes the request', async () => {
    await request('jr-no');
    expect(await decideJoinRequest('jr-no', false)).toBe('declined');
    expect(await status('jr-no')).toBe('declined');
  });

  it('an expired request answers invite_expired; an ended invitation invite_not_found', async () => {
    await request('jr-old', { expires_at: '2020-01-01T00:00:00Z' });
    await expect(decideJoinRequest('jr-old', true)).rejects.toMatchObject({ code: 'invite_expired' });
    expect(await status('jr-old')).toBe('expired');
    await request('jr-gone', { invitation: 'accepted' });
    await expect(decideJoinRequest('jr-gone', true)).rejects.toMatchObject({ code: 'invite_not_found' });
    expect(await status('jr-gone')).toBe('cancelled');
  });
});

// Third walk P3: the same link again after "Request sent" reads one's own request, and nobody else's.
describe('my own request on an invite', () => {
  it('waits, until it is decided or over', async () => {
    await request('jr-mine');
    expect(await askedToJoin('inv-jr-mine', 'requester-1')).toBe(true);
    expect(await askedToJoin('inv-jr-mine', 'somebody-else')).toBe(false);
    await decideJoinRequest('jr-mine', false);
    expect(await askedToJoin('inv-jr-mine', 'requester-1')).toBe(false);
    await request('jr-late', { expires_at: '2020-01-01T00:00:00Z' });
    expect(await askedToJoin('inv-jr-late', 'requester-1')).toBe(false);
  });
});
