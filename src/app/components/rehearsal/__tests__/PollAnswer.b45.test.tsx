/**
 * Block 4 piece E2 (Dec 20 feedback), the poll sheet and card:
 * - 217: in the poll's band I am a plain member (admin only in the active band): no Lock in,
 *   no Delete poll. The other way round, Lock in is there.
 * - 273: Delete poll fails: "Not deleted. Votes are safe." with Try again, never a raw error.
 * - 274: "None work" fails: "Not sent. Your votes are still here." with Try again.
 * - 84: the Calendar card's "Vote now" opens the vote sheet.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { RehearsalPoll } from '@/lib/services/rehearsalPolls';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
const svc = vi.hoisted(() => ({
  poll: null as unknown,
  deleteError: null as unknown,
  noneError: null as unknown,
}));
vi.mock('@/lib/services/rehearsalPolls', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/rehearsalPolls')>()),
  getRehearsalPoll: vi.fn(async () => ({ data: svc.poll, error: null })),
  deletePoll: vi.fn(async () => ({ error: svc.deleteError })),
  markPollUnavailable: vi.fn(async () => ({ stored: !svc.noneError, error: svc.noneError })),
  setPollVote: vi.fn(async () => ({ error: null })),
}));

import * as notifications from '@/lib/services/notifications';
import { APP_TOAST_EVENT, type AppToast } from '@/lib/appToast';
import { deletePoll, markPollUnavailable } from '@/lib/services/rehearsalPolls';
import { RehearsalPollCard } from '../RehearsalPollCard';
import { RehearsalPollVoteSheet } from '../RehearsalPollVoteSheet';

afterEach(() => {
  cleanup();
  svc.deleteError = null;
  svc.noneError = null;
});

const poll = (over: Partial<RehearsalPoll> = {}): RehearsalPoll => ({
  id: 'p1',
  band_id: 'night-owls',
  created_by: 'someone',
  creator_role: 'admin',
  title: 'Night Owls poll',
  status: 'polling',
  created_at: '2026-11-20T10:00:00Z',
  updated_at: '2026-11-20T10:00:00Z',
  total_members_count: 5,
  options: [
    { id: 'o1', poll_id: 'p1', proposed_date: '2099-11-26', start_time: '19:00:00', end_time: '22:00:00', created_at: '2026-11-20T10:00:00Z', vote_count: 4, has_voted: true },
    { id: 'o2', poll_id: 'p1', proposed_date: '2099-11-28', start_time: '15:00:00', end_time: '18:00:00', created_at: '2026-11-20T10:00:00Z', vote_count: 1, has_voted: false },
  ],
  ...over,
} as RehearsalPoll);

describe('217: my role in the poll band', () => {
  it('admin of the active band, member of the poll band: no Lock in, no Delete poll', async () => {
    svc.poll = poll();
    render(
      <RehearsalPollVoteSheet pollId="p1" currentUserId="me" isAdmin isAdminOfBand={(b) => b !== 'night-owls'} onClose={() => {}} />,
    );
    await act(async () => {});
    expect(screen.getByText('Night Owls poll')).toBeTruthy();
    expect(screen.queryAllByRole('button', { name: 'Lock in' })).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Delete poll' })).toBeNull();
  });

  it('member of the active band, admin of the poll band: Lock in is there', async () => {
    svc.poll = poll();
    render(
      <RehearsalPollVoteSheet pollId="p1" currentUserId="me" isAdmin={false} isAdminOfBand={(b) => b === 'night-owls'} onClose={() => {}} />,
    );
    await act(async () => {});
    expect(screen.getAllByRole('button', { name: 'Lock in' }).length).toBeGreaterThan(0);
  });
});

describe('273: delete poll fails', () => {
  it('says the votes are safe and offers Try again', async () => {
    svc.poll = poll();
    svc.deleteError = new Error('permission denied for table rehearsal_poll_votes');
    const toast = vi.fn();
    render(<RehearsalPollVoteSheet pollId="p1" currentUserId="me" isAdmin isAdminOfBand={() => true} onClose={() => {}} onShowToast={toast} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Delete poll' }));
    const deletes = screen.getAllByRole('button', { name: 'Delete poll' });
    fireEvent.click(deletes[deletes.length - 1]);
    const alert = await screen.findByTestId('poll-write-failed');
    expect(alert.textContent).toContain('Not deleted. Votes are safe.');
    expect(alert.textContent).not.toMatch(/permission denied/);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('273: delete fails from the Calendar card', () => {
  it('the message has Try again, and it deletes', async () => {
    svc.deleteError = new Error('Failed to fetch');
    const said: AppToast[] = [];
    const hear = (e: Event) => said.push((e as CustomEvent<AppToast>).detail);
    window.addEventListener(APP_TOAST_EVENT, hear);
    const toast = vi.fn();
    render(<RehearsalPollCard poll={poll()} currentUserId="me" isAdmin defaultExpanded onShowToast={toast} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete poll' }));
    const deletes = screen.getAllByRole('button', { name: 'Delete poll' });
    fireEvent.click(deletes[deletes.length - 1]);
    await waitFor(() => expect(said).toHaveLength(1));
    window.removeEventListener(APP_TOAST_EVENT, hear);
    expect(said[0]).toMatchObject({ message: 'Not deleted. Votes are safe.', type: 'error', action: { label: 'Try again' } });
    svc.deleteError = null;
    await act(async () => { await said[0].action!.onClick(); });
    expect(toast).toHaveBeenCalledWith('Rehearsal poll deleted.', 'info');
  });
});

describe('274: "None work" fails', () => {
  it('never says it was marked before it is saved', async () => {
    svc.poll = poll();
    svc.noneError = new Error('Failed to fetch');
    const toast = vi.fn();
    render(<RehearsalPollVoteSheet pollId="p1" currentUserId="me" isAdmin={false} isAdminOfBand={() => false} onClose={() => {}} onShowToast={toast} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'None work' }));
    await screen.findByTestId('poll-write-failed');
    expect(toast).not.toHaveBeenCalled();
    // Try again, saved this time: now it says so.
    svc.noneError = null;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Marked unavailable for all dates.', 'info'));
  });

  it('says the votes are still here, shows them, and offers Try again', async () => {
    svc.poll = poll();
    svc.noneError = new Error('Failed to fetch');
    render(<RehearsalPollVoteSheet pollId="p1" currentUserId="me" isAdmin={false} isAdminOfBand={() => false} onClose={() => {}} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'None work' }));
    const alert = await screen.findByTestId('poll-write-failed');
    expect(alert.textContent).toContain('Not sent. Your votes are still here.');
    expect(alert.textContent).not.toMatch(/Failed to fetch/);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('the card says it too, without the raw error, and never "Cleared" first', async () => {
    svc.noneError = new Error('Failed to fetch');
    const toast = vi.fn();
    const p = poll({ options: poll().options!.map((o, i) => ({ ...o, has_voted: i === 0 })) });
    render(<RehearsalPollCard poll={p} currentUserId="me" isAdmin={false} defaultExpanded onShowToast={toast} />);
    fireEvent.click(screen.getByRole('button', { name: 'None work' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Not sent. Your votes are still here.', 'error'));
    expect(toast).not.toHaveBeenCalledWith('Cleared your availability for this poll.', 'info');
    // Saved: then it is said.
    svc.noneError = null;
    fireEvent.click(screen.getByRole('button', { name: 'None work' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Cleared your availability for this poll.', 'info'));
  });
});

describe('274: the sheet is closed before the reply, and the write fails', () => {
  it('"None work": the member is told', async () => {
    svc.poll = poll();
    let fail!: () => void;
    vi.mocked(markPollUnavailable).mockImplementationOnce(() => new Promise((r) => { fail = () => r({ stored: false, error: new Error('Failed to fetch') }); }) as never);
    const toast = vi.fn();
    const view = render(<RehearsalPollVoteSheet pollId="p1" currentUserId="me" isAdmin={false} isAdminOfBand={() => false} onClose={() => {}} onShowToast={toast} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'None work' }));
    await act(async () => {});
    view.unmount();
    await act(async () => { fail(); });
    expect(toast).toHaveBeenCalledWith('Not sent. Your votes are still here.', 'error');
  });
  it('"Delete poll": the member is told', async () => {
    svc.poll = poll();
    let fail!: () => void;
    vi.mocked(deletePoll).mockImplementationOnce(() => new Promise((r) => { fail = () => r({ error: new Error('Failed to fetch') }); }) as never);
    const toast = vi.fn();
    const view = render(<RehearsalPollVoteSheet pollId="p1" currentUserId="me" isAdmin isAdminOfBand={() => true} onClose={() => {}} onShowToast={toast} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Delete poll' }));
    const buttons = screen.getAllByRole('button', { name: 'Delete poll' });
    fireEvent.click(buttons[buttons.length - 1]);
    await act(async () => {});
    view.unmount();
    await act(async () => { fail(); });
    expect(toast).toHaveBeenCalledWith('Not deleted. Votes are safe.', 'error');
  });
});

describe('84: "Vote now" in the Calendar opens the vote sheet', () => {
  it('calls onOpenVote with the poll', () => {
    const open = vi.fn();
    const p = poll({ options: poll().options!.map((o) => ({ ...o, has_voted: false })) });
    render(<RehearsalPollCard poll={p} currentUserId="me" isAdmin={false} onOpenVote={open} />);
    fireEvent.click(screen.getByRole('button', { name: 'Vote now' }));
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }));
  });
});

// Owner, Dec 22: opened is not answered. Only a poll with an answer leaves "Needs your answer".
describe('Done on the vote sheet', () => {
  const notice = { id: 'n-poll', user_id: 'me', type: 'rehearsal_poll', title: 'Vote on rehearsal times', read: false, created_at: '2026-11-20T10:00:00Z', data: { poll_id: 'p1' } } as notifications.Notification;
  it.each([[false, 0], [true, 1]])('voted: %s', async (voted, times) => {
    const read = vi.spyOn(notifications, 'markAsRead').mockResolvedValue({ error: null });
    svc.poll = { ...poll(), options: poll().options!.map((o, i) => ({ ...o, has_voted: voted && i === 0 })) };
    const onClose = vi.fn();
    render(<RehearsalPollVoteSheet notification={notice} currentUserId="me" isAdmin={false} isAdminOfBand={() => false} onClose={onClose} />);
    await act(async () => {});
    fireEvent.click(screen.getAllByRole('button', { name: 'Done' })[0]);
    expect(onClose).toHaveBeenCalled();
    expect(read).toHaveBeenCalledTimes(times);
    read.mockRestore();
  });
});
