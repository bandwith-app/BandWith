// Audit of #760, M2: the poll says it is for a rehearsal that repeats, and what a vote counts for.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: { from: () => ({ select: () => ({ in: async () => ({ data: [] }) }) }) } }));

import { PollDetails } from '../PollDetails';
import type { PollCarry } from '@/lib/services/rehearsalPolls';

const show = (carry: PollCarry | null) => render(<PollDetails poll={{ location: null, room_cost: null, room_cost_share: null, focus_song_ids: [], total_members_count: 4, carry }} />);
const YEAR = new Date().getFullYear();

describe('PollDetails: the repeat', () => {
  it('every week until a date, and votes are for the first date', () => {
    show({ recurrence: 'weekly', seriesEnd: { mode: 'on', until: `${YEAR}-03-16` } });
    expect(screen.getByText('Repeats every week until Mar 16')).toBeTruthy();
    expect(screen.getByText(/^Votes are for the first date only/)).toBeTruthy();
  });
  it('another year is said', () => {
    show({ recurrence: 'biweekly', seriesEnd: { mode: 'on', until: `${YEAR + 1}-03-16` } });
    expect(screen.getByText(`Repeats every 2 weeks until Mar 16, ${YEAR + 1}`)).toBeTruthy();
  });
  it('a number of times, or no end', () => {
    const { unmount } = show({ recurrence: 'weekly', seriesEnd: { mode: 'after', times: 4 } });
    expect(screen.getByText('Repeats every week, 4 times in all')).toBeTruthy();
    unmount();
    show({ recurrence: 'monthly', seriesEnd: { mode: 'never' } });
    expect(screen.getByText('Repeats every month')).toBeTruthy();
  });
  it('one rehearsal: nothing', () => {
    const { container } = show({ tasks: [{ title: 'Book the room' }] });
    expect(container.innerHTML).toBe('');
  });
});
