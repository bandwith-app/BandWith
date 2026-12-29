/** One possible date, one answer: the Calendar's row, the sheet and Home's held answer agree (2.0). */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const answerDateHold = vi.hoisted(() => vi.fn(async (..._a: unknown[]): Promise<{ error: string | null; gone?: boolean }> => ({ error: null })));
vi.mock('@/lib/dateHolds', async (orig) => ({ ...(await orig<typeof import('@/lib/dateHolds')>()), answerDateHold }));

import { resetDeferredDeletes } from '@/lib/deferredDelete';
import { giveAnswer, givenAnswers, resetRowAnswers } from '@/lib/rowAnswer';
import type { DateHold } from '@/lib/dateHolds';
import { DateHoldCard } from '../DateHoldCard';

const hold = { eventId: 'e1', bandId: 'b1', bandName: 'Velvet Static', date: '2026-11-30', startTime: '22:00', endTime: null, venueName: null, venueCity: 'Hoboken', myAnswer: null, answeredAt: null } as DateHold;
const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed');

beforeEach(() => { answerDateHold.mockReset(); answerDateHold.mockResolvedValue({ error: null }); });
// Before the night asked about: one that is over asks nothing.
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-20T12:00:00') }));
afterEach(() => void vi.useRealTimers());
afterEach(() => { cleanup(); resetDeferredDeletes(); resetRowAnswers(); });

describe.each(['row', 'card'] as const)('as a %s', (as) => {
  it('one tap answers, and never opens it', async () => {
    const onOpen = vi.fn();
    render(<DateHoldCard as={as} domId="d" hold={hold} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: "I'm free" }));
    await waitFor(() => expect(answerDateHold).toHaveBeenCalledWith('e1', 'free', hold));
    expect(pressed("I'm free")).toBe('true');
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('not saved: as it was, and it says so', async () => {
    answerDateHold.mockResolvedValue({ error: 'x', gone: true });
    const onShowToast = vi.fn();
    const onGone = vi.fn();
    render(<DateHoldCard as={as} domId="d" hold={hold} onShowToast={onShowToast} onGone={onGone} />);
    fireEvent.click(screen.getByRole('button', { name: "I can't" }));
    await waitFor(() => expect(onShowToast).toHaveBeenCalledWith('The date is free again', 'info'));
    expect(pressed("I can't")).toBe('false');
    expect(onGone).toHaveBeenCalledWith('e1');
  });

  it('an answer still held on Home’s row shows here; the other one takes its place, saved once', async () => {
    const onHome = vi.fn(async () => {});
    render(<DateHoldCard as={as} domId="d" hold={hold} />);
    act(() => giveAnswer('e1', 'yes', onHome));
    expect(pressed("I'm free")).toBe('true');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: "I can't" })); });
    expect(givenAnswers().e1).toBeUndefined();
    expect(onHome).not.toHaveBeenCalled();
    expect(answerDateHold).toHaveBeenCalledTimes(1);
    expect(pressed("I can't")).toBe('true');
  });
});

it('the sheet offers a note once answered', async () => {
  const onNote = vi.fn();
  render(<DateHoldCard hold={{ ...hold, myAnswer: 'busy' }} onNote={onNote} />);
  fireEvent.click(screen.getByRole('button', { name: 'Add a note' }));
  expect(onNote).toHaveBeenCalledWith('e1', 'no');
});

it('the sheet: the day is the large thing, and until it is answered one button is the thing to do', async () => {
  const { container } = render(<DateHoldCard hold={hold} />);
  expect(container.querySelector('[data-big-date]')).toBeTruthy();
  const lime = () => screen.getAllByRole('button').filter((b) => /bg-accent /.test(b.className)).map((b) => b.textContent);
  expect(lime()).toEqual(["I'm free"]);
  fireEvent.click(screen.getByRole('button', { name: "I can't" }));
  await waitFor(() => expect(pressed("I can't")).toBe('true'));
  expect(lime()).toEqual([]);
});

// Walk 11, L1: the server gives a hold for hours after its night.
it.each(['row', 'card'] as const)('a night that is over, as a %s: it says so, with nothing to answer', (as) => {
  vi.setSystemTime(new Date('2026-12-01T09:00:00'));
  render(<DateHoldCard as={as} domId="d" hold={{ ...hold, myAnswer: as === 'card' ? 'free' : null }} onNote={() => {}} />);
  expect(screen.getByText('This date has passed.')).toBeTruthy();
  for (const name of ["I'm free", "I can't", 'Add a note']) expect(screen.queryByRole('button', { name })).toBeNull();
  expect(screen.queryByText(/We'll tell you/)).toBeNull();
});
