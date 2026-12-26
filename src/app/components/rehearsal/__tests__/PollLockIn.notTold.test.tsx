/**
 * Dec 20 feedback 272, 316: locking in a date whose notices could not be
 * written said "Rehearsal scheduled and confirmed!" with nobody told. Now
 * the app says the band wasn't told, with Send it again; a refusal is said
 * in words, never the server's text.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { RehearsalPoll } from '@/lib/services/rehearsalPolls';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
const finalize = vi.hoisted(() => vi.fn());
const fetched = vi.hoisted(() => ({ poll: null as unknown }));
vi.mock('@/lib/services/rehearsalPolls', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/rehearsalPolls')>()),
  getRehearsalPoll: vi.fn(async () => ({ data: fetched.poll, error: null })),
  finalizePollIntoRehearsal: (...a: unknown[]) => finalize(...a),
}));

import { RehearsalPollVoteSheet } from '../RehearsalPollVoteSheet';

afterEach(cleanup);

const poll = (location: string | null): RehearsalPoll => ({
  id: 'p1',
  band_id: 'b1',
  created_by: 'admin',
  creator_role: 'admin',
  title: 'Extra rehearsal',
  status: 'polling',
  created_at: '2026-11-20T10:00:00Z',
  updated_at: '2026-11-20T10:00:00Z',
  total_members_count: 5,
  location,
  options: [
    { id: 'o1', poll_id: 'p1', proposed_date: '2099-12-08', start_time: '19:00:00', end_time: '22:00:00', created_at: '2026-11-20T10:00:00Z', vote_count: 2, has_voted: false },
  ],
} as RehearsalPoll);

const place = () => screen.getByLabelText('Rehearsal location') as HTMLInputElement;
import { APP_TOAST_EVENT, type AppToast } from '@/lib/appToast';

const toasts: AppToast[] = [];
const onToast = (e: Event) => toasts.push((e as CustomEvent<AppToast>).detail);
window.addEventListener(APP_TOAST_EVENT, onToast);
afterEach(() => {
  toasts.length = 0;
  finalize.mockReset();
});

const lockIn = async () => {
  fireEvent.click(screen.getAllByRole('button', { name: 'Lock in' })[0]);
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Confirm rehearsal' }));
  });
};

const show = async () => {
  fetched.poll = poll('Studio');
  render(<RehearsalPollVoteSheet pollId="p1" currentUserId="admin" isAdmin onClose={() => {}} onShowToast={shown} />);
  await act(async () => {});
};

describe('lock in in the poll sheet', () => {
  it('saved, nobody told: "The band wasn’t told" with Send it again, never "confirmed!"', async () => {
    const retry = vi.fn(async () => true);
    finalize.mockResolvedValue({ data: { id: 'e1' }, error: null, unsent: { retry } });
    await show();
    await lockIn();
    expect(shown).not.toHaveBeenCalledWith(expect.stringMatching(/confirmed|added to the calendar/), 'success');
    const toast = toasts.find((x) => x.message === 'Rehearsal scheduled. The band wasn’t told.');
    expect(toast?.action?.label).toBe('Send it again');
    await act(async () => {
      await toast!.action!.onClick();
    });
    expect(retry).toHaveBeenCalledTimes(1);
  });
});

describe('lock in with songs not saved', () => {
  it('the notice opens the rehearsal just made', async () => {
    finalize.mockResolvedValue({ data: { id: 'e1' }, error: null, unsaved: { songs: 6, link: false } });
    fetched.poll = poll('Studio');
    const open = vi.fn();
    render(<RehearsalPollVoteSheet pollId="p1" currentUserId="admin" isAdmin onClose={() => {}} onShowToast={shown} onOpenRehearsal={open} />);
    await act(async () => {});
    await lockIn();
    const action = shown.mock.lastCall![2];
    expect(action.label).toBe('Open');
    action.onClick();
    expect(open).toHaveBeenCalledWith('e1');
  });
});

// Two people, Dec 26: the rehearsal was on Tuesday, two of three could on Wednesday. Tuesday's button had been pressed.
describe('which day is locked in', () => {
  it.each([0, 1, 2])('the day whose button was pressed (%i), whatever the votes', async (pressed) => {
    finalize.mockResolvedValue({ data: { id: 'e1' }, error: null });
    const three = poll('Studio');
    three.options = [1, 2, 1].map((votes, i) => ({ ...three.options![0], id: `o${i}`, proposed_date: `2099-12-0${i + 5}`, vote_count: votes }));
    fetched.poll = three;
    render(<RehearsalPollVoteSheet pollId="p1" currentUserId="admin" isAdmin onClose={() => {}} onShowToast={shown} />);
    await act(async () => {});
    // The day most can: said once, on its own card, and the only button that stands out.
    expect(screen.getAllByText('Top pick')).toHaveLength(1);
    fireEvent.click(screen.getAllByRole('button', { name: 'Lock in' })[pressed]);
    // A day fewer can: the better one is named, and Confirm is still one tap.
    expect(screen.queryByText('Sun, Dec 6 works for more people: 2 of 5') !== null).toBe(pressed !== 1);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirm rehearsal' }));
    });
    expect(finalize).toHaveBeenCalledTimes(1);
    expect(finalize.mock.lastCall![0]).toMatchObject({ winningOptionId: `o${pressed}` });
  });
});

describe('one lime at a time', () => {
  it('Lock in on the best day, then Confirm; Done is outlined', async () => {
    await show();
    const lime = () => screen.getAllByRole('button').filter((b) => /(^| )bg-accent( |$)/.test(b.className)).map((b) => b.textContent);
    expect(lime()).toEqual(['Lock in']);
    fireEvent.click(screen.getByRole('button', { name: 'Lock in' }));
    expect(lime()).toEqual(['Confirm rehearsal']);
  });
});

describe('as many people on two days', () => {
  it('no day is said to be better', async () => {
    const two = poll('Studio');
    two.options = [2, 2].map((votes, i) => ({ ...two.options![0], id: `o${i}`, proposed_date: `2099-12-0${i + 5}`, vote_count: votes }));
    fetched.poll = two;
    render(<RehearsalPollVoteSheet pollId="p1" currentUserId="admin" isAdmin onClose={() => {}} onShowToast={shown} />);
    await act(async () => {});
    for (const i of [0, 1]) {
      fireEvent.click(screen.getAllByRole('button', { name: 'Lock in' })[i]);
      expect(screen.queryByTestId('better-day')).toBeNull();
    }
  });
});

describe('lock in refused in the poll sheet', () => {
  it('in words, not the server text', async () => {
    finalize.mockResolvedValue({ data: null, error: { message: 'new row violates row-level security policy', code: '42501' } });
    await show();
    await lockIn();
    expect(shown).toHaveBeenCalledWith('Failed to finalize rehearsal. Only band admins can do this.', 'error');
  });
});

const shown = vi.fn();
afterEach(() => shown.mockClear());
