/** Sub gigs in the app (audit 12-15 D-13, D-16, migration 253): booked, covered, the gig's setlist. */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { DeputyGigCard, DeputyGigsList } from '../DeputyGigsList';
import type { DeputyGig } from '@/lib/services/deputies';

vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  answerDeputyGig: vi.fn(),
}));

const gig = (over: Partial<DeputyGig> = {}): DeputyGig => ({
  id: 'g1',
  token: 't1',
  status: 'pending',
  deputy_name: 'Sam Rivera',
  role: 'Bass',
  fee: 250,
  currency: 'USD',
  reply_note: null,
  responded_at: null,
  band_name: 'The Hudson Line',
  event_title: 'Wedding in Hoboken',
  event_type: 'gig',
  event_date: '2026-12-12',
  start_time: '19:00',
  end_time: '23:00',
  load_in_time: null,
  soundcheck_time: null,
  venue_name: 'Pier 13',
  venue_city: 'Hoboken',
  venue_address: null,
  event_cancelled: false,
  changes: [],
  before: {},
  closed: false,
  ...over,
});

describe('the first yes is booked (253)', () => {
  it('a booked sub reads "You\'re booked" and sees the gig\'s setlist, in its sets', () => {
    render(
      <DeputyGigCard
        gig={gig({ status: 'available', covered: false, setlist: [
          { title: 'Superstition', artist: 'Stevie Wonder', key: 'Ebm', bpm: 100, set: 1 },
          { title: 'September', artist: null, key: 'A', bpm: 126, set: 2 },
        ] })}
        onChanged={() => {}}
      />,
    );
    expect(screen.getByText("You're booked")).toBeTruthy();
    const list = screen.getByRole('list', { name: 'Setlist' });
    expect(within(list).getByText('Superstition')).toBeTruthy();
    // The order of every list: title, artist on its line, then the key with the tempo.
    expect(within(list).getByText('Stevie Wonder')).toBeTruthy();
    expect(list.textContent?.replace(/\u00a0/g, ' ')).toContain('E♭m · 100 BPM');
    expect(within(list).getByText('Set 2')).toBeTruthy();
    expect(list.querySelector('[data-moved]')).toBeNull();
  });

  it('a song the setlist plays in another key says how far it is from its own (337)', () => {
    render(
      <DeputyGigCard
        gig={gig({ status: 'available', covered: false, setlist: [
          { title: 'Superstition', artist: 'Stevie Wonder', key: 'D', own_key: 'C', bpm: 100, set: 1 },
          { title: 'September', artist: null, key: 'Gm', own_key: 'A-', bpm: null, set: 1 },
        ] })}
        onChanged={() => {}}
      />,
    );
    const rows = within(screen.getByRole('list', { name: 'Setlist' })).getAllByRole('listitem');
    expect(rows[0].querySelector('[data-by]')?.textContent?.trim()).toBe('+2');
    expect(within(rows[0]).getByText('D, 2 semitones up from C')).toBeTruthy();
    expect(rows[1].querySelector('[data-by]')?.textContent?.trim()).toBe('−2');
  });

  it('a request another sub took first reads "Already covered", with no answers', () => {
    render(<DeputyGigCard
        gig={gig({ status: 'cancelled', closed: true, covered: true })} onChanged={() => {}} />);
    expect(screen.getByText('Already covered')).toBeTruthy();
    expect(screen.queryByText('Request withdrawn')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Setlist' })).toBeNull();
  });

  it('the question says the first yes gets the gig', () => {
    render(<DeputyGigCard
        gig={gig()} onChanged={() => {}} />);
    expect(screen.getByText('The first sub to say yes gets the gig.')).toBeTruthy();
  });
});

// 2.0: on the day the booked sub reads what the band reads: the next step, then the way there.
describe('the day of the gig', () => {
  const day = { status: 'available' as const, load_in_time: '17:00:00', soundcheck_time: null, start_time: '21:00:00', end_time: '00:30:00', venue_address: '1301 Sinatra Dr' };
  it('the next step big, the times and Directions; the date and the fee stay under it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 12, 15, 0));
    render(<DeputyGigsList gigs={[gig(day)]} onChanged={() => {}} />);
    await screen.findAllByRole('article');
    const card = screen.getByTestId('gig-day-card');
    expect(within(card).getAllByText(/in 2 h/i).length).toBeGreaterThan(0);
    expect(within(card).getByRole('heading', { name: /LOAD-IN 5\sPM/i })).toBeTruthy();
    expect(within(card).getByText('1301 Sinatra Dr, Hoboken')).toBeTruthy();
    // The way there once, in the card.
    expect(screen.getAllByRole('button', { name: /^Directions/ })).toEqual([within(card).getByRole('button', { name: /Directions/ })]);
    expect(screen.getByText('$250')).toBeTruthy();
    vi.useRealTimers();
  });
  it('another day, or not booked: the plain facts as before', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 11, 15, 0));
    render(<DeputyGigCard gig={gig(day)} onChanged={() => {}} />);
    expect(screen.queryByTestId('gig-day-card')).toBeNull();
    expect(screen.getByRole('button', { name: /^Directions/ })).toBeTruthy();
    vi.setSystemTime(new Date(2026, 11, 12, 15, 0));
    render(<DeputyGigsList gigs={[gig({ ...day, id: 'g2', status: 'pending' })]} onChanged={() => {}} />);
    await screen.findAllByRole('article');
    expect(screen.queryByTestId('gig-day-card')).toBeNull();
    vi.useRealTimers();
  });
  it("tonight's gig comes first, over a request still to answer", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 12, 15, 0));
    const { container } = render(<DeputyGigsList gigs={[gig({ id: 'g0', status: 'pending', event_date: '2026-12-20' }), gig(day)]} onChanged={() => {}} />);
    await screen.findAllByRole('article');
    expect(container.querySelector('article')?.querySelector('[data-testid="gig-day-card"]')).toBeTruthy();
    vi.useRealTimers();
  });
});
