import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react';

/**
 * Part U · Home A rev 2: Your turn (one row, one 44 px action, the first one
 * filled, "n more" on the phone), the Next up card in the event's colour (Live first on the
 * day, member sees fee + call time, never the line-up), the empty states and
 * the small mono section labels.
 */
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
const readiness = vi.hoisted(() => ({ value: { done: 1, total: 5, next: null, skipped: [] as unknown[], items: [] as { key: string; done: boolean; count: { done: number; total: number } }[] } }));
vi.mock('@/app/hooks/useGigReadiness', () => ({
  useGigReadiness: () => readiness.value,
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { YourTurnList, type YourTurnHandlers } from '../YourTurnList';
import { NextUpCard, NextUpEmpty } from '../NextUpCard';
import { HomeLabel } from '../HomeLabel';
import type { TurnItem } from '@/lib/yourTurn';

afterEach(cleanup);

const handlers = (): YourTurnHandlers => ({
  onOpenEvent: vi.fn(),
  onOpenHold: vi.fn(),
  onPay: vi.fn(),
  onVote: vi.fn(),
  onBuildPoll: vi.fn(),
  onPractise: vi.fn(),
  onOpenQuote: vi.fn(),
});

const items: TurnItem[] = [
  { kind: 'payout', id: 'p1', eventId: 'e1', title: 'Fall Fest', date: '2026-11-20', total: 1800, people: 4, sortKey: 'a' },
  { kind: 'vote', id: 'v1', pollId: 'poll1', title: 'Horns', voted: 2, invited: 5, closesAt: null, sortKey: 'b' },
  { kind: 'hold', id: 'h1', eventId: 'e2', date: '2026-11-30', place: 'Blue Note', time: '22:00', bandName: 'B', sortKey: 'c' },
  { kind: 'proposal', id: 'pr1', pollId: 'poll2', title: 'Tighten the horns', sortKey: 'd' },
  { kind: 'quote', id: 'q1', quoteId: 'quote1', turn: { group: 'waiting', state: 'opened', step: 'remind' }, title: 'Wedding', client: 'Sarah & Ben', date: '2027-06-05', sentAt: '2026-11-24T10:00:00Z', owed: null, sortKey: 'e' },
  { kind: 'practise', id: 's1', songId: 'song1', title: 'So What', notes: 2, lastDate: '2026-11-21', sortKey: 'f' },
];

describe('Your turn', () => {
  it('one row per item, one named 44 px action each; the first action is the filled one', () => {
    const h = handlers();
    render(<YourTurnList items={items} isAdmin handlers={h} />);
    const list = screen.getByTestId('your-turn');
    expect(within(list).getByRole('heading', { name: 'Your turn · 6' })).toBeTruthy();
    const pay = within(list).getByRole('button', { name: /^Mark as sent: .*, Payouts due$/ });
    expect(pay.className).toMatch(/min-h-11/);
    expect(pay.className).toMatch(/bg-accent/);
    const vote = within(list).getByRole('button', { name: 'Vote: Horns, Rehearsal poll' });
    expect(vote.className).not.toMatch(/bg-accent/);

    fireEvent.click(pay);
    expect(h.onPay).toHaveBeenCalledWith('e1', '2026-11-20');
    fireEvent.click(vote);
    expect(h.onVote).toHaveBeenCalledWith('poll1');
    fireEvent.click(within(list).getByRole('button', { name: /^Answer: .*, Possible gig · B$/ }));
    expect(h.onOpenHold).toHaveBeenCalledWith('e2');
    fireEvent.click(within(list).getByRole('button', { name: /^Build poll: .*, Rehearsal proposal$/ }));
    expect(h.onBuildPoll).toHaveBeenCalledWith('poll2');
    fireEvent.click(within(list).getByRole('button', { name: /^Remind: .*, Opened, no answer yet$/ }));
    expect(h.onOpenQuote).toHaveBeenCalledWith('quote1', expect.objectContaining({ step: expect.any(String) }));
    fireEvent.click(within(list).getByRole('button', { name: 'Open: So What, To practice' }));
    expect(h.onPractise).toHaveBeenCalledWith('song1', 'So What');
  });

  // The Duo's Band desk shows this list too (A-2): with two polls open, the row says which one.
  it('a poll row names the poll, then the votes', () => {
    render(<YourTurnList items={[items[1]]} isAdmin handlers={handlers()} />);
    const row = screen.getByTestId('your-turn').querySelector('[data-turn="vote"]')!;
    expect(row.querySelector('[data-part="kind"]')!.textContent).toBe('Rehearsal poll');
    expect(row.querySelector('[data-part="title"]')!.textContent).toBe('Horns');
    expect(row.textContent).toContain('2 of 5 voted');
  });

  it('admin: a poll to lock in says so and opens the poll', () => {
    const h = handlers();
    render(<YourTurnList items={[{ kind: 'lock', id: 'l1', pollId: 'poll9', title: 'Horns', voted: 3, invited: 5, sortKey: 'b' }]} isAdmin handlers={h} />);
    const lock = screen.getByRole('button', { name: 'Lock in: Horns, Lock in a rehearsal date' });
    expect(screen.getByTestId('your-turn').textContent).toContain('3 of 5 voted');
    fireEvent.click(lock);
    expect(h.onVote).toHaveBeenCalledWith('poll9');
  });

  it('a member is told what they are owed, not "Payouts due"', () => {
    render(<YourTurnList items={[items[0]]} isAdmin={false} handlers={handlers()} />);
    expect(screen.queryByText('Payouts due')).toBeNull();
    expect(screen.getByText(/You're owed/)).toBeTruthy();
  });

  it('the phone shows the first rows and "n more" for the rest', () => {
    render(<YourTurnList items={items} isAdmin handlers={handlers()} limit={5} />);
    const list = screen.getByTestId('your-turn');
    expect(list.querySelectorAll('[data-turn]').length).toBe(5);
    fireEvent.click(within(list).getByRole('button', { name: '1 more' }));
    expect(list.querySelectorAll('[data-turn]').length).toBe(6);
  });

  it('nothing waiting: "You’re all caught up"', () => {
    render(<YourTurnList items={[]} isAdmin handlers={handlers()} />);
    expect(screen.getByRole('heading', { name: 'You’re all caught up' })).toBeTruthy();
    expect(screen.getByText('Nothing needs you right now')).toBeTruthy();
  });
});

const gig = {
  eventId: 'g1',
  date: '2026-11-28',
  title: 'Harbor Lights',
  status: 'confirmed',
  event_type: 'gig',
  start_time: '21:00',
  end_time: '23:30',
  load_in_time: '18:00',
  soundcheck_time: '19:00',
  venue_name: 'Pier 59',
  venue_city: 'Hoboken, NJ',
  venue_address: '1 River St',
};
const lineup = [
  { name: 'Dana Kim', userId: 'u1', status: 'confirmed' },
  { name: 'Marcus Reed', userId: 'u2', status: 'pending' },
];

describe('Next up', () => {
  it('on the day three share the line: Directions is its icon, said aloud', () => {
    render(<NextUpCard event={gig} isAdmin isToday lineup={lineup} onOpen={vi.fn()} onLive={vi.fn()} />);
    const card = screen.getByTestId('next-up');
    const way = within(card).getByRole('button', { name: 'Directions' });
    expect(within(way).getByText('Directions')).toHaveClass('@max-[380px]:hidden');
    // Nothing that takes a line for itself.
    expect(within(card).getByRole('button', { name: 'Live' }).className).not.toMatch(/7rem/);
  });

  it('admin: gig card in the gig colour, Open is the filled action, Directions beside it, the line-up and readiness', () => {
    const onOpen = vi.fn();
    const onReady = vi.fn();
    render(<NextUpCard event={gig} isAdmin isToday={false} lineup={lineup} onOpen={onOpen} onLive={vi.fn()} onOpenReadiness={onReady} />);
    const card = screen.getByTestId('next-up');
    expect(card.style.backgroundColor).toBe('var(--accent-gig)');
    expect(within(card).queryByRole('button', { name: 'Live' })).toBeNull();
    const open = within(card).getByRole('button', { name: 'Open' });
    expect(open.className).toMatch(/bg-\[var\(--nu-fg\)\]/);
    expect(within(card).getByRole('button', { name: 'Directions' })).toBeTruthy();
    expect(within(card).getByText('1 of 2 in')).toBeTruthy();
    // Said in words, and it opens the list.
    const ready = within(card).getByRole('button', { name: /1 of 5 things ready/ });
    expect(ready.className).toMatch(/min-h-11/);
    fireEvent.click(ready);
    expect(onReady).toHaveBeenCalled();
    fireEvent.click(open);
    expect(onOpen).toHaveBeenCalled();
  });

  it('admin: the people count is the readiness one, so a place left empty by a "no" is in it', () => {
    const before = readiness.value;
    readiness.value = { ...before, items: [{ key: 'lineup', done: false, count: { done: 1, total: 2 } }] };
    render(
      <NextUpCard
        event={gig}
        isAdmin
        isToday={false}
        lineup={[lineup[0], { ...lineup[1], status: 'declined' }]}
        onOpen={vi.fn()}
      />,
    );
    readiness.value = before;
    expect(within(screen.getByTestId('next-up')).getByText('1 of 2 in')).toBeTruthy();
  });

  it('on the day: Live comes first and fills the row; Open steps back to an outline', () => {
    const onLive = vi.fn();
    render(<NextUpCard event={gig} isAdmin isToday lineup={lineup} onOpen={vi.fn()} onLive={onLive} />);
    const card = screen.getByTestId('next-up');
    const live = within(card).getByRole('button', { name: 'Live' });
    expect(live.className).toMatch(/\bgrow\b/);
    expect(within(card).getByRole('button', { name: 'Open' }).className).not.toMatch(/bg-\[var\(--nu-fg\)\]/);
    expect(within(card).getByText('Today')).toBeTruthy();
    fireEvent.click(live);
    expect(onLive).toHaveBeenCalled();
  });

  it('member: own fee, and each time by its own name (N2), never the line-up or readiness', () => {
    render(<NextUpCard event={{ ...gig, load_in_time: '17:00', soundcheck_time: '18:30' }} isAdmin={false} isToday={false} lineup={lineup} myFee={300} onOpen={vi.fn()} />);
    const card = screen.getByTestId('next-up');
    expect(within(card).getByText(/Your fee/)).toBeTruthy();
    expect(card.textContent).toMatch(/Load-in\s5(:00)?\sPM · Soundcheck\s6:30\sPM/);
    expect(card.textContent).not.toMatch(/Call time/);
    expect(within(card).queryByText(/of 2 in/)).toBeNull();
    expect(within(card).queryByText(/ready/i)).toBeNull();
  });

  it('only a soundcheck: it is called that', () => {
    render(<NextUpCard event={{ ...gig, load_in_time: null, soundcheck_time: '18:30' }} isAdmin={false} isToday={false} lineup={lineup} onOpen={vi.fn()} />);
    const card = screen.getByTestId('next-up');
    expect(card.textContent).toMatch(/Soundcheck\s6:30\sPM/);
    expect(card.textContent).not.toMatch(/Call time|Load-in/);
  });

  it('no dates: the admin gets New gig (lime) and New quote (A-8: what it opens); a member a calm line', () => {
    const onNewGig = vi.fn();
    const { unmount } = render(<NextUpEmpty isAdmin onNewGig={onNewGig} onDateOnHold={vi.fn()} />);
    const newGig = screen.getByRole('button', { name: 'New gig' });
    expect(newGig.className).toMatch(/bg-accent/);
    expect(screen.getByRole('button', { name: 'New quote' }).className).not.toMatch(/bg-accent/);
    fireEvent.click(newGig);
    expect(onNewGig).toHaveBeenCalled();
    unmount();
    render(<NextUpEmpty isAdmin={false} />);
    expect(screen.getByText('No new dates yet')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Section labels', () => {
  it('a small mono heading; the link is named after its section and is a 44 px target', () => {
    const onClick = vi.fn();
    render(<HomeLabel link={{ label: 'Calendar', onClick }}>Next up</HomeLabel>);
    const h = screen.getByRole('heading', { name: 'Next up' });
    expect(h.className).toMatch(/bw-label-md/);
    const link = screen.getByRole('button', { name: 'Calendar: Next up' });
    expect(link.className).toMatch(/min-h-11/);
    fireEvent.click(link);
    expect(onClick).toHaveBeenCalled();
  });
});

describe('Somebody can’t make it', () => {
  const out: TurnItem[] = [
    { kind: 'out', id: 'out-e1', event: { id: 'e1', title: 'Rooftop Session', date: '2026-11-20', type: 'gig', start: '21:00', end: '23:30', place: 'Aurora Rooftop' }, people: [{ userId: 'u4', name: 'Lena P.', me: false }], sortKey: 'a' },
    ...items,
  ];
  it('says when and where, and Find a sub is the page’s one lime button, as wide as the card', () => {
    render(<YourTurnList items={out} isAdmin handlers={handlers()} strong />);
    const list = screen.getByTestId('your-turn');
    expect(list.textContent).toMatch(/9 PM.11:30 PM/);
    expect(list.textContent).toContain('Aurora Rooftop');
    const find = within(list).getByRole('button', { name: /^Find a sub: Rooftop Session/ });
    expect(find.className).toMatch(/bg-accent/);
    expect(find.className).toMatch(/w-full/);
    expect([...list.querySelectorAll('button[data-card-primary]')].filter((b) => /bg-accent/.test(b.className))).toHaveLength(1);
  });
  it('on the day of a gig the lime is Live’s: none here', () => {
    render(<YourTurnList items={out} isAdmin handlers={handlers()} strong calm />);
    expect(within(screen.getByTestId('your-turn')).getByRole('button', { name: /^Find a sub: Rooftop Session/ }).className).not.toMatch(/bg-accent|bg-surface-inverse/);
  });
});
