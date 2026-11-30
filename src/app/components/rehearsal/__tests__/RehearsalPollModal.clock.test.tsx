/** Poll builder (shot-poll-builder): slots on the language's clock. */
import React, { useSyncExternalStore } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, act } from '@testing-library/react';
import type { RehearsalPoll } from '@/lib/services/rehearsalPolls';

// The band roster as a store: refreshing it re-renders its readers at once.
const roster = (() => {
  let band = { id: 'b1', name: 'Band', members: [] as unknown[] };
  const subs = new Set<() => void>();
  return {
    get: () => band,
    subscribe: (fn: () => void) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    refresh: () => {
      band = { ...band, members: [] };
      subs.forEach((fn) => fn());
    },
  };
})();

vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({
    selectedBand: useSyncExternalStore(roster.subscribe, roster.get),
    refreshMembers: roster.refresh,
  }),
}));
vi.mock('@/lib/bandAvailability', async (orig) => ({
  ...(await orig<typeof import('@/lib/bandAvailability')>()),
  useBandFreeDays: () => null,
  useCandidateFreeCounts: () => new Map(),
}));
vi.mock('@/lib/services/rehearsalPolls', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/rehearsalPolls')>()),
  createOrPublishAdminPoll: vi.fn(),
}));

import { RehearsalPollModal } from '../RehearsalPollModal';

const proposal = {
  id: 'p1', band_id: 'b1', created_by: 'm1', creator_role: 'member', title: 'Extra rehearsal', status: 'proposed',
  created_at: '2026-11-20T10:00:00Z', updated_at: '2026-11-20T10:00:00Z',
  options: [{ id: 'o1', poll_id: 'p1', proposed_date: '2099-12-08', start_time: '20:00', end_time: '22:00', created_at: '2026-11-20T10:00:00Z' }],
} as RehearsalPoll;

/** One clock per language (U1.8): the builder's slots read "8 PM–10 PM" in English. */
describe('Poll builder clock', () => {
  it('English: the slots on the 12-hour clock', async () => {
    render(<RehearsalPollModal isOpen onClose={() => {}} bandId="b1" adminId="a1" initialProposal={proposal} />);
    await act(async () => {});
    expect(document.body.textContent).toMatch(/8 PM/);
    expect(document.body.textContent).not.toMatch(/\b20:00\b|\b22:00\b/);
  });
});
