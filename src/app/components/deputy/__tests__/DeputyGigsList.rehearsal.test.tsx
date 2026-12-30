/**
 * 191 (block 5, H1): a sub booked for a gig is asked to that gig's rehearsal.
 * In the app (Sub gigs) the rehearsal reads as a rehearsal: "New rehearsal",
 * the gig it is for, its songs, and "I'm in" / "I can't" (no fee,
 * no "first yes gets the gig"). Made-up band, New York.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DeputyGigCard, DeputyGigsList } from '../DeputyGigsList';
import type { DeputyGig } from '@/lib/services/deputies';

const answer = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  answerDeputyGig: answer,
}));

const rehearsal = (over: Partial<DeputyGig> = {}): DeputyGig => ({
  id: 'r1',
  token: 't1',
  status: 'pending',
  deputy_name: 'Nina Alvarez',
  role: 'Keys',
  fee: null,
  currency: 'USD',
  reply_note: null,
  responded_at: null,
  band_name: 'The Hudson Line',
  event_title: 'Rehearsal',
  event_type: 'rehearsal',
  event_date: '2027-01-12',
  start_time: '19:00',
  end_time: '21:00',
  load_in_time: null,
  soundcheck_time: null,
  venue_name: 'Blackbox Studios',
  venue_city: 'Queens',
  venue_address: null,
  event_cancelled: false,
  changes: [],
  before: {},
  closed: false,
  for_title: 'Rooftop Session',
  setlist: [
    { title: 'Superstition', artist: 'Stevie Wonder', key: 'Eb', bpm: 100, set: 1 },
    { title: 'Valerie', artist: 'Amy Winehouse', key: 'Eb', bpm: 120, set: 1 },
  ],
  ...over,
});

describe('191: a rehearsal for a gig, as the sub sees it', () => {
  it('says the rehearsal’s hours large, under its day, and never calls them “Show”', () => {
    render(<DeputyGigsList gigs={[rehearsal()]} onChanged={() => {}} />);
    // The times are a row of their own in the card of facts, in the large words of a row.
    expect(screen.getByText('When')).toBeTruthy();
    expect(screen.getByText('7 PM–9 PM').closest('.bw-row-title')).toBeTruthy();
    expect(screen.queryByText('Show')).toBeNull();
  });

  // 12-26: the same answer had two looks (lime, black) and two words (Yes, I'll be there).
  it('the same yes on every card, gig or rehearsal: the gig page\'s word and lime', () => {
    render(
      <>
        <DeputyGigCard gig={rehearsal()} onChanged={() => {}} />
        <DeputyGigCard gig={{ ...rehearsal(), id: 'second', token: 'second', event_type: 'gig' }} onChanged={() => {}} />
      </>,
    );
    const yes = screen.getAllByRole('button', { name: "I'm in" });
    expect(yes.map((b) => b.className.includes('bg-accent'))).toEqual([true, true]);
  });

  it('says rehearsal (the name Home gives it), for which gig, and lists its songs', () => {
    render(<DeputyGigsList gigs={[rehearsal()]} onChanged={() => {}} />);
    expect(screen.getByText('Rehearsal')).toBeTruthy();
    expect(screen.queryByText('New rehearsal')).toBeNull();
    expect(screen.getByText('For Rooftop Session')).toBeTruthy();
    const list = screen.getByRole('list', { name: 'Songs' });
    expect(within(list).getByText('Superstition')).toBeTruthy();
    expect(screen.queryByText('The first sub to say yes gets the gig.')).toBeNull();
  });

  it("answers with I'm in / I can't", async () => {
    answer.mockResolvedValue({ data: { ...rehearsal(), status: 'available' }, error: null });
    const onChanged = vi.fn();
    render(<DeputyGigsList gigs={[rehearsal()]} onChanged={onChanged} />);
    expect(screen.getByRole('button', { name: "I can't" })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Not sure yet' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: "I'm in" }));
    await waitFor(() => expect(answer).toHaveBeenCalledWith('t1', 'available', ''));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("once answered yes it reads You'll be there", () => {
    render(<DeputyGigCard gig={rehearsal({ status: 'available' })} onChanged={() => {}} />);
    expect(screen.getByText("You'll be there")).toBeTruthy();
  });

  it('a cancelled rehearsal says so', () => {
    render(<DeputyGigCard gig={rehearsal({ event_cancelled: true, closed: true })} onChanged={() => {}} />);
    expect(screen.getByText('Rehearsal canceled')).toBeTruthy();
  });
});
