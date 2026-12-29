/** App 2.0: a date I said no to: change my mind, unless someone is booked in my place. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const who = vi.fn();
vi.mock('@/lib/services/deputies', () => ({ whoPlaysForMe: (...a: unknown[]) => who(...a) }));

import { DeclinedDateSheet } from '../DeclinedDateSheet';

const calls = { onYes: vi.fn(), onUndo: vi.fn(), onMessageAdmin: vi.fn(), onClose: vi.fn() };
const date = { eventId: 'e1', title: 'Hudson Valley Wedding', date: '2030-11-21', time: '8:30 PM', place: 'Glenwood Manor' };
const open = (over: Record<string, unknown> = {}) => render(<DeclinedDateSheet date={date} userId="me" today="2030-11-16" {...calls} {...over} />);

beforeEach(() => { who.mockReset(); Object.values(calls).forEach((f) => f.mockReset()); });
afterEach(cleanup);

describe('DeclinedDateSheet', () => {
  it('my place is free: one tap says I can make it, never before it is known', async () => {
    let free: (v: null) => void = () => {};
    who.mockReturnValue(new Promise((r) => { free = r; }));
    open();
    const yes = screen.getByRole('button', { name: 'I can make it' });
    fireEvent.click(yes);
    expect(calls.onYes).not.toHaveBeenCalled();
    free(null);
    await vi.waitFor(() => expect(yes.getAttribute('aria-busy')).toBe('false'));
    fireEvent.click(yes);
    expect(calls.onYes).toHaveBeenCalledWith('e1');
  });

  it('a sub has my place: it says who, and offers the chat with the admin instead of a yes', async () => {
    who.mockResolvedValue('Owen Park');
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Message the admin' }));
    expect(screen.getByText(/Owen Park is playing in your place/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'I can make it' })).toBeNull();
    expect(calls.onMessageAdmin).toHaveBeenCalledWith('e1');
  });

  it('not known (no signal): says so and tries again', async () => {
    who.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(null);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'I can make it' })).toBeInTheDocument();
  });

  it('a no just given: Undo, before anyone is told', () => {
    open({ given: { answer: 'no', state: 'waiting', dueAt: 0 } });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(calls.onUndo).toHaveBeenCalledWith('e1');
    expect(who).not.toHaveBeenCalled();
  });

  it('a date gone by has nothing to change', () => {
    open({ today: '2030-12-01' });
    expect(screen.getByText('This date has passed.')).toBeInTheDocument();
    expect(screen.queryByTestId('declined-date-actions')).toBeNull();
  });
});

describe('I3: an admin who said no', () => {
  it('is never told "the band’s admins" will hear: the others, or nobody', async () => {
    who.mockResolvedValue(null);
    open({ tells: 'others' });
    expect(await screen.findByText('If you can make it after all, say so here: the other admins will be told.')).toBeTruthy();
    cleanup();
    open({ tells: 'nobody' });
    expect(await screen.findByText('If you can make it after all, say so here.')).toBeTruthy();
  });
});
