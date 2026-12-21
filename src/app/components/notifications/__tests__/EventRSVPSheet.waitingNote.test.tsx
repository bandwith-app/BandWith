/**
 * Review of #734, low 4: "Change your answer" on an answer kept on this phone opened an empty
 * note, so sending again dropped the note written the first time.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, waitFor } from '@testing-library/react';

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
