import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, within, fireEvent } from '@testing-library/react';

/**
 * Case 90 (Dec 20 feedback): a musician in two bands reads on Home which band asks to keep a
 * date free. The row said only "Possible gig · Fri, Dec 4 · Pier Hall"; the band's name came
 * only after tapping Answer.
 */
vi.mock('@/lib/spotlight', async (real) => ({ ...(await real<object>()), askSpot: vi.fn() }));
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
  onOpenEvent: vi.fn(), onOpenHold: vi.fn(), onPay: vi.fn(), onVote: vi.fn(), onBuildPoll: vi.fn(), onPractise: vi.fn(),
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

describe('to-dos given to me (owner, Dec 22)', () => {
  const event = { id: 'e1', title: 'Rooftop Session', date: '2027-01-15', type: 'gig' as const };
  const todo = (count: number, due: string | null = null, late: string | null = null): TurnItem => ({ kind: 'todo', id: 'todo-e1', event, count, first: { id: 't7', title: 'Bring the PA', due }, late, sortKey: 'a' });

  it('a date is never broken between the month and the day', () => {
    render(<YourTurnList items={[todo(1, '2027-01-10')]} isAdmin={false} handlers={handlers()} />);
    expect(screen.getByTestId('your-turn').textContent).toContain('Jan\u00a010');
  });

  it('several on one gig: one row that counts them and opens the first, lit', () => {
    const h = handlers();
    render(<YourTurnList items={[todo(3)]} isAdmin={false} handlers={h} />);
    const list = within(screen.getByTestId('your-turn'));
    expect(list.getByText('3 to-dos')).toBeTruthy();
    expect(list.getByText('Rooftop Session')).toBeTruthy();
    expect(list.getByRole('img', { name: 'Friday, January 15' })).toBeTruthy();
    // Two gigs with three each are told apart by ear too.
    fireEvent.click(list.getByRole('button', { name: /^Open: 3 to-dos, Rooftop Session/ }));
    expect(h.onOpenEvent).toHaveBeenCalledWith('e1', '2027-01-15');
    expect(askSpot).toHaveBeenLastCalledWith({ kind: 'todo', id: 't7' }, { scope: 'e1' });
  });

  it('several, one of them late: says since when', () => {
    render(<YourTurnList items={[todo(2, null, '2020-01-10')]} isAdmin={false} handlers={handlers()} />);
    expect(screen.getByTestId('your-turn').textContent).toMatch(/Rooftop Session · Was due Jan\u00a010/);
  });

  it('one: its own words, and when it is due', () => {
    render(<YourTurnList items={[todo(1, '2027-01-12')]} isAdmin={false} handlers={handlers()} />);
    const list = within(screen.getByTestId('your-turn'));
    expect(list.getByText('Bring the PA')).toBeTruthy();
    expect(list.getByText('To-do')).toBeTruthy();
    // On as many lines as it needs: its end is the date.
    expect(screen.getByTestId('your-turn').textContent).toMatch(/Rooftop Session · Due Jan\s12/);
    expect(screen.getByTestId('your-turn').querySelector('.truncate')).toBeNull();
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

describe('2.0: another band asks on this Home', () => {
  it('its name is on the row of the invitation and of the poll', () => {
    const items = [
      { kind: 'rsvp', id: 'r', event: { id: 'e1', title: 'Loft Party', date: '2026-12-05', type: 'gig' }, bandName: 'Night Owls', sortKey: 'a' },
      { kind: 'vote', id: 'v', pollId: 'p1', title: 'December rehearsal', voted: 1, invited: 4, closesAt: null, bandName: 'Night Owls', sortKey: 'b' },
    ] as TurnItem[];
    render(<YourTurnList items={items} isAdmin={false} handlers={handlers()} />);
    expect(screen.getByText('Are you in? · Night Owls')).toBeTruthy();
    expect(screen.getByText('Rehearsal poll · Night Owls')).toBeTruthy();
  });
});

describe('somebody can\'t make a gig (journeys, Dec 26)', () => {
  const event = { id: 'e1', title: 'Harborview Dinner', date: '2027-01-23', type: 'gig' as const };
  const gian = { userId: 'u2', name: 'Gian Ferro', me: false };
  const show = (people: { userId: string; name: string; me: boolean }[], asked?: { name: string; maybe: boolean }[], unasked?: number) => {
    const h = handlers();
    render(<YourTurnList items={[{ kind: 'out', id: 'out-e1', event, people, asked, unasked, sortKey: 'a' }]} isAdmin handlers={h} />);
    return h;
  };

  it('a sub was asked: who is waited for, and nothing says to find one again (walk B6)', () => {
    const h = show([gian], [{ name: 'Luca T.', maybe: false }], 0);
    const text = () => screen.getByTestId('your-turn').textContent;
    expect(text()).toContain("Gian can't make it");
    expect(text()).toContain('Asked Luca, no answer yet');
    expect(screen.queryByRole('button', { name: /^Find a sub/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Open: Harborview Dinner/ }));
    expect(askSpot).toHaveBeenLastCalledWith({ kind: 'lineup', id: 'u2', parts: ['find-sub'] }, { scope: 'e1' });
    cleanup();
    show([gian], [{ name: 'Luca T.', maybe: true }], 0);
    expect(text()).toContain('Luca will confirm later');
    cleanup();
    show([gian], [{ name: 'Luca T.', maybe: false }, { name: 'Noa B.', maybe: true }], 0);
    expect(text()).toContain('2 subs asked, no yes yet');
    cleanup();
    // Another place with nobody asked: still to find.
    show([gian, { userId: 'u3', name: 'Marta Cole', me: false }], [{ name: 'Luca T.', maybe: false }], 1);
    expect(text()).toContain('Asked Luca, no answer yet');
    expect(screen.getByRole('button', { name: /^Find a sub/ })).toBeTruthy();
  });

  it('says who, and Find a sub opens the lineup on their place', () => {
    const h = show([gian]);
    expect(screen.getByTestId('your-turn').textContent).toContain("Gian can't make it");
    fireEvent.click(screen.getByRole('button', { name: /^Find a sub: Harborview Dinner/ }));
    expect(h.onOpenEvent).toHaveBeenCalledWith('e1', '2027-01-23');
    expect(askSpot).toHaveBeenLastCalledWith({ kind: 'lineup', id: 'u2', parts: ['find-sub'] }, { scope: 'e1' });
  });

  it('two of them are counted; it can be me', () => {
    show([gian, { userId: 'u3', name: 'Marta Cole', me: false }]);
    expect(screen.getByTestId('your-turn').textContent).toContain("2 can't make it");
    cleanup();
    show([{ userId: 'me', name: 'Toni', me: true }]);
    expect(screen.getByTestId('your-turn').textContent).toContain("You can't make it");
  });
});

describe('second walk H1: who can’t make it after leaving the band', () => {
  it('is named, with why', () => {
    const out: TurnItem = { kind: 'out', id: 'o1', event: { id: 'e1', title: 'Rooftop Session', date: '2027-01-15', type: 'gig' }, people: [{ userId: 'u-marta', name: 'Marta C.', me: false, left: true }], sortKey: 'a' };
    render(<YourTurnList items={[out]} isAdmin handlers={handlers()} />);
    expect(screen.getByTestId('your-turn').textContent).toContain('Marta is no longer in the band');
  });
});
