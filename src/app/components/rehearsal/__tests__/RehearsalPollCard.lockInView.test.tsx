/** The lock-in box opens low on the Calendar: it is brought into view above the tab bar. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RehearsalPollCard } from '../RehearsalPollCard';
import type { RehearsalPoll } from '@/lib/services/rehearsalPolls';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

afterEach(cleanup);

const poll: RehearsalPoll = {
  id: 'p1', band_id: 'b1', created_by: 'u1', creator_role: 'admin', title: 'Extra rehearsal', status: 'polling',
  created_at: '2026-11-20T10:00:00Z', updated_at: '2026-11-20T10:00:00Z', total_members_count: 3,
  options: [{ id: 'o1', poll_id: 'p1', proposed_date: '2099-12-08', start_time: '19:00:00', end_time: '22:00:00', created_at: '2026-11-20T10:00:00Z', vote_count: 2, has_voted: false }],
};

describe('lock in on the Calendar card', () => {
  it('scrolls the place and Confirm box into view, with room for the tab bar', () => {
    const shown: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) { shown.push(this); };
    render(<RehearsalPollCard poll={poll} currentUserId="u1" isAdmin defaultExpanded />);
    fireEvent.click(screen.getByRole('button', { name: 'Lock in' }));
    const box = shown[shown.length - 1];
    expect(box.textContent).toContain('Confirm rehearsal');
    expect(box.className).toContain('scroll-mb-');
  });
});
