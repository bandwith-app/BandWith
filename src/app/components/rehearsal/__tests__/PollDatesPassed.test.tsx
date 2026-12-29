/** Trial, Dec 29: a poll's passed dates are not offered, on every screen that shows a poll. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { RehearsalPoll } from '@/lib/services/rehearsalPolls';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
const svc = vi.hoisted(() => ({ poll: null as unknown, finalize: vi.fn(), remove: vi.fn(async () => ({ error: null })), vote: vi.fn(async () => ({ error: null })) }));
vi.mock('@/lib/services/rehearsalPolls', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/rehearsalPolls')>()),
  getRehearsalPoll: vi.fn(async () => ({ data: svc.poll, error: null })),
  finalizePollIntoRehearsal: svc.finalize,
  deletePoll: svc.remove,
  setPollVote: svc.vote,
}));
vi.mock('@/app/components/event/AlsoThatDay', async (orig) => ({
  ...(await orig<typeof import('@/app/components/event/AlsoThatDay')>()),
  AwayOnDates: ({ dates }: { dates: string[] }) => <span data-testid="away">{dates.join(' ')}</span>,
}));

import { PollPads } from '@/app/components/answers/PollPads';
import { PollRow } from '@/app/components/calendar/PollRow';
import { bestOption } from '@/app/components/duo/modes/FindADateMode';
import { RehearsalPollVoteSheet } from '../RehearsalPollVoteSheet';

const GONE = 'All the dates have passed';
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 29, 10));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

const opt = (date: string, vote_count = 0, has_voted = false) => ({ id: date, poll_id: 'p1', proposed_date: date, start_time: '19:00:00', end_time: '22:00:00', created_at: '', votes: [], vote_count, has_voted });
const make = (options: ReturnType<typeof opt>[]) =>
  ({ id: 'p1', band_id: 'b1', created_by: 'me', creator_role: 'admin', title: 'Let’s start', status: 'polling', created_at: '', updated_at: '', total_members_count: 5, options }) as unknown as RehearsalPoll;
const D27 = '2026-12-27', D28 = '2026-12-28', D29 = '2026-12-29', D30 = '2026-12-30';

describe('Home and the inbox (PollPads)', () => {
  const pads = (p: RehearsalPoll) => render(<PollPads poll={p} userId="me" touched={false} onTouched={() => {}} onDone={() => {}} onOpen={() => {}} />);
  const shown = () => within(screen.getByRole('group')).getAllByRole('button').map((b) => b.textContent);
  it('offers today and later only, also in the days away', () => {
    pads(make([opt(D28), opt(D29), opt(D30)]));
    expect(shown().map((x) => x?.slice(0, 5))).toEqual(['Tue29', 'Wed30']);
    expect(screen.getByTestId('away').textContent).toBe(`${D29} ${D30}`);
  });
  it('"N more" counts what is left', () => {
    pads(make([opt(D27), opt(D28), ...['01', '02', '03', '04', '05', '06', '07'].map((d) => opt(`2027-01-${d}`))]));
    expect(shown().pop()).toBe('2 more');
  });
  it('every date gone: said, nothing to tap', () => {
    pads(make([opt(D27), opt(D28)]));
    expect(screen.getByText(GONE)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('the poll’s sheet', () => {
  const sheet = async (p: RehearsalPoll) => {
    svc.poll = p;
    render(<RehearsalPollVoteSheet pollId="p1" currentUserId="me" isAdmin onClose={() => {}} onShowToast={vi.fn()} />);
    await act(async () => {});
  };
  const pad = (n: number) => screen.getAllByRole('button').find((b) => b.hasAttribute('aria-pressed') && b.textContent?.includes(String(n))) as HTMLButtonElement;
  it('a passed pad is there to read, not to tap; the others are', async () => {
    await sheet(make([opt(D28, 1, true), opt(D29), opt(D30)]));
    expect(pad(28).disabled).toBe(true);
    expect(within(pad(28)).getByText('This date has passed')).toBeTruthy();
    expect(pad(29).disabled).toBe(false);
    expect(screen.getByTestId('away').textContent).toBe(`${D29} ${D30}`);
  });
  it('a passed date can’t be locked in, and is never the Top pick or the better day', async () => {
    await sheet(make([opt(D28, 4), opt(D29, 1), opt(D30, 2)]));
    expect(screen.getAllByRole('button', { name: 'Lock in' })).toHaveLength(2);
    expect(screen.getByText('Top pick').parentElement?.textContent).toContain('Dec 30');
    fireEvent.click(screen.getAllByRole('button', { name: 'Lock in' })[0]);
    expect(screen.getByTestId('better-day').textContent).toBe('Wed, Dec 30 works for more people: 2 of 5');
  });
  it('left open past midnight: Confirm on a day that is gone locks nothing in', async () => {
    await sheet(make([opt(D29, 2)]));
    fireEvent.click(screen.getByRole('button', { name: 'Lock in' }));
    const confirm = screen.getByRole('button', { name: 'Confirm rehearsal' });
    vi.setSystemTime(new Date(2026, 11, 30, 0, 5));
    await act(async () => void fireEvent.click(confirm));
    expect(svc.finalize).not.toHaveBeenCalled();
  });
  it('every date gone: said, nothing to vote or lock in, and an admin can delete it', async () => {
    await sheet(make([opt(D27, 1), opt(D28, 3)]));
    expect(screen.getByText(GONE)).toBeTruthy();
    expect(screen.queryByText(/An admin will lock in a date/)).toBeNull();
    expect(screen.queryByText(/Active/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lock in' })).toBeNull();
    expect(screen.queryByText('Top pick')).toBeNull();
    expect((screen.getByRole('button', { name: 'None of these dates' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Delete poll' }));
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Delete poll' })));
    expect(svc.remove).toHaveBeenCalledWith('p1');
  });
});

describe('Find a date (Laptop pose)', () => {
  it('the best day is one still to come', () => {
    expect(bestOption([opt(D28, 4), opt(D30, 1)])?.id).toBe(D30);
    expect(bestOption([opt(D28, 4), opt(D30)])).toBeNull();
  });
});

describe('the Calendar’s row', () => {
  const row = (p: RehearsalPoll) => {
    render(<ul><PollRow poll={p} currentUserId="me" isAdmin onOpen={() => {}} /></ul>);
    return screen.getByTestId('poll-row');
  };
  it('Top pick is a date still to come', () => {
    const el = row({ ...make([opt(D28, 5, true), opt(D30, 2)]), total_members_count: 0, vote_deadline: '2026-12-28T23:00:00Z' });
    expect(el.dataset.pollStep).toBe('lock');
    expect(el.textContent).toMatch(/Top pick Wed.30/);
  });
  it('closed with no votes: an admin can still lock a date in, and no day is called the Top pick', () => {
    const el = row({ ...make([opt(D29), opt(D30)]), vote_deadline: '2026-12-28T23:00:00Z' });
    expect(el.dataset.pollStep).toBe('lock');
    expect(el.textContent).not.toContain('Top pick');
    expect(el.textContent).toContain('Voting closed');
  });
  it('every date gone: it says so and opens, for the admin to delete', () => {
    const el = row(make([opt(D27), opt(D28, 5, true)]));
    expect(el.dataset.pollStep).toBe('open');
    expect(el.textContent).toContain(GONE);
  });
});
