/** The card on top: its date poll also when read late, one card per request, and a notification about it lands. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { DeputyGigsList } from '../DeputyGigsList';
import { forgetSubPolls } from '../useOpenPolls';
import type { DeputyGig } from '@/lib/services/deputies';
import { notificationTarget } from '@/lib/notificationRouting';
import { listSubPolls } from '@/lib/services/rehearsalSubs';
import { askSpot, clearSpot } from '@/lib/spotlight';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';

vi.mock('@/lib/services/rehearsalSubs', async (orig) => ({ ...(await orig<typeof import('@/lib/services/rehearsalSubs')>()), listSubPolls: vi.fn() }));

const gig = (id: string, event_title: string, over: Partial<DeputyGig> = {}): DeputyGig => ({
  id, token: `t-${id}`, status: 'pending', deputy_name: 'Sam Rivera', role: 'Bass', fee: 250, currency: 'USD',
  reply_note: null, responded_at: null, band_name: 'The Hudson Line', event_title, event_type: 'gig',
  event_date: '2099-01-05', start_time: '19:00', end_time: '23:00', load_in_time: null, soundcheck_time: null,
  venue_name: 'Pier 13', venue_city: 'Hoboken', venue_address: null, event_cancelled: false, changes: [], before: {}, closed: false, ...over,
});
const booked = gig('g1', 'Jazz Brunch', { status: 'available', changes: ['time'] as never });
const poll = { poll_id: 'p', title: 'Rehearsal', my_option_ids: [], answered: false, options: [{ id: 'o', date: '2099-01-02', start: null, end: null }] };

let load!: (g: DeputyGig[]) => void;
let pick!: (id: string | null) => void;
const Screen = ({ start }: { start: DeputyGig[] }) => {
  const [gigs, setGigs] = React.useState(start);
  const picked = React.useState<string | null>(null);
  load = setGigs;
  pick = picked[1];
  return <DeputyGigsList gigs={gigs} onChanged={() => {}} pick={picked} />;
};

beforeEach(() => {
  localStorage.clear();
  setOfflineQueueUser('u-1');
  vi.mocked(listSubPolls).mockResolvedValue({ data: [], error: null });
});
afterEach(() => {
  cleanup();
  clearSpot();
  forgetSubPolls();
  vi.useRealTimers();
});

const asked = () => screen.findByText('When can you rehearse?', {}, { timeout: 3000 });

describe('the card on top', () => {
  it('not read when it was drawn (no signal), its poll shows once the list is read again', async () => {
    vi.mocked(listSubPolls).mockResolvedValue({ data: [], error: new Error('offline') });
    render(<Screen start={[booked]} />);
    await screen.findByRole('article');
    await act(async () => {});
    expect(screen.queryByText('When can you rehearse?')).toBeNull();
    vi.mocked(listSubPolls).mockResolvedValue({ data: [poll], error: null });
    act(() => load([{ ...booked }]));
    expect(await asked()).toBeTruthy();
  });

  it('a poll read after two seconds shows, under the card', async () => {
    vi.useFakeTimers();
    let answer!: (v: { data: (typeof poll)[]; error: null }) => void;
    vi.mocked(listSubPolls).mockReturnValue(new Promise((done) => (answer = done)));
    render(<Screen start={[booked, gig('g2', 'Harbor Lights', { status: 'unavailable' })]} />);
    await act(async () => void vi.advanceTimersByTime(2000));
    const card = screen.getByRole('article');
    const rows = screen.getByRole('button', { name: /^Harbor Lights/ });
    vi.useRealTimers();
    await act(async () => answer({ data: [poll], error: null }));
    const said = await asked();
    expect(card.compareDocumentPosition(said) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // After the rows: none of them moved.
    expect(rows.compareDocumentPosition(said) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('has no page too: one card, one message', async () => {
    render(<Screen start={[gig('g1', 'Jazz Brunch'), gig('g2', 'Harbor Lights')]} />);
    await screen.findByRole('article');
    // As after turning from two columns, where it was the one beside the list.
    await act(async () => void pick('g1'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
  });

  it('a notification about it, with another page open, leaves it on top to be lit', async () => {
    const top = gig('g1', 'Jazz Brunch');
    render(<Screen start={[top, gig('g3', 'Winter Wedding')]} />);
    await screen.findByRole('article');
    act(() => load([{ ...top, status: 'available' }, gig('g3', 'Winter Wedding')]));
    fireEvent.click(screen.getByRole('button', { name: /^Winter Wedding/ }));
    await screen.findByRole('dialog');
    await act(async () => void askSpot({ kind: 'request', id: 'g1' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const card = screen.getByRole('article');
    expect(card).toHaveAccessibleName(/Jazz Brunch/);
    expect(within(card).queryByRole('button', { name: "I'm in" })).toBeNull();
  });

  it('a late poll under the rows says which band and date, and its notification lights the poll itself', async () => {
    vi.useFakeTimers();
    let answer!: (v: { data: (typeof poll)[]; error: null }) => void;
    vi.mocked(listSubPolls).mockReturnValue(new Promise((done) => (answer = done)));
    render(<Screen start={[booked, gig('g2', 'Harbor Lights', { status: 'unavailable' })]} />);
    await act(async () => void vi.advanceTimersByTime(2000));
    vi.useRealTimers();
    await act(async () => answer({ data: [poll], error: null }));
    const said = await asked();
    expect(said.closest('[data-testid="late-poll"]')).toHaveTextContent(/The Hudson Line/);
    expect(said.closest('[data-testid="late-poll"]')).toHaveTextContent(/Jan 5/);
    expect(said.closest('[data-spot="request"]')).toHaveAttribute('data-spot-id', 'g1');
    expect(said.closest('[data-spot="request"]')).toHaveAttribute('data-spot-part', 'poll:p');
  });

  it('a notification about a poll not read yet waits for it', async () => {
    let answer!: (v: { data: (typeof poll)[]; error: null }) => void;
    vi.mocked(listSubPolls).mockReturnValue(new Promise((done) => (answer = done)));
    render(<Screen start={[booked]} />);
    await screen.findByRole('article', {}, { timeout: 3000 });
    const data = { deputy_request_id: 'g1', kind: 'poll', poll_id: 'p' };
    const target = notificationTarget('deputy_request', data)!;
    await act(async () => void askSpot(target.focus!));
    expect(target).toMatchObject({ screen: 'deputyGigs', requestId: 'g1', pollId: 'p' });
    // Nothing to light meanwhile: not the card in its place.
    expect(document.querySelector('[data-spot="request"]')).toBeNull();
    await act(async () => answer({ data: [poll], error: null }));
    await vi.waitFor(() => expect(document.querySelector('[data-spotlight]')).toHaveAttribute('data-spot-part', 'poll:p'), { timeout: 4000 });
  });

  it.each([
    ['no poll', { data: [], error: null }],
    ['not readable', { data: [], error: new Error('offline') }],
  ])('a row read late with %s keeps no empty line', async (_, late) => {
    vi.useFakeTimers();
    let answer!: (v: { data: []; error: Error | null }) => void;
    vi.mocked(listSubPolls).mockReturnValue(new Promise((done) => (answer = done)));
    render(<Screen start={[gig('g1', 'Jazz Brunch'), gig('g2', 'Harbor Lights', { status: 'available' })]} />);
    await act(async () => void vi.advanceTimersByTime(2000));
    const row = screen.getByRole('button', { name: /^Harbor Lights/ });
    expect(row).toHaveTextContent('When can you rehearse?');
    vi.useRealTimers();
    await act(async () => answer(late as never));
    await vi.waitFor(() => expect(row).not.toHaveTextContent('When can you rehearse?'));
  });
});
