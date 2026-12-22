import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, within, fireEvent } from '@testing-library/react';

/**
 * Case 90 (Dec 20 feedback): a musician in two bands reads on Home which band asks to keep a
 * date free. The row said only "Possible gig · Fri, Dec 4 · Pier Hall"; the band's name came
 * only after tapping Answer.
 */
vi.mock('@/lib/spotlight', () => ({ askSpot: vi.fn() }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/app/hooks/useGigReadiness', () => ({ useGigReadiness: () => ({ done: 0, total: 0, next: null, items: [] }) }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { YourTurnList, type YourTurnHandlers } from '../YourTurnList';
import type { TurnItem } from '@/lib/yourTurn';
import { askSpot } from '@/lib/spotlight';

afterEach(cleanup);

const handlers = (): YourTurnHandlers => ({
  onOpenEvent: vi.fn(), onOpenHold: vi.fn(), onPay: vi.fn(), onVote: vi.fn(), onBuildPoll: vi.fn(), onFollowUp: vi.fn(), onPractise: vi.fn(),
});

describe('case 90: Home says which band asks for the date', () => {
  it('the "Possible gig" row names the band', () => {
    const hold: TurnItem = { kind: 'hold', id: 'h1', eventId: 'e2', date: '2026-12-04', place: 'Pier Hall', time: '', bandName: 'Hudson Horns', sortKey: 'a' };
    render(<YourTurnList items={[hold]} isAdmin={false} handlers={handlers()} />);
    const row = screen.getByTestId('your-turn').querySelector('[data-turn="hold"]') as HTMLElement;
    expect(row).toBeTruthy();
    expect(within(row).getByText('Possible gig · Hudson Horns')).toBeTruthy();
  });

  it('no band known: just "Possible gig"', () => {
    const hold: TurnItem = { kind: 'hold', id: 'h1', eventId: 'e2', date: '2026-12-04', place: 'Pier Hall', time: '', bandName: '', sortKey: 'a' };
    render(<YourTurnList items={[hold]} isAdmin={false} handlers={handlers()} />);
    const row = screen.getByTestId('your-turn').querySelector('[data-turn="hold"]') as HTMLElement;
    expect(within(row).getByText('Possible gig')).toBeTruthy();
  });
});

describe('Home opens the gig on the exact spot (owner, Dec 22)', () => {
  const event = { id: 'e1', title: 'Rooftop Session', date: '2027-01-15', type: 'gig' as const };
  it.each([
    [{ kind: 'rsvp', id: 'r1', event, sortKey: 'a' } as TurnItem, 'answer'],
    [{ kind: 'lineup', id: 'l1', event, pending: ['Marta'], sortKey: 'a' } as TurnItem, 'lineup'],
  ])('%#', (item, kind) => {
    const h = handlers();
    render(<YourTurnList items={[item]} isAdmin handlers={h} />);
    fireEvent.click(within(screen.getByTestId('your-turn')).getAllByRole('button')[0]);
    expect(h.onOpenEvent).toHaveBeenCalledWith('e1', '2027-01-15');
    expect(askSpot).toHaveBeenCalledWith({ kind }, { scope: 'e1' });
  });
});
