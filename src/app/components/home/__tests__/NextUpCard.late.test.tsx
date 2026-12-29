import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { NextUpCard } from '../NextUpCard';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// Walk 10, H4: "Deine Gage $300" at twice the text, on a 320 phone, lay over its pill.
it('a pill grows with its words', () => {
  const event = { eventId: 'e1', title: 'Hudson Valley Wedding', date: '2099-03-01', event_type: 'gig', start_time: '20:30' };
  render(<NextUpCard event={event as never} isAdmin={false} isToday={false} myFee={300} onOpen={vi.fn()} onLive={vi.fn()} />);
  const pill = screen.getByText(/^Your fee/);
  expect(pill).toHaveClass('min-h-7', 'max-w-full');
  expect(pill.className).not.toMatch(/(^|\s)h-7|nowrap/);
});

// Walk 7, F1: at 12:50 the card of a gig that ended at 12:30 keeps Live, and says nothing false.
describe('a gig running late on Home', () => {
  it('says Yesterday once, not Today or Until, and keeps Live', () => {
    const event = { eventId: 'e1', title: 'Hudson Valley Wedding', date: '2099-03-01', event_type: 'gig', start_time: '20:30', end_time: '00:30' };
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2099, 2, 2, 0, 50));
    render(<NextUpCard event={event as never} isAdmin={false} isToday late onOpen={vi.fn()} onLive={vi.fn()} />);
    expect(screen.getAllByText('Yesterday')).toHaveLength(1);
    expect(screen.queryByText('Today')).toBeNull();
    expect(screen.queryByText(/^Until/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Live' })).toBeTruthy();
  });
});
