/** Offline with no kept copy: unknown is not zero, and never "all good". */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

vi.mock('@/lib/BandContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/BandContext')>()),
  useBand: () => ({ isAdmin: true, selectedBand: { id: 'b1', name: 'Velvet Static' }, bands: [] }),
  useOptionalBand: () => ({ isAdmin: true, selectedBand: { id: 'b1', name: 'Velvet Static' } }),
}));
vi.mock('@/app/components/duo', async (orig) => ({
  ...(await orig<typeof import('@/app/components/duo')>()),
  BandDeskMode: () => null,
}));
vi.mock('@/lib/AuthContext', () => {
  const auth = () => ({ isAuthenticated: true, user: { id: 'u1' } });
  return { useAuth: auth, useOptionalAuth: auth };
});
const payouts = { due: [] as never[] | null, awaiting: [], failed: false };
vi.mock('@/app/hooks/usePayoutsDue', () => ({ usePayoutsStatus: () => payouts }));

import { HomeView } from '../HomeView';
import { PastEventsView } from '../PastEventsView';
import { YourTurnList } from '@/app/components/home/YourTurnList';
import { NotificationDetailModal } from '@/app/components/notifications/NotificationDetailModal';
import { ConfirmedExpanded } from '@/app/components/dashboard/expanded/ConfirmedExpanded';
import { PendingExpanded } from '@/app/components/dashboard/expanded/PendingExpanded';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  payouts.due = [];
  payouts.failed = false;
});

const any = (C: unknown) => C as React.FC<Record<string, unknown>>;
const retryButton = () => screen.getByRole('button', { name: /Try again/ });

describe('Your turn', () => {
  const Turn = any(YourTurnList);
  it('not read: says so with Try again, not "all caught up"', () => {
    const retry = vi.fn();
    render(<Turn items={[]} isAdmin handlers={{}} unread onRetry={retry} />);
    expect(screen.queryByText('You’re all caught up')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('Couldn’t check what’s waiting for you.');
    fireEvent.click(retryButton());
    expect(retry).toHaveBeenCalled();
  });

  it('what was read still shows, with the note', () => {
    const item = { kind: 'quote', id: 'q1', quoteId: 'q1', days: 9, client: 'Ana', title: 'Wedding' };
    render(<Turn items={[item]} isAdmin handlers={{}} unread onRetry={() => {}} />);
    expect(screen.getByText('Quote: no reply')).not.toBeNull();
    expect(screen.getByRole('alert')).not.toBeNull();
  });

  it('read, and nothing: all caught up', () => {
    render(<Turn items={[]} isAdmin handlers={{}} />);
    expect(screen.getByText('You’re all caught up')).not.toBeNull();
  });
});

const home = (extra: Record<string, unknown> = {}) => {
  const View = any(HomeView);
  return render(
    <View selectedBand={{ id: 'b1', name: 'Velvet Static' }} expandedCard={null} setExpandedCard={() => {}} upcomingRehearsals={[]} currentRehearsal={null}
      onRehearsalClick={() => {}} isHidden={false} currentUserId="u1" eventMembersMap={{}} isAdmin dashboardData={{ upcomingEvents: [], recentQuotes: [] }} {...extra} />,
  ).container;
};
/** One of Home's numbers, by its accessible name ("Label: value"). */
const metric = (label: string) => document.querySelector(`[data-testid="home-numbers"] [aria-label^="${label}:"]`)!.getAttribute('aria-label')!.slice(label.length + 2).split(' ')[0];

describe('Home', () => {
  it('numbers that were not read show —, not 0', () => {
    home({ unread: { dates: true, revenue: true, quotes: true } });
    for (const label of ['Confirmed gigs', 'Upcoming rehearsals', 'Active quotes']) expect(metric(label)).toBe('—');
    expect(metric(`Booked ${new Date().getFullYear()}`)).toBe('—');
  });

  it('read, and nothing: 0', () => {
    home();
    expect(metric('Confirmed gigs')).toBe('0');
    expect(screen.getByText('You’re all caught up')).not.toBeNull();
  });

  it('payouts not read: Your turn says so, and Try again asks again', () => {
    payouts.due = null;
    payouts.failed = true;
    const retry = vi.fn();
    const container = home({ onRetryUnread: retry });
    expect(container.textContent).not.toContain('You’re all caught up');
    fireEvent.click(retryButton());
    expect(retry).toHaveBeenCalled();
  });
});

describe('Inbox', () => {
  const Inbox = any(NotificationDetailModal);
  it('not read: couldn’t load, not "No notifications yet"', () => {
    const retry = vi.fn();
    render(<Inbox isOpen onClose={() => {}} notification={null} notifications={[]} loadFailed onRetry={retry} />);
    expect(screen.queryByText('No notifications yet')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('Couldn’t load your notifications');
    fireEvent.click(retryButton());
    expect(retry).toHaveBeenCalled();
  });

  it('read, and none: said', () => {
    render(<Inbox isOpen onClose={() => {}} notification={null} notifications={[]} />);
    expect(screen.getByText('No notifications yet')).not.toBeNull();
  });
});

describe.each([
  ['Confirmed gigs', ConfirmedExpanded, 'No upcoming gigs', 'Couldn’t load your gigs'],
  ['Pending events', PendingExpanded, 'No pending events', 'Couldn’t load your dates'],
])('%s', (_name, Card, empty, failed) => {
  const View = any(Card);
  const props = { bandId: 'b1', onClose: () => {}, events: [], eventFilter: 'All', setEventFilter: () => {} };
  it('not read: couldn’t load, not an empty list', () => {
    const retry = vi.fn();
    render(<View {...props} loadFailed onRetry={retry} />);
    expect(screen.queryByText(empty)).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain(failed);
    fireEvent.click(retryButton());
    expect(retry).toHaveBeenCalled();
  });
  it('read, and none: said', () => {
    render(<View {...props} />);
    expect(screen.getByText(empty)).not.toBeNull();
  });
});

describe('Past events', () => {
  const Past = any(PastEventsView);
  const props = { onClose: () => {}, allEvents: [], onEventClick: () => {} };
  it('not read: couldn’t load, not "No past events found"', () => {
    const retry = vi.fn();
    render(<Past {...props} loadFailed onRetry={retry} />);
    expect(screen.queryByText('No past events found')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('Couldn’t load your dates');
    fireEvent.click(retryButton());
    expect(retry).toHaveBeenCalled();
  });
  it('a kept copy shows, without the message', () => {
    const past = { id: 1, eventId: 'e1', date: '2020-01-10', title: 'Old gig', status: 'CONFIRMED' };
    render(<Past {...props} allEvents={[past]} loadFailed />);
    expect(screen.getByText('Old gig')).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('read, and none: said', () => {
    render(<Past {...props} />);
    expect(screen.getByText('No past events found')).not.toBeNull();
  });
});
