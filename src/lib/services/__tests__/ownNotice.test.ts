import { expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }));
vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ insert: async (row: Record<string, unknown>) => { db.rows.push(row); return { error: null }; } }) },
}));

import { notifyEventPendingConfirmations } from '../notifications';

it('what I have just made myself is on record in the Inbox, not an unread notice', async () => {
  const { error } = await notifyEventPendingConfirmations('me', 'b1', 'e1', 'Extra rehearsal', 'rehearsal', 4);
  expect(error).toBeNull();
  expect(db.rows).toMatchObject([{ user_id: 'me', type: 'event_created', read: true }]);
});
