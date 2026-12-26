/**
 * Poll builder: Back with nothing typed goes straight back to the rehearsal
 * wizard. "Discard this poll?" is only for a poll the admin actually changed.
 *
 * The roster refresh that runs when the builder opens re-renders it once
 * before the prefilled title lands; what the poll opens with must still be
 * the "nothing typed" baseline.
 */
import React, { useSyncExternalStore } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

// The band roster as a store: refreshing it re-renders its readers at once.
const roster = (() => {
  let band = { id: 'b1', name: 'Band', members: [] as unknown[] };
  const subs = new Set<() => void>();
  return {
    get: () => band,
    subscribe: (fn: () => void) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    refresh: () => {
      band = { ...band, members: [] };
      subs.forEach((fn) => fn());
    },
  };
})();

vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({
    selectedBand: useSyncExternalStore(roster.subscribe, roster.get),
    refreshMembers: roster.refresh,
  }),
}));
vi.mock('@/lib/bandAvailability', async (orig) => ({
  ...(await orig<typeof import('@/lib/bandAvailability')>()),
  useBandFreeDays: () => null,
  useCandidateFreeCounts: () => new Map(),
}));
vi.mock('@/lib/services/rehearsalPolls', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/rehearsalPolls')>()),
  createOrPublishAdminPoll: vi.fn(),
}));

import { RehearsalPollModal } from '../RehearsalPollModal';
import { runGuarded } from '@/lib/unsavedGuard';

describe('Poll builder with nothing typed', () => {
  it('Back returns to the rehearsal wizard without asking to discard', async () => {
    const back = vi.fn();
    render(<RehearsalPollModal isOpen onClose={() => {}} bandId="b1" adminId="a1" onScheduleDirectly={back} />);
    await act(async () => {});
    // 12-02 (#6): the title is offered as a placeholder, never typed in.
    fireEvent.click(screen.getByRole('button', { name: /^Name and notes/ }));
    expect(screen.getByPlaceholderText('Upcoming Rehearsal Availability')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Back' })[0]);
    expect(screen.queryByText('Discard this poll?')).toBeNull();
    expect(back).toHaveBeenCalledTimes(1);
  });

  // Owner L1 (Dec 15): a typed title comes along to the wizard, so going
  // back loses nothing and asks nothing.
  it('a typed title goes back with it', async () => {
    const back = vi.fn();
    const close = vi.fn();
    render(<RehearsalPollModal isOpen onClose={close} bandId="b1" adminId="a1" onScheduleDirectly={back} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: /^Name and notes/ }));
    fireEvent.change(screen.getByPlaceholderText('Upcoming Rehearsal Availability'), { target: { value: 'Horn run-through' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Back' })[0]);
    expect(screen.queryByText('Discard this poll?')).toBeNull();
    expect(back).toHaveBeenCalledWith(expect.objectContaining({ title: 'Horn run-through' }));
  });

  it('opened from New rehearsal, it starts from what was typed there', async () => {
    const back = vi.fn();
    render(
      <RehearsalPollModal
        isOpen
        onClose={() => {}}
        bandId="b1"
        adminId="a1"
        onScheduleDirectly={back}
        carry={{ title: 'Horn sectional', location: 'Brooklyn Rehearsal Lab', notes: 'Bring the charts', date: '2099-12-04', start: '19:00', end: '21:30' }}
      />,
    );
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: /^Name and notes/ }));
    expect(screen.getByDisplayValue('Horn sectional')).toBeTruthy();
    expect(screen.getByDisplayValue('Brooklyn Rehearsal Lab')).toBeTruthy();
    expect(screen.getByDisplayValue('Bring the charts')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Back' })[0]);
    expect(back).toHaveBeenCalledWith(expect.objectContaining({ title: 'Horn sectional', location: 'Brooklyn Rehearsal Lab', notes: 'Bring the charts', start: '19:00', end: '21:30' }));
  });
});

// Audit Dec 22 (M1): a notification tapped over the poll closed it with everything typed.
describe('Poll builder with something typed, and another page opened over it', () => {
  it('asks first; Keep editing stays, Discard closes it and goes', async () => {
    const close = vi.fn();
    render(<RehearsalPollModal isOpen onClose={close} bandId="b1" adminId="a1" />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: /^Name and notes/ }));
    fireEvent.change(screen.getByPlaceholderText('Upcoming Rehearsal Availability'), { target: { value: 'Horn run-through' } });
    const go = vi.fn();
    act(() => runGuarded(go));
    expect(screen.getByText('Discard this poll?')).toBeTruthy();
    expect(go).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(close).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('Horn run-through')).toBeTruthy();
    act(() => runGuarded(go));
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(close).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('nothing typed: it goes at once', async () => {
    render(<RehearsalPollModal isOpen onClose={() => {}} bandId="b1" adminId="a1" />);
    await act(async () => {});
    const go = vi.fn();
    act(() => runGuarded(go));
    expect(go).toHaveBeenCalledTimes(1);
  });
});
