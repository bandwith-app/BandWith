/**
 * Dec 20 feedback, block 4 E2 (answer and vote), in the inbox:
 * 115: Going on an invitation took three taps (the invite, Going, a sheet, Send). One tap answers
 *      now; the sheet opens only for another date the same day, or to add a note.
 * 76:  a gig I said no to moved: the notice said "tell the band" with no way to. It shows the
 *      new date and "I can play" / "Still can't".
 * 298: an answer kept on this phone showed the invite as still to answer. It shows as sending.
 */
import { setLocalePref } from '@/lib/i18n';
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, act, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

const lineup = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => lineup.value }));

import { NotificationDetailModal } from '../NotificationDetailModal';
import { clearSpot } from '@/lib/spotlight';

const invite = {
  id: 'n1', type: 'event_invite', title: 'Gig invitation: Jazz Club Night', body: 'Are you in?',
  data: { event_id: 'e1', event_title: 'Jazz Club Night', event_date: '2027-01-15', requires_rsvp: true },
  created_at: new Date().toISOString(), read: false,
};
const reask = {
  id: 'n2', type: 'event_update', title: 'New date: Rooftop Session',
  body: 'Rooftop Session moved to Sat, Jan 23. You said you can’t make it: if the new date works for you, tell the band.',
  data: { kind: 'date_changed_declined', event_id: 'e2', event_title: 'Rooftop Session', event_type: 'gig', event_date: '2027-01-23', event_time: '21:00', old_date: '2027-01-22', old_time: '21:00' },
  created_at: new Date().toISOString(), read: false,
};

afterEach(() => { cleanup(); lineup.value = null; });

describe('115: Going answers in one tap', () => {
  it('Going answers here; the inbox stays on the invite with the answer, Add a note and Change', async () => {
    const onOpenRSVP = vi.fn();
    const onQuickAnswer = vi.fn(async () => true);
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={invite} notifications={[]} calendarEvents={[]} onOpenRSVP={onOpenRSVP} onQuickAnswer={onQuickAnswer} />);
    fireEvent.click(screen.getByRole('button', { name: "I'm in" }));
    await waitFor(() => expect(onQuickAnswer).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }), 'confirmed'));
    expect(onOpenRSVP).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add a note' })).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Change' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add a note' }));
    expect(onOpenRSVP).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }), 'confirmed');
  });

  it('with the phone’s text enlarged the answer just given is said where the buttons were', async () => {
    document.body.classList.add('bw-large-text');
    try {
      render(<NotificationDetailModal isOpen onClose={() => {}} notification={invite} notifications={[]} calendarEvents={[]} onOpenRSVP={vi.fn()} onQuickAnswer={vi.fn(async () => true)} />);
      fireEvent.click(screen.getByRole('button', { name: "I'm in" }));
      const change = await screen.findByRole('button', { name: 'Change' });
      expect(change.parentElement!.contains(screen.getByTestId('rsvp-answer'))).toBe(true);
    } finally {
      document.body.classList.remove('bw-large-text');
    }
  });

  it('another date the same day: the sheet opens instead (it shows the conflict)', () => {
    const onOpenRSVP = vi.fn();
    const onQuickAnswer = vi.fn(async () => true);
    const busy = [{ id: 'x', eventId: 'e9', title: 'Wedding', date: '2027-01-15', time: '18:00', type: 'gig', status: 'confirmed' }];
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={invite} notifications={[]} calendarEvents={busy as never} onOpenRSVP={onOpenRSVP} onQuickAnswer={onQuickAnswer} />);
    fireEvent.click(screen.getByRole('button', { name: "I'm in" }));
    expect(onQuickAnswer).not.toHaveBeenCalled();
    expect(onOpenRSVP).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }), 'confirmed');
  });
});

describe('76: a new date after a no is answered from the notice', () => {
  it('shows the new date with the old one, and "I can play" answers in one tap', async () => {
    const onQuickAnswer = vi.fn(async () => true);
    const onNavigate = vi.fn();
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={reask} notifications={[]} calendarEvents={[]} onOpenRSVP={() => {}} onQuickAnswer={onQuickAnswer} onNavigate={onNavigate} />);
    const box = screen.getByTestId('reask-answer');
    expect(box.textContent).toMatch(/Sat, Jan 23/);
    expect(box.textContent).toMatch(/Was Fri, Jan 22/);
    expect(screen.getByRole('button', { name: 'Still can’t' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'I can play' }));
    await waitFor(() => expect(onQuickAnswer).toHaveBeenCalledWith(expect.objectContaining({ id: 'n2' }), 'confirmed'));
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('with the phone’s text enlarged the new date and the old one stay beside the answers', () => {
    document.body.classList.add('bw-large-text');
    try {
      render(<NotificationDetailModal isOpen onClose={() => {}} notification={reask} notifications={[]} calendarEvents={[]} onOpenRSVP={() => {}} onQuickAnswer={async () => true} />);
      const box = screen.getByTestId('reask-answer');
      expect(box.textContent).toMatch(/Sat, Jan 23.*Was Fri, Jan 22/);
      expect(box.contains(screen.getByRole('button', { name: 'I can play' }))).toBe(true);
    } finally {
      document.body.classList.remove('bw-large-text');
    }
  });

  it('in the list, the notice opens here, not the gig I left', () => {
    const onNavigate = vi.fn();
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[reask]} calendarEvents={[]} onOpenRSVP={() => {}} onQuickAnswer={async () => true} onNavigate={onNavigate} />);
    // What happened small, the gig big, like every row.
    expect(screen.getByText('New date')).toBeTruthy();
    fireEvent.click(screen.getByText('Rooftop Session'));
    expect(onNavigate).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'I can play' })).toBeTruthy();
  });
});

