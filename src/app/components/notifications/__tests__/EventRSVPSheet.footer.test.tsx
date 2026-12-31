/**
 * P3 (28 Nov): on an Android phone the RSVP sheet was too long, the answers
 * and Send sat at the end of the scroller. They now live in a fixed footer
 * outside it (like the rehearsal poll sheet); the note stays in the body, and
 * "Lineup so far" / the conflict check are one line each.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, act } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
const lineup = vi.hoisted(() => ({
  value: {
    people: [
      { userId: 'u2', name: 'Maya Brooks', initials: 'MB', instrument: 'drums', status: 'in' },
      { userId: 'u3', name: 'Theo Grant', initials: 'TG', instrument: 'bass', status: 'pending' },
    ],
    total: 3,
    counts: { in: 1, maybe: 0, pending: 1, out: 0 },
    others: [
      { userId: 'u2', name: 'Maya Brooks', initials: 'MB', instrument: 'drums', status: 'in' },
      { userId: 'u3', name: 'Theo Grant', initials: 'TG', instrument: 'bass', status: 'pending' },
    ],
  } as any,
}));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => lineup.value }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventRSVPSheet } from '../EventRSVPSheet';
import { reportNetworkStatus } from '@/lib/offline/networkState';
import type { Notification } from '@/lib/services/notifications';

// Before the night asked about: one that is over asks nothing.
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-23T12:00:00') }));
afterEach(() => void vi.useRealTimers());
afterEach(cleanup);

const invite = {
  id: 'n1',
  user_id: 'u1',
  type: 'event_invite',
  title: 'Gig invitation',
  data: { event_id: 'e1', event_title: 'Rooftop Session', venue: 'Brooklyn Bowl', event_date: '2026-12-05', event_type: 'gig' },
  read: false,
  created_at: '2026-11-22T10:00:00Z',
} as unknown as Notification;

const open = () =>
  render(<EventRSVPSheet notification={invite} onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);

const scroller = () => screen.getByTestId('rsvp-scroll');

describe('EventRSVPSheet footer', () => {
  it('keeps the answers and Send outside the scroller, the note inside it', () => {
    open();
    const footer = screen.getByTestId('rsvp-footer');
    expect(scroller().contains(footer)).toBe(false);
    const going = screen.getByRole('radio', { name: "I'm in" });
    const cant = screen.getByRole('radio', { name: "I can't" });
    const send = screen.getByRole('button', { name: 'Send RSVP' });
    for (const el of [going, cant, send]) expect(footer.contains(el)).toBe(true);
    expect(scroller().contains(screen.getByLabelText('Note for the band (optional)'))).toBe(true);
  });

  it('a possible date asks if you are free, in the words of Home and the calendar', () => {
    const quote = { ...invite, data: { ...invite.data, event_type: 'quote' } } as Notification;
    render(<EventRSVPSheet notification={quote} onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(["I'm free", "I can't"]);
  });

  it('a gig still to be confirmed asks the same, whatever kind the invite says', () => {
    const possible = { ...invite, data: { ...invite.data, tentative: true } } as Notification;
    render(<EventRSVPSheet notification={possible} onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(["I'm free", "I can't"]);
  });

  it('once the date is booked it is a gig, however the invite was sent', () => {
    const sent = { ...invite, data: { ...invite.data, tentative: true } } as Notification;
    render(<EventRSVPSheet notification={sent} inviteEvents={[{ id: 'e1', eventId: 'e1', status: 'CONFIRMED', title: 'Rooftop Session', date: '2026-12-05' }] as never} onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(["I'm in", "I can't"]);
  });

  it('shows the two answers side by side', () => {
    open();
    expect(screen.getByRole('radiogroup', { name: 'Your answer' }).className).toMatch(/grid-cols-2/);
  });

  it('folds the lineup into one line that opens on tap', () => {
    open();
    const row = screen.getByRole('button', { name: /Lineup · / });
    expect(row.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Theo Grant')).toBeNull();
    fireEvent.click(row);
    expect(row.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Theo Grant')).toBeTruthy();
  });

  it('says "no conflicts" in one line, without a card', () => {
    open();
    const line = screen.getByText('No schedule conflicts in your calendar');
    const box = line.closest('[data-testid="rsvp-conflict"]');
    expect(box).not.toBeNull();
    expect(box!.className).not.toMatch(/\bp-4\b/);
  });

  it('can still send: choose an answer, then Send', async () => {
    const onAccept = vi.fn(async (_note?: string, _at?: unknown) => {});
    // The day as the calendar has it (online, the notification's copy is never answered: Codex rev4 of #703 #3).
    const calendar = [{ id: 1, eventId: 'e1', title: 'Rooftop Session', status: 'CONFIRMED', date: '2026-12-05', time: '21:00', timeSet: true, band_id: 'b1' }];
    render(<EventRSVPSheet notification={invite} calendarEvents={calendar} onAccept={onAccept} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    fireEvent.click(screen.getByRole('radio', { name: "I'm in" }));
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    await vi.waitFor(() => expect(onAccept).toHaveBeenCalled());
  });
});

describe('EventRSVPSheet offline (audit 12-15 C-15)', () => {
  afterEach(() => reportNetworkStatus(true));
  // Case 116 (Dec 20 feedback): the note was off offline, and lost. It waits with the answer.
  it('offline the note stays open and goes with the answer', async () => {
    const onAccept = vi.fn(async (_note?: string, _at?: unknown) => {});
    render(<EventRSVPSheet notification={invite} onAccept={onAccept} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    act(() => reportNetworkStatus(false));
    expect(screen.getByTestId('rsvp-note-offline').textContent).toBe('You’re offline: your answer and your note are saved on this device and sent together when you’re back online.');
    const note = screen.getByLabelText('Note for the band (optional)') as HTMLInputElement;
    expect(note.disabled).toBe(false);
    fireEvent.change(note, { target: { value: 'I can bring the PA' } });
    fireEvent.click(screen.getByRole('radio', { name: "I'm in" }));
    const send = screen.getByRole('button', { name: 'Send RSVP' }) as HTMLButtonElement;
    expect(send.disabled).toBe(false);
    await act(async () => { fireEvent.click(send); });
    expect(onAccept.mock.calls[0]?.[0]).toBe('I can bring the PA');
  });

  // Codex re-review 12-17 (#701 rev 2): a residency's answer is never kept
  // for later, so the sheet must not promise it, and Send waits for signal.
  it("a residency invite says it can't be answered offline, and Send is off", () => {
    const residency = { ...invite, data: { ...invite.data, residency: true, series_id: 's1', event_ids: ['e1', 'e2'] } } as unknown as Notification;
    render(<EventRSVPSheet notification={residency} onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    act(() => reportNetworkStatus(false));
    expect(screen.queryByText(/still sent when you’re back online/)).toBeNull();
    const refusal = screen.getByTestId('rsvp-offline-refusal');
    expect(refusal.textContent).toBe("No signal. Answer this residency when you're back online: it covers all its nights at once.");
    // In the fixed footer, by Send, not in the scroller (where a short screen hides it).
    expect(screen.getByTestId('rsvp-footer').contains(refusal)).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: "I'm in" }));
    expect((screen.getByRole('button', { name: 'Send RSVP' }) as HTMLButtonElement).disabled).toBe(true);
    act(() => reportNetworkStatus(true));
    expect((screen.getByRole('button', { name: 'Send RSVP' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

