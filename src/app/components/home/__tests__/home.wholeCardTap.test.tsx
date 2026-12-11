import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react';

/**
 * Owner, 11 Dec: Home's cards open on a tap anywhere on them, not only on
 * their button. Next up opens the event (Live and Directions keep theirs);
 * a Your turn row does what its button says.
 */
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/app/hooks/useGigReadiness', () => ({
  useGigReadiness: () => ({ done: 1, total: 5, next: null, items: [] }),
}));
vi.mock('@/app/components/ui/MapsLink', () => ({ openMaps: vi.fn() }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { NextUpCard } from '../NextUpCard';
import { YourTurnList, type YourTurnHandlers } from '../YourTurnList';
import { openMaps } from '@/app/components/ui/MapsLink';
import type { TurnItem } from '@/lib/yourTurn';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const gig = {
  eventId: 'e1',
  date: '2026-12-20',
  title: 'Harbor Lights',
  status: 'confirmed',
  event_type: 'gig',
  start_time: '21:00',
  venue_name: 'Pier 59',
  venue_city: 'Hoboken, NJ',
  venue_address: '1 River St',
};

describe('Next up: the whole card opens the event', () => {
  it('a tap on the card body (the place) opens it', () => {
    const onOpen = vi.fn();
    render(<NextUpCard event={gig} isAdmin={false} isToday={false} onOpen={onOpen} />);
    fireEvent.click(within(screen.getByTestId('next-up')).getByText('Hoboken, NJ'));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('Open opens it once; Directions and Live keep their own action', () => {
    const onOpen = vi.fn();
    const onLive = vi.fn();
    render(<NextUpCard event={gig} isAdmin={false} isToday onOpen={onOpen} onLive={onLive} />);
    const card = screen.getByTestId('next-up');
    fireEvent.click(within(card).getByRole('button', { name: 'Open' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    fireEvent.click(within(card).getByRole('button', { name: 'Directions' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Live' }));
    expect(openMaps).toHaveBeenCalledTimes(1);
    expect(onLive).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('the card is not a button holding buttons; its Open button is marked as the primary', () => {
    render(<NextUpCard event={gig} isAdmin={false} isToday={false} onOpen={vi.fn()} />);
    const card = screen.getByTestId('next-up');
    expect(card).toHaveAttribute('data-card-open');
    expect(card).not.toHaveAttribute('role', 'button');
    expect(within(card).getByRole('button', { name: 'Open' })).toHaveAttribute('data-card-primary');
  });
});

const handlers = (): YourTurnHandlers => ({
  onOpenEvent: vi.fn(),
  onOpenHold: vi.fn(),
  onPay: vi.fn(),
  onVote: vi.fn(),
  onBuildPoll: vi.fn(),
  onFollowUp: vi.fn(),
  onPractise: vi.fn(),
});

describe('Your turn: a tap anywhere on a row does what its button says', () => {
  it('rsvp row: a tap on the text opens the event, once', () => {
    const h = handlers();
    const items: TurnItem[] = [
      { kind: 'rsvp', id: 'r1', event: { id: 'e9', title: 'Brooklyn Bowl', date: '2026-12-20', type: 'gig' }, sortKey: 'a' } as TurnItem,
    ];
    render(<YourTurnList items={items} isAdmin={false} handlers={h} />);
    const row = screen.getByTestId('your-turn').querySelector('[data-turn="rsvp"]')!;
    fireEvent.click(within(row as HTMLElement).getByText('Are you in?'));
    expect(h.onOpenEvent).toHaveBeenCalledTimes(1);
    expect(h.onOpenEvent).toHaveBeenCalledWith('e9', '2026-12-20');
  });

  it('practise row: the button alone fires once, not twice', () => {
    const h = handlers();
    const items: TurnItem[] = [
      { kind: 'practise', id: 's1', songId: 'song1', title: 'So What', notes: 2, lastDate: '2026-11-21', sortKey: 'a' },
    ];
    render(<YourTurnList items={items} isAdmin={false} handlers={h} />);
    fireEvent.click(screen.getByRole('button', { name: /Open: To practice/ }));
    expect(h.onPractise).toHaveBeenCalledTimes(1);
  });
});