// Eighth walk A5: only the time moved, and the question never said what it was.
describe('asked again, only the time moved', () => {
  it('the question says the old time', () => {
    const later = { ...reask, data: { ...reask.data, event_date: '2027-01-22', event_time: '21:00', old_time: '20:00' } };
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={later} notifications={[]} calendarEvents={[]} onOpenRSVP={() => {}} onQuickAnswer={async () => true} />);
    expect(screen.getByTestId('reask-answer').textContent).toContain('Was 8 PM');
  });
});

// Two real people, 2.1: after a yes, a moved gig's question looked like a first invitation.
describe('asked again after a yes: the row says the day it was', () => {
  const again = {
    ...invite, id: 'n3', title: 'New date: Jazz Club Night',
    data: { ...invite.data, event_date: '2027-01-15', reask: 'true', old_date: '2027-01-12', reask_day_was: '2027-01-12' },
  };
  it('in the list, beside the new day', () => {
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[again]} calendarEvents={[]} onOpenRSVP={() => {}} onQuickAnswer={async () => true} />);
    expect(document.querySelector('[data-inbox-row]')!.textContent).toContain('Was Tue, Jan 12');
  });
});

describe('298: an answer waiting on this phone shows as sending', () => {
  it('the list puts it under Sending with the answer; a tap opens the answer to change, its page says it sends when online', () => {
    const onOpenRSVP = vi.fn();
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[invite]} calendarEvents={[]} onOpenRSVP={onOpenRSVP} waitingAnswers={{ e1: 'declined' }} />);
    expect(screen.queryByText('Your turn')).toBeNull();
    expect(screen.getByText('Sending')).toBeTruthy();
    expect(screen.getByTestId('inbox-answer-sending').textContent).toBe("You said you can't");
    fireEvent.click(screen.getByText('Jazz Club Night'));
    expect(onOpenRSVP).toHaveBeenCalledWith(expect.objectContaining({ id: invite.id }), 'declined');
    cleanup();
    // Opened from its push.
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={invite} notifications={[invite]} calendarEvents={[]} onOpenRSVP={onOpenRSVP} waitingAnswers={{ e1: 'declined' }} />);
    expect(screen.getByTestId('inbox-answer-waiting').textContent).toMatch(/I can't · sends when you’re online/);
    expect(screen.getByRole('button', { name: 'Change' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: "I'm in" })).toBeNull();
  });
});

describe('the answer to give is lit (owner, Dec 22)', () => {
  const lit = () => document.querySelector('[data-spotlight]');
  afterEach(() => clearSpot());
  it('an invitation tapped in the list: its two buttons', async () => {
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[invite]} calendarEvents={[]} onOpenRSVP={() => {}} onQuickAnswer={async () => true} />);
    expect(lit()).toBeNull();
    fireEvent.click(screen.getByText('Jazz Club Night'));
    await waitFor(() => expect(lit()?.textContent).toContain("I'm in"));
    expect(lit()?.textContent).toContain("I can't");
    expect(document.activeElement).toBe(lit());
  });
  it('one that only informs: nothing is lit', async () => {
    const info = { ...invite, id: 'n9', type: 'event_update', title: 'You can play again', data: { kind: 'lineup_removed' } };
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={info} notifications={[]} calendarEvents={[]} />);
    await new Promise((r) => setTimeout(r, 400));
    expect(lit()).toBeNull();
  });
});

// Tenth walk J2: Spanish said "Era el 20:30", the words for a date before a time.
describe('J2: "was" of a time alone, in Spanish', () => {
  afterEach(() => act(async () => { await setLocalePref('en'); }));
  it('on the notice', async () => {
    await act(async () => { await setLocalePref('es'); });
    const later = { ...reask, data: { ...reask.data, event_date: '2027-01-22', event_time: '21:00', old_time: '20:00' } };
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={later} notifications={[]} calendarEvents={[]} onOpenRSVP={() => {}} onQuickAnswer={async () => true} />);
    expect(screen.getByTestId('reask-answer').textContent).toContain('Antes: ');
    expect(screen.getByTestId('reask-answer').textContent).not.toContain('Era el');
  });
});
