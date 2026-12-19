/**
 * Simulator gate 12-18 #4: Going in the inbox opened the RSVP sheet with nothing chosen, and
 * "Change your answer" didn't show the answer being changed. The tapped answer, or the current
 * one, now comes along to the sheet.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

const lineup = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => lineup.value }));

import { NotificationDetailModal } from '../NotificationDetailModal';

const invite = {
  id: 'n1', type: 'event_invite', title: 'Gig invitation: Harbor Lights', body: 'Are you in?',
  data: { event_id: 'e1', event_title: 'Harbor Lights', event_date: '2027-01-16', requires_rsvp: true },
  created_at: new Date().toISOString(), read: false,
};
const answered = (status: 'in' | 'out') => ({
  people: [{ userId: 'me', name: 'Leo M', initials: 'LM', instrument: null, status, isViewer: true }],
  others: [], total: 1, counts: { in: status === 'in' ? 1 : 0, maybe: 0, pending: 0, out: status === 'out' ? 1 : 0 },
});

afterEach(() => { cleanup(); lineup.value = null; });

const open = (onOpenRSVP: (n: unknown, preset?: string) => void) =>
  render(<NotificationDetailModal isOpen onClose={() => {}} notification={invite} notifications={[]} calendarEvents={[]} onOpenRSVP={onOpenRSVP} />);

describe('the inbox opens the RSVP sheet with the answer chosen', () => {
  it('Going: the sheet opens with Going chosen', () => {
    const onOpenRSVP = vi.fn<(n: unknown, preset?: string) => void>();
    open(onOpenRSVP);
    fireEvent.click(screen.getByRole('button', { name: 'Going' }));
    expect(onOpenRSVP).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }), 'confirmed');
  });

  it("Can't make it: the sheet opens with Can't make it chosen", () => {
    const onOpenRSVP = vi.fn<(n: unknown, preset?: string) => void>();
    open(onOpenRSVP);
    fireEvent.click(screen.getByRole('button', { name: "Can't make it" }));
    expect(onOpenRSVP).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }), 'declined');
  });

  it.each([['in', 'confirmed'], ['out', 'declined']] as const)('Change your answer after "%s": the current answer is chosen', (status, preset) => {
    lineup.value = answered(status);
    const onOpenRSVP = vi.fn<(n: unknown, preset?: string) => void>();
    open(onOpenRSVP);
    fireEvent.click(screen.getByRole('button', { name: 'Change your answer' }));
    expect(onOpenRSVP).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }), preset);
  });
});
