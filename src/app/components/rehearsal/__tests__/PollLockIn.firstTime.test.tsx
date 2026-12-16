/**
 * UX review Dec 15: Lock in started with a made-up place ("Band Practice
 * Space", the notification sheet even ignored the poll's own place), its
 * button spoke of an "event", and nothing said who gets the rehearsal.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { RehearsalPoll } from '@/lib/services/rehearsalPolls';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
const fetched = vi.hoisted(() => ({ poll: null as unknown }));
vi.mock('@/lib/services/rehearsalPolls', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/rehearsalPolls')>()),
  getRehearsalPoll: vi.fn(async () => ({ data: fetched.poll, error: null })),
}));

import { RehearsalPollCard } from '../RehearsalPollCard';
import { RehearsalPollVoteSheet } from '../RehearsalPollVoteSheet';

afterEach(cleanup);

const poll = (location: string | null): RehearsalPoll => ({
  id: 'p1',
  band_id: 'b1',
  created_by: 'admin',
  creator_role: 'admin',
  title: 'Extra rehearsal',
  status: 'polling',
  created_at: '2026-11-20T10:00:00Z',
  updated_at: '2026-11-20T10:00:00Z',
  total_members_count: 5,
  location,
  options: [
    { id: 'o1', poll_id: 'p1', proposed_date: '2099-12-08', start_time: '19:00:00', end_time: '22:00:00', created_at: '2026-11-20T10:00:00Z', vote_count: 2, has_voted: false },
  ],
} as RehearsalPoll);

const place = () => screen.getByLabelText('Rehearsal location') as HTMLInputElement;

describe('lock in on the poll card', () => {
  it('no place in the poll: the field starts empty, never a made-up one', () => {
    render(<RehearsalPollCard poll={poll(null)} currentUserId="admin" isAdmin defaultExpanded />);
    fireEvent.click(screen.getByRole('button', { name: 'Lock in' }));
    expect(place().value).toBe('');
    expect(screen.getByRole('button', { name: 'Confirm rehearsal' })).toBeTruthy();
    expect(screen.getByText('4 invited members get the rehearsal in their calendar.')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Band Practice Space|create event/i);
  });

  it("the poll's place starts in the field", () => {
    render(<RehearsalPollCard poll={poll('Blackbox Studios')} currentUserId="admin" isAdmin defaultExpanded />);
    fireEvent.click(screen.getByRole('button', { name: 'Lock in' }));
    expect(place().value).toBe('Blackbox Studios');
  });
});

describe('lock in in the notification sheet', () => {
  it('starts empty without a place, says who gets it', async () => {
    fetched.poll = poll(null);
    render(<RehearsalPollVoteSheet pollId="p1" currentUserId="admin" isAdmin onClose={() => {}} />);
    await act(async () => {});
    fireEvent.click(screen.getAllByRole('button', { name: 'Lock in' })[0]);
    expect(place().value).toBe('');
    expect(screen.getByRole('button', { name: 'Confirm rehearsal' })).toBeTruthy();
    expect(screen.getByText('4 invited members get the rehearsal in their calendar.')).toBeTruthy();
  });
});
