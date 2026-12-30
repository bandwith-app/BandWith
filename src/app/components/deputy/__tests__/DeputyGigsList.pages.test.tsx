/** Sub gigs on one column: what is for now stands whole on top, the others are rows that open their own page. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { askSpot } from '@/lib/spotlight';
import { forgetSubPolls } from '../useOpenPolls';
import { DeputyGigsList, groupDeputyGigs, leadDeputyGig } from '../DeputyGigsList';
import type { DeputyGig } from '@/lib/services/deputies';

vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  answerDeputyGig: vi.fn(),
}));
const polls = vi.hoisted(() => ({ of: {} as Record<string, unknown[]> }));
vi.mock('@/lib/services/rehearsalSubs', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/rehearsalSubs')>()),
  listSubPolls: vi.fn(async (token: string) => ({ data: polls.of[token] ?? [], error: null })),
  answerSubPoll: vi.fn(async (token: string) => {
    polls.of[token] = (polls.of[token] as Array<Record<string, unknown>>).map((p) => ({ ...p, answered: true }));
    return { data: null, error: null };
  }),
}));

const gig = (id: string, event_title: string, over: Partial<DeputyGig> = {}): DeputyGig => ({
  id, token: `t-${id}`, status: 'pending', deputy_name: 'Sam Rivera', role: 'Bass', fee: 250, currency: 'USD',
  reply_note: null, responded_at: null, band_name: 'The Hudson Line', event_title, event_type: 'gig',
  event_date: '2099-01-05', start_time: '19:00', end_time: '23:00', load_in_time: null, soundcheck_time: null,
  venue_name: 'Pier 13', venue_city: 'Hoboken', venue_address: null, event_cancelled: false, changes: [], before: {}, closed: false, ...over,
});

afterEach(() => {
  cleanup();
  forgetSubPolls();
});
const gigs = [gig('g1', 'Jazz Brunch'), gig('g2', 'Harbor Lights'), gig('g3', 'Winter Wedding', { status: 'available', changes: ['start'], before: { start: '18:00' } })];

describe('Sub gigs, one column', () => {
  it('the first request waiting is answerable at once; the others are rows', async () => {
    render(<DeputyGigsList gigs={gigs} onChanged={() => {}} />);
    await screen.findByRole('article');
    expect(screen.getAllByRole('button', { name: "I'm in" })).toHaveLength(1);
    expect(screen.getByRole('article')).toHaveAccessibleName(/Jazz Brunch/);
    expect(screen.queryByTestId('deputy-pane')).toBeNull();
    expect(screen.getByRole('button', { name: /^Winter Wedding.*Something changed/ })).toBeTruthy();
  });

  it('a row opens the same card on its page, and Back closes it', async () => {
    render(<DeputyGigsList gigs={gigs} onChanged={() => {}} />);
    await screen.findByRole('article');
    fireEvent.click(screen.getByRole('button', { name: /^Harbor Lights/ }));
    const page = screen.getByTestId('deputy-pane');
    expect(within(page).getByRole('button', { name: "I'm in" })).toBeTruthy();
    expect(within(page).getByText('$250')).toBeTruthy();
    fireEvent.click(within(page).getByRole('button', { name: 'Back' }));
    await vi.waitFor(() => expect(screen.queryByTestId('deputy-pane')).toBeNull());
  });

  it('a notification about the request on top stays there; about another, opens its page', async () => {
    const { rerender } = render(<DeputyGigsList gigs={gigs} onChanged={() => {}} />);
    await screen.findByRole('article');
    act(() => askSpot({ kind: 'request', id: 'g1' }));
    expect(screen.queryByTestId('deputy-pane')).toBeNull();
    act(() => askSpot({ kind: 'request', id: 'g2' }));
    rerender(<DeputyGigsList gigs={gigs} onChanged={() => {}} />);
    expect(screen.getByTestId('deputy-pane')).toHaveTextContent('Harbor Lights');
  });

  it('the groups: waiting, booked, the rest', () => {
    const g = groupDeputyGigs([...gigs, gig('g4', 'Gone', { closed: true })]);
    expect([g.waiting, g.booked, g.other, g.closed].map((x) => x.map((y) => y.id))).toEqual([['g1', 'g2'], ['g3'], [], ['g4']]);
  });
});

const poll = () => [{ poll_id: 'p1', title: 'Rehearsal', my_option_ids: [], answered: false, options: [{ id: 'o1', date: '2099-01-02', start: '19:00', end: '21:00' }] }];
const booked = (id: string, title: string, over: Partial<DeputyGig> = {}) => gig(id, title, { status: 'available', ...over });
const row = (name: RegExp) => screen.queryByRole('button', { name });

describe('a rehearsal date poll waiting for the sub', () => {
  afterEach(() => (polls.of = {}));

  it('the booked gig’s row says so, beside “Something changed”, under the request on top', async () => {
    polls.of['t-g3'] = poll();
    render(<DeputyGigsList gigs={gigs} onChanged={() => {}} />);
    expect(await screen.findByRole('button', { name: /^Winter Wedding.*Something changed.*When can you rehearse\?/ })).toBeTruthy();
  });

  it('with no request waiting it stands on top, before a booked gig with nothing to do, and stays there once sent', async () => {
    polls.of['t-b2'] = poll();
    render(<DeputyGigsList gigs={[booked('b1', 'Quiet One'), booked('b2', 'Poll One')]} onChanged={() => {}} />);
    await screen.findByRole('group', { name: 'When can you rehearse?' });
    expect(screen.getByRole('article')).toHaveAccessibleName(/Poll One/);
    expect(row(/^Quiet One/)).toBeTruthy();
    fireEvent.click(within(screen.getByRole('group', { name: 'When can you rehearse?' })).getAllByRole('button')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Send my dates' }));
    await screen.findByText('Sent');
    expect(screen.getByRole('article')).toHaveAccessibleName(/Poll One/);
  });

  it('once answered from its page the mark goes', async () => {
    polls.of['t-g3'] = poll();
    render(<DeputyGigsList gigs={gigs} onChanged={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Winter Wedding.*When can you rehearse\?/ }));
    const page = screen.getByTestId('deputy-pane');
    const group = await within(page).findByRole('group', { name: 'When can you rehearse?' });
    fireEvent.click(within(group).getAllByRole('button')[0]);
    fireEvent.click(within(page).getByRole('button', { name: 'Send my dates' }));
    await vi.waitFor(() => expect(row(/^Winter Wedding.*When can you rehearse\?/)).toBeNull());
    expect(row(/^Winter Wedding.*Something changed/)).toBeTruthy();
  });

  it('ranks after the requests waiting and before the booked with nothing to do', () => {
    const list = [booked('b1', 'Quiet One'), booked('b2', 'Poll One'), gig('g1', 'Jazz Brunch')];
    expect(leadDeputyGig(list, new Set(['b2']))?.id).toBe('g1');
    expect(leadDeputyGig(list.slice(0, 2), new Set(['b2']))?.id).toBe('b2');
    expect(groupDeputyGigs(list, new Set(['b2'])).booked.map((g) => g.id)).toEqual(['b2', 'b1']);
  });
});
