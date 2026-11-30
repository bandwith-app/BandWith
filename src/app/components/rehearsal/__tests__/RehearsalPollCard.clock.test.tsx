/**
 * Poll pads and rows (shot-poll-card, calendar side column): one clock per
 * language (U1.8). English reads "7 PM–10 PM", not "19:00–22:00".
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { RehearsalPollCard } from '../RehearsalPollCard';
import type { RehearsalPoll } from '@/lib/services/rehearsalPolls';
import { setLocalePref } from '@/lib/i18n';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

afterEach(cleanup);

const poll: RehearsalPoll = {
  id: 'p1',
  band_id: 'b1',
  created_by: 'u1',
  creator_role: 'admin',
  title: 'Extra rehearsal',
  status: 'polling',
  created_at: '2026-11-20T10:00:00Z',
  updated_at: '2026-11-20T10:00:00Z',
  total_members_count: 5,
  options: [
    { id: 'o1', poll_id: 'p1', proposed_date: '2099-12-08', start_time: '19:00:00', end_time: '22:00:00', created_at: '2026-11-20T10:00:00Z', vote_count: 2, has_voted: false },
    { id: 'o2', poll_id: 'p1', proposed_date: '2099-12-09', start_time: '15:00:00', end_time: '18:00:00', created_at: '2026-11-20T10:00:00Z', vote_count: 0, has_voted: false },
  ],
};

describe('poll card clock', () => {
  it('English: pads and rows on the 12-hour clock', () => {
    render(<RehearsalPollCard poll={poll} currentUserId="u2" isAdmin={false} defaultExpanded />);
    expect(screen.getAllByLabelText('7 PM–10 PM').length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain('3 PM');
    expect(document.body.textContent).not.toMatch(/\b(15|19):00\b/);
  });

  it('other languages keep the 24-hour clock', () => {
    void setLocalePref('it');
    try {
      render(<RehearsalPollCard poll={poll} currentUserId="u2" isAdmin={false} defaultExpanded />);
      expect(screen.getAllByLabelText('19:00–22:00').length).toBeGreaterThan(0);
    } finally {
      void setLocalePref('en');
    }
  });
});
