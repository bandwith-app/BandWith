/** Dec 26, "every section like the best ones": Home on the Duo standing like a laptop said "Line-up not set" and no more. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GigPoster, type DeskGig } from '../modes/BandDeskMode';
import { DeskFacts } from '@/app/components/home/DeskFacts';

const items = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock('@/app/hooks/useGigReadiness', () => ({
  useGigReadinessState: (gig: unknown) => ({ readiness: gig ? { items: items.list, skipped: [], done: 0, total: 3 } : null, failed: false, covers: null, reread: () => {} }),
}));
afterEach(cleanup);
const gig: DeskGig = { id: 'g', title: 'Blue Note', date: '2030-01-05', kind: 'gig', venue: 'Blue Note', city: 'New York' };

describe('the poster', () => {
  it('a date with no lineup of its own (a lesson, a personal gig) says nothing about one', () => {
    render(<GigPoster gig={{ ...gig, kind: 'personal' }} isAdmin onOpen={() => {}} />);
    expect(screen.queryByText(/line-?up/i)).toBeNull();
  });
  it('has the way there, above the tap that opens the date', () => {
    const [open, go] = [vi.fn(), vi.fn()];
    render(<GigPoster gig={gig} isAdmin onOpen={open} onDirections={go} />);
    screen.getByRole('button', { name: 'Directions' }).click();
    expect(go).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
  });
});

describe('what it says under the times', () => {
  it('who runs it: how many are in, who can’t, what is missing', () => {
    items.list = [
      { key: 'lineup', done: false, count: { done: 2, total: 3 }, cannot: ['Eva'] },
      { key: 'setlist', done: false },
      { key: 'venue', done: true },
    ];
    render(<DeskFacts runs gig={{ eventId: 'g' }} lineup={[{ name: 'Ana', status: 'confirmed' }, { name: 'Bo', status: 'confirmed' }, { name: 'Eva', status: 'declined' }]} />);
    expect(screen.getByTestId('desk-facts')).toHaveTextContent('2 of 3 in · Eva can’t be there');
    expect(screen.getByTestId('desk-facts')).toHaveTextContent('Still missing: No setlist yet');
  });
  it('a member: their answer and their fee; a sub: whose band', () => {
    render(<DeskFacts runs={false} gig={null} answer="confirmed" fee={150} feeCurrency="USD" />);
    expect(screen.getByTestId('desk-facts')).toHaveTextContent('You\'re in · Your fee $150');
    cleanup();
    render(<DeskFacts runs={false} gig={null} band="The Late Shift" />);
    expect(screen.getByTestId('desk-facts')).toHaveTextContent('The Late Shift');
  });
});
