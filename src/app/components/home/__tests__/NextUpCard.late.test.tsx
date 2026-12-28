import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { NextUpCard } from '../NextUpCard';

afterEach(cleanup);

// Walk 7, F1: at 12:50 the card of a gig that ended at 12:30 keeps Live, and says nothing false.
describe('a gig running late on Home', () => {
  it('says Yesterday, not Today or Until, and keeps Live', () => {
    const event = { eventId: 'e1', title: 'Hudson Valley Wedding', date: '2099-03-01', event_type: 'gig', start_time: '20:30', end_time: '00:30' };
    render(<NextUpCard event={event as never} isAdmin={false} isToday late onOpen={vi.fn()} onLive={vi.fn()} />);
    expect(screen.getByText('Yesterday')).toBeTruthy();
    expect(screen.queryByText('Today')).toBeNull();
    expect(screen.queryByText(/^Until/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Live' })).toBeTruthy();
  });
});
