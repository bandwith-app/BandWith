/**
 * Review of #734, low 4: "Change your answer" on an answer kept on this phone opened an empty
 * note, so sending again dropped the note written the first time.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, waitFor, fireEvent } from '@testing-library/react';

vi.mock('@/lib/supabase', () => {
  const chain: any = { select: () => chain, eq: () => chain, in: () => ({ data: [], error: null }), maybeSingle: async () => ({ data: null }) };
  return { supabase: { from: () => chain, rpc: async () => ({ data: [], error: null }) } };
});
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
vi.mock('@/lib/offline/rsvpQueue', () => ({
  pendingRsvps: async () => [{ eventId: 'e1', status: 'declined', note: 'Out of town that weekend' }],
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventRSVPSheet } from '../EventRSVPSheet';
import type { Notification } from '@/lib/services/notifications';

// Before the night asked about: one that is over asks nothing.
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-10T12:00:00') }));
afterEach(() => void vi.useRealTimers());
afterEach(cleanup);

const invite = {
  id: 'n1', user_id: 'u1', type: 'event_invite', title: 'Gig invitation',
  data: { event_id: 'e1', event_title: 'Rooftop Session', event_date: '2027-01-15', event_time: '20:00', event_type: 'gig' },
  read: false, created_at: '2026-12-10T10:00:00Z',
} as unknown as Notification;

describe('low 4: the note waiting with the answer', () => {
  it('is in the note field when the answer is changed', async () => {
    render(<EventRSVPSheet notification={invite} initialStatus="declined" onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    await waitFor(() => expect((screen.getByLabelText('Note for the band (optional)') as HTMLTextAreaElement).value).toBe('Out of town that weekend'));
  });
});

// Re-review of #734, low 4: the note written for a no went out with a yes.
describe('low 4: the prefilled note belongs to the answer it was written with', () => {
  const field = () => screen.getByLabelText('Note for the band (optional)') as HTMLTextAreaElement;
  const open = async () => {
    render(<EventRSVPSheet notification={invite} initialStatus="declined" onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    await waitFor(() => expect(field().value).toBe('Out of town that weekend'));
  };
  it('untouched: cleared when the choice changes, back with the old choice', async () => {
    await open();
    fireEvent.click(screen.getByRole('radio', { name: "I'm in" }));
    expect(field().value).toBe('');
    fireEvent.click(screen.getByRole('radio', { name: "I can't" }));
    expect(field().value).toBe('Out of town that weekend');
  });
  it('edited: the member\'s words stay', async () => {
    await open();
    fireEvent.change(field(), { target: { value: 'Back on Sunday' } });
    fireEvent.click(screen.getByRole('radio', { name: "I'm in" }));
    expect(field().value).toBe('Back on Sunday');
  });
});
