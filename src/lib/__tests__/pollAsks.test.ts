/**
 * Owner, Dec 22: opened is not answered, so a poll's notification waits for
 * the answer. It must not wait for ever: a proposal published as a poll, a
 * poll voted from elsewhere, locked in, declined or expired asks nothing more.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RehearsalPoll } from '@/lib/services/rehearsalPolls';
import appSource from '@/app/AuthenticatedApp.tsx?raw';

const srv = vi.hoisted(() => ({ tables: {} as Record<string, { data: unknown; error: unknown }> }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const answer = () => Promise.resolve(srv.tables[table] ?? { data: [], error: null });
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'in', 'order', 'or', 'limit', 'neq', 'is', 'not']) q[m] = () => q;
    q.single = q.maybeSingle = answer;
    q.then = (ok: (v: unknown) => unknown) => answer().then(ok);
    return q;
  };
  return { supabase: { from, rpc: async () => ({ data: null, error: null }) }, getSafeUser: async () => ({ data: { user: { id: 'me' } } }), isDemoMode: false };
});

import { pollPrompt, pollStillAsks, settledPollNoticeIds } from '../pollAsks';

afterEach(() => { srv.tables = {}; });

const poll = (over: Partial<RehearsalPoll> = {}) =>
  ({ id: 'p1', status: 'polling', invited_user_ids: null, options: [{ id: 'o1', has_voted: false }], ...over }) as RehearsalPoll;

describe('pollStillAsks', () => {
  it.each([
    ['a poll I did not vote on', 'rehearsal_poll', poll(), true],
    ['voted', 'rehearsal_poll', poll({ options: [{ id: 'o1', has_voted: true }] as never }), false],
    ['"None work"', 'rehearsal_poll', poll({ declined_all: true }), false],
    ['locked in', 'rehearsal_poll', poll({ status: 'confirmed' }), false],
    ['voting closed', 'rehearsal_poll', poll({ vote_deadline: '2020-01-01T23:00:00Z' }), false],
    ["voting closed by this phone's own sums, the server's deadline not read", 'rehearsal_poll', poll({ vote_by: '2020-01-01' }), true],
    ['not one of the invited', 'rehearsal_poll', poll({ invited_user_ids: ['someone'] }), false],
    ['a proposal', 'rehearsal_proposal', poll({ status: 'proposed' }), true],
    ['a proposal published as a poll', 'rehearsal_proposal', poll(), false],
    ['declined, expired or deleted', 'rehearsal_proposal', null, false],
  ])('%s', (_name, type, p, asks) => expect(pollStillAsks(type, p, 'me')).toBe(asks));

  it('published: the proposal is settled, the vote asked for in the same poll is not', () => {
    const rows = [
      { id: 'n1', type: 'rehearsal_proposal', read: false, data: { poll_id: 'p1' } },
      { id: 'n2', type: 'rehearsal_poll', read: false, data: { poll_id: 'p1' } },
      { id: 'n3', type: 'rehearsal_proposal', read: false, data: { poll_id: 'p2' } },
    ];
    expect(settledPollNoticeIds(rows, 'p1', poll(), 'me')).toEqual(['n1']);
  });
});

describe('pollPrompt, before the pop-up at the start', () => {
  const found = { data: { id: 'p1', band_id: 'b1' }, error: null };
  const me = { data: { role: 'member' }, error: null };
  const down = { data: null, error: new Error('Failed to fetch') };

  it('no such poll: settled', async () => {
    srv.tables = { rehearsal_polls: { data: null, error: { code: 'PGRST116', message: 'no rows' } } };
    expect(await pollPrompt('rehearsal_poll', 'p1', 'me')).toBe('settled');
  });

  it.each([
    ['the poll', { rehearsal_polls: down }],
    ['my role in its band', { rehearsal_polls: found, band_members: down }],
    ['its dates', { rehearsal_polls: { data: [{ id: 'p1', band_id: 'b1', status: 'polling' }], error: null }, band_members: me, rehearsal_poll_options: down }],
  ])('%s could not be read: it still asks', async (_name, tables) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    srv.tables = tables;
    expect(await pollPrompt('rehearsal_poll', 'p1', 'me')).toBe('ask');
  });
});

describe('the app', () => {
  it('both vote sheets, the rows of Home and Inbox, and a published proposal settle the notice; the answer sheet of an invite counts as opened', () => {
    expect(appSource.match(/onPollRead=\{settlePollNotices\}/g)).toHaveLength(4);
    expect(appSource).toMatch(/settlePollNotices\(pollModalInitialProposal\.id, \{ \.\.\.pollModalInitialProposal, status: 'polling' \}\)/);
    expect(appSource).toMatch(/onOpenRSVP=\{\(notif, preset\) => \{\s*closeNotification\(\);\s*markRowsOpened\(\[notif\.id\]\);/);
  });
});
