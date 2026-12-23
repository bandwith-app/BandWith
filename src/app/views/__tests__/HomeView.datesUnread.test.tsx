/** Home's right side: "no upcoming dates" is an answer only once the dates were read. */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

const role = { isAdmin: true };
vi.mock('@/lib/BandContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/BandContext')>()),
  useBand: () => ({ isAdmin: role.isAdmin, selectedBand: { id: 'b1', name: 'Velvet Static' }, bands: [] }),
  useOptionalBand: () => ({ isAdmin: role.isAdmin, selectedBand: { id: 'b1', name: 'Velvet Static' } }),
}));
vi.mock('@/app/components/duo', async (orig) => ({
  ...(await orig<typeof import('@/app/components/duo')>()),
  BandDeskMode: () => null,
}));
vi.mock('@/app/hooks/usePayoutsDue', () => ({ usePayoutsStatus: () => ({ due: [], awaiting: [] }) }));

import { HomeView } from '../HomeView';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(cleanup);

const show = (isAdmin: boolean, datesUnread?: 'waiting' | 'failed', onRetryLineups = () => {}) => {
  role.isAdmin = isAdmin;
  const host = document.createElement('div');
  document.body.replaceChildren(host);
  const props = {
    selectedBand: { id: 'b1', name: 'Velvet Static' }, expandedCard: null, setExpandedCard: () => {}, upcomingRehearsals: [], currentRehearsal: null,
    onRehearsalClick: () => {}, isHidden: false, currentUserId: 'u1', eventMembersMap: {}, onSelectEvent: () => {}, isAdmin,
    dashboardData: { upcomingEvents: [], recentQuotes: [] },
    day: { host, changes: { list: () => [], unread: false, onOpen: () => {}, onRetry: () => {} }, lineups: () => 'read', datesUnread, nameOf: (m: { name: string }) => m.name, onRetryLineups, onPersonalGig: () => {}, inView: true },
  };
  render(<HomeView {...(props as unknown as React.ComponentProps<typeof HomeView>)} />);
  return host;
};

describe.each([['an admin', true], ['a member', false]])('Home’s right side with no date to show, %s', (_who, isAdmin) => {
  it('still being read: loading, not "no dates"', () => {
    const host = show(isAdmin, 'waiting');
    expect(host.querySelector('[data-testid="next-up-empty"]')).toBeNull();
    expect(host.querySelector('[aria-label*="Loading"]')).not.toBeNull();
  });

  it('couldn’t be read (no signal, no copy): said, with Try again', () => {
    const retry = vi.fn();
    const host = show(isAdmin, 'failed', retry);
    expect(host.querySelector('[data-testid="next-up-empty"]')).toBeNull();
    expect(host.textContent).toContain('Couldn’t load your dates');
    fireEvent.click(screen.getAllByRole('button', { name: /Try again/ })[0]);
    expect(retry).toHaveBeenCalled();
  });

  it('read, and none: said', () => {
    expect(show(isAdmin).querySelector('[data-testid="next-up-empty"]')).not.toBeNull();
  });
});
