/** "Add a note" on a possible date (2.0): as an invitation has. */
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { HoldNoteSheet } from '../HoldNoteSheet';
import type { DateHold } from '@/lib/dateHolds';

const hold = { eventId: 'e1', bandId: 'b1', bandName: 'Velvet Static', date: '2026-11-30', startTime: '22:00', endTime: null, venueName: null, venueCity: null, myAnswer: 'free', answeredAt: null } as DateHold;
afterEach(cleanup);

it('sends the note with the date and the answer, then closes', async () => {
  const onSend = vi.fn(async () => {});
  const onClose = vi.fn();
  render(<HoldNoteSheet asked={{ hold, answer: 'yes' }} onSend={onSend} onClose={onClose} />);
  expect(screen.getByText("You said you're free")).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: ' Can be there from 8 ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(onSend).toHaveBeenCalledWith(hold, 'yes', 'Can be there from 8');
});

it('not sent: says so and keeps what was written', async () => {
  const onClose = vi.fn();
  render(<HoldNoteSheet asked={{ hold, answer: 'no' }} onSend={async () => { throw new Error('x'); }} onClose={onClose} />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Out of town' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect((await screen.findByRole('alert')).textContent).toContain('Your note was not saved');
  expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('Out of town');
  expect(onClose).not.toHaveBeenCalled();
});
