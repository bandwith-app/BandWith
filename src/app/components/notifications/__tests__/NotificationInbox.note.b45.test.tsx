import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));

import { NotificationDetailModal } from '../NotificationDetailModal';
import { WhyYouAreHere } from '../WhyYouAreHere';

/**
 * Case 116, re-review of #734 (M2): the row cuts its text at two lines, and "… dropped out of …"
 * fills them, so the note was never on screen; a tap went straight to the gig, which didn't show it.
 * 2.0: the gig says why it was opened, the note included.
 */
const NOTE = 'My sister is getting married that day, so sorry';
const row = (data: Record<string, unknown>, body: string) => ({
  id: 'n1', type: 'event_update', title: 'Marta Ruiz dropped out', body,
  data: { event_id: 'ev-1', event_title: 'Rooftop Session', event_type: 'gig', subtitle: 'Gig Alert · Rooftop Session', ...data },
  created_at: new Date().toISOString(), read: false,
});
const inbox = (n: ReturnType<typeof row>) => {
  const onNavigate = vi.fn();
  render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[n]} onNavigate={onNavigate} />);
  return onNavigate;
};
const BODY = `Marta Ruiz dropped out of "Rooftop Session" on Sat, Jan 23. Roster replacement needed.`;

describe('a note with an answer, in the inbox', () => {
  it.each([
    ['a drop-out', { response: 'dropout', note: NOTE }, `${BODY}\n“${NOTE}”`],
    ['a drop-out in another language (the server rewrote the line)', { response: 'dropout', note: NOTE }, BODY],
    ['a note added later', { kind: 'answer_note', note: NOTE }, `“${NOTE}”\nGoing: Rooftop Session`],
  ])('%s: the note is the row’s text, and the page a tap opens has all of it', async (_, data, body) => {
    const onNavigate = inbox(row(data, body));
    const note = screen.getByTestId('inbox-note');
    expect(note.textContent).toBe(`“${NOTE}”`);
    fireEvent.click(note);
    expect(onNavigate).toHaveBeenCalled();
    render(<WhyYouAreHere eventId="ev-1" />);
    const why = screen.getByTestId('why-here');
    expect(why.textContent).toContain('Marta Ruiz dropped out');
    expect(why.textContent).toContain(NOTE);
  });

  it('no note: as before, a tap goes to the gig', () => {
    const onNavigate = inbox(row({}, BODY));
    expect(screen.queryByTestId('inbox-note')).toBeNull();
    fireEvent.click(screen.getByText(BODY));
    expect(onNavigate).toHaveBeenCalled();
  });
});
